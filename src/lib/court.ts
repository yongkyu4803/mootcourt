import { query, type McpServerConfig, type Options } from "@anthropic-ai/claude-agent-sdk";
import { ACTION_BY_ID, describeStatement, pending } from "./actions";
import { PERSONA, witnessPersona } from "./personas";
import { loadCase, saveCase, workspaceDir } from "./store";
import {
  ROLE_LABEL,
  witnessActor,
  witnessLabel,
  type ActorId,
  type CaseRecord,
  type Role,
  type Statement,
  type Witness,
} from "./types";

export type CourtEvent =
  | { type: "begin"; actorLabel: string; actorKind: Role | "witness"; label: string; fedWith: string[] }
  | { type: "delta"; text: string }
  | { type: "tool"; name: string }
  | { type: "done"; statement: Statement }
  | { type: "error"; message: string };

const MODEL = process.env.COURT_MODEL || "claude-opus-5";

function mcpServers(): Record<string, McpServerConfig> {
  const servers: Record<string, McpServerConfig> = {};
  const gqai = process.env.GQAI_LAW_MCP_URL;
  if (gqai) servers["gqai-law"] = { type: "http", url: gqai };
  const lawEntry = process.env.LAW_MCP_ENTRY;
  if (lawEntry) {
    servers["law"] = {
      type: "stdio",
      command: "node",
      args: [lawEntry],
      env: process.env.LAW_OC ? { LAW_OC: process.env.LAW_OC } : {},
    };
  }
  return servers;
}

function allowedTools(servers: Record<string, McpServerConfig>): string[] {
  const byServer: Record<string, string[]> = {
    "gqai-law": [
      "search_law",
      "get_law_text",
      "search_decisions",
      "get_decision_text",
      "read_admin_rule",
      "get_annexes",
      "legal_research",
      "legal_analysis",
    ],
    law: ["search_law", "get_law"],
  };
  return Object.keys(servers).flatMap((s) => (byServer[s] ?? []).map((t) => `mcp__${s}__${t}`));
}

const quote = (body: string) =>
  body
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");

/** 한 사람의 세션을 한 번 돌린다. 전달된 정보는 prompt 안에 있는 것이 전부다. */
async function* run(
  k: CaseRecord,
  opts: {
    actor: ActorId;
    actorLabel: string;
    actorKind: Role | "witness";
    label: string;
    action: string;
    systemPrompt: string;
    prompt: string;
    fedWith: string[];
    /** 증인은 법령을 검색하지 않는다 — 그들은 법률가가 아니다 */
    withLawTools: boolean;
    extra?: Partial<Statement>;
  },
): AsyncGenerator<CourtEvent, Statement | null> {
  yield {
    type: "begin",
    actorLabel: opts.actorLabel,
    actorKind: opts.actorKind,
    label: opts.label,
    fedWith: opts.fedWith,
  };

  const servers = opts.withLawTools ? mcpServers() : {};
  const options: Options = {
    systemPrompt: opts.systemPrompt,
    resume: k.sessions[opts.actor],
    model: MODEL,
    cwd: workspaceDir(k.id),
    settingSources: [],
    tools: [],
    mcpServers: servers,
    allowedTools: allowedTools(servers),
    permissionMode: "bypassPermissions",
    includePartialMessages: true,
    maxTurns: opts.withLawTools ? 20 : 4,
    env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: "mootcourt/0.2" },
  };

  let text = "";
  let sessionId = k.sessions[opts.actor];
  const toolCalls: string[] = [];

  try {
    for await (const message of query({ prompt: opts.prompt, options })) {
      if (message.type === "system" && message.subtype === "init") {
        sessionId = message.session_id;
      } else if (message.type === "stream_event") {
        const ev = message.event;
        if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
          text += ev.delta.text;
          yield { type: "delta", text: ev.delta.text };
        }
      } else if (message.type === "assistant") {
        for (const block of message.message.content) {
          if (block.type === "tool_use" && !toolCalls.includes(block.name)) {
            toolCalls.push(block.name);
            yield { type: "tool", name: block.name };
          }
        }
      } else if (message.type === "result") {
        sessionId = message.session_id;
        if (message.subtype === "success") {
          if (!text.trim()) text = message.result;
        } else {
          yield { type: "error", message: `발언이 중단되었습니다 (${message.subtype})` };
          return null;
        }
      }
    }
  } catch (err) {
    yield { type: "error", message: err instanceof Error ? err.message : String(err) };
    return null;
  }

  // 저장 직전에 다시 읽어 동시 트리거로 인한 덮어쓰기를 줄인다.
  const fresh = (await loadCase(k.id)) ?? k;
  const statement: Statement = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    seq: fresh.statements.length + 1,
    actor: opts.actor,
    actorLabel: opts.actorLabel,
    actorKind: opts.actorKind,
    label: opts.label,
    action: opts.action,
    text: text.trim(),
    createdAt: new Date().toISOString(),
    fedWith: opts.fedWith,
    toolCalls,
    ...opts.extra,
  };
  if (sessionId) fresh.sessions[opts.actor] = sessionId;
  fresh.statements.push(statement);
  await saveCase(fresh);

  // 호출부가 이어서 쓸 수 있도록 최신 상태를 반영해 준다.
  k.sessions = fresh.sessions;
  k.statements = fresh.statements;
  k.delivered = fresh.delivered;

  yield { type: "done", statement };
  return statement;
}

/** 커서를 전진시킨다 — 이 시점 이전 발언은 이 사람이 다 안다고 기록한다. */
async function advance(caseId: string, actor: ActorId) {
  const fresh = await loadCase(caseId);
  if (!fresh) return;
  fresh.delivered[actor] = fresh.statements.length;
  await saveCase(fresh);
}

// ── 세 직역의 진술 ──────────────────────────────────────────────

export async function* speak(caseId: string, actionId: string): AsyncGenerator<CourtEvent> {
  const k = await loadCase(caseId);
  if (!k) return yield { type: "error", message: "사건을 찾을 수 없습니다." };
  const action = ACTION_BY_ID[actionId];
  if (!action) return yield { type: "error", message: `알 수 없는 절차: ${actionId}` };
  const blocked = action.blockedReason(k);
  if (blocked) return yield { type: "error", message: blocked };

  const parts: string[] = [];
  const fedWith: string[] = [];

  if (!k.sessions[action.role]) {
    parts.push(`# 사건기록: ${k.title}\n\n${k.facts}`);
    fedWith.push("사건기록");
  }
  if (action.deliversPending) {
    const items = pending(k, action.role);
    if (items.length > 0) {
      parts.push(
        `# 법정에 제출된 발언\n\n${items
          .map((s) => `## ${describeStatement(s)}\n\n${quote(s.text)}`)
          .join("\n\n")}`,
      );
      fedWith.push(...items.map(describeStatement));
    }
  }
  parts.push(`# 재판장의 지시\n\n${action.instruction}`);

  const result = yield* run(k, {
    actor: action.role,
    actorLabel: ROLE_LABEL[action.role],
    actorKind: action.role,
    label: action.label,
    action: action.id,
    systemPrompt: PERSONA[action.role],
    prompt: parts.join("\n\n---\n\n"),
    fedWith,
    withLawTools: true,
  });

  if (result && action.deliversPending) await advance(caseId, action.role);
}

// ── 신문 ────────────────────────────────────────────────────────

/**
 * 신문 한 라운드 = 신문자의 질문 + 대상자의 답변. 트리거 한 번에 두 발언.
 *
 * 정보 흐름:
 *  - 신문자는 사건기록과 그동안의 발언을 안다. 여기에 대상자의 인적사항만 더 받는다
 *    (대상자의 진술서 원본은 받지 않는다 — 그건 신문으로 끌어내야 할 내용이다).
 *  - 대상자는 자기 진술서와 방금 받은 질문만 안다. 법정에 상주하는 피고인만 예외적으로
 *    그동안의 발언을 함께 받는다.
 */
export async function* examine(
  caseId: string,
  examinerRole: Role,
  witnessId: string,
  directive?: string,
): AsyncGenerator<CourtEvent> {
  const k = await loadCase(caseId);
  if (!k) return yield { type: "error", message: "사건을 찾을 수 없습니다." };
  const w = k.witnesses.find((x) => x.id === witnessId);
  if (!w) return yield { type: "error", message: "출석자를 찾을 수 없습니다." };

  const wActor = witnessActor(w.id);
  const wName = witnessLabel(w);

  // ① 신문자가 질문을 만든다
  const qParts: string[] = [];
  const qFed: string[] = [];
  if (!k.sessions[examinerRole]) {
    qParts.push(`# 사건기록: ${k.title}\n\n${k.facts}`);
    qFed.push("사건기록");
  }
  const unheard = pending(k, examinerRole);
  if (unheard.length > 0) {
    qParts.push(
      `# 법정에 제출된 발언\n\n${unheard
        .map((s) => `## ${describeStatement(s)}\n\n${quote(s.text)}`)
        .join("\n\n")}`,
    );
    qFed.push(...unheard.map(describeStatement));
  }
  qParts.push(
    `# 신문 대상\n\n**${wName}** 이 증언대에 섰습니다.\n\n` +
      `이 사람에게 직접 물어 확인해야 합니다. 당신은 이 사람이 무엇을 답할지 모릅니다.`,
  );
  qFed.push(`${wName} 출석`);
  qParts.push(
    `# 재판장의 지시\n\n${wName}을(를) 신문하십시오.\n` +
      (directive?.trim()
        ? `\n**신문 지침**: ${directive.trim()}\n`
        : "") +
      `\n질문은 2~4개로 좁히십시오. 한 번에 하나씩, 짧고 구체적으로 물으십시오. ` +
      `증인이 "예/아니오"로 답하거나 사실 하나를 특정하도록 설계하십시오. ` +
      `당신의 논평이나 법리 설명은 붙이지 말고, 질문만 번호를 매겨 제시하십시오.`,
  );

  const question = yield* run(k, {
    actor: examinerRole,
    actorLabel: ROLE_LABEL[examinerRole],
    actorKind: examinerRole,
    label: `${wName} 신문`,
    action: `${examinerRole}:examine`,
    systemPrompt: PERSONA[examinerRole],
    prompt: qParts.join("\n\n---\n\n"),
    fedWith: qFed,
    withLawTools: true,
    extra: { targetWitnessId: w.id, examinerRole },
  });
  if (!question) return;
  await advance(caseId, examinerRole);

  // ② 대상자가 답한다
  const kk = (await loadCase(caseId))!;
  const aParts: string[] = [];
  const aFed: string[] = [];

  if (!kk.sessions[wActor]) {
    aFed.push("본인 진술서"); // systemPrompt 안에 이미 들어 있다
  }
  if (w.inCourt) {
    // 피고인은 법정에 계속 있었으므로 그동안 오간 발언을 들었다.
    const heard = pending(kk, wActor).filter((s) => s.id !== question.id);
    if (heard.length > 0) {
      aParts.push(
        `# 당신이 법정에서 들은 발언\n\n${heard
          .map((s) => `## ${describeStatement(s)}\n\n${quote(s.text)}`)
          .join("\n\n")}`,
      );
      aFed.push(...heard.map(describeStatement));
    }
  }
  aParts.push(
    `# ${ROLE_LABEL[examinerRole]}의 신문\n\n${quote(question.text)}\n\n` +
      `위 질문에 순서대로 답하십시오. 아는 것만, 겪은 대로 답하십시오.`,
  );
  aFed.push(`${ROLE_LABEL[examinerRole]} 신문 (#${question.seq})`);

  const answer = yield* run(kk, {
    actor: wActor,
    actorLabel: wName,
    actorKind: "witness",
    label: "답변",
    action: "witness:answer",
    systemPrompt: witnessPersona(w),
    prompt: aParts.join("\n\n---\n\n"),
    fedWith: aFed,
    withLawTools: false,
    extra: { targetWitnessId: w.id, examinerRole },
  });
  if (answer) await advance(caseId, wActor);
}

// ── 기타 ────────────────────────────────────────────────────────

export type AuthSource = "token" | "apikey" | "local";

/**
 * 환경변수가 없어도 SDK는 로컬 Claude Code 로그인 자격증명으로 동작한다.
 * 그래서 "미설정"이 아니라 "로컬 로그인 사용"으로 구분해 알린다.
 */
export function authStatus(): { source: AuthSource; how: string } {
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN)
    return { source: "token", how: "구독 토큰 (CLAUDE_CODE_OAUTH_TOKEN)" };
  if (process.env.ANTHROPIC_API_KEY) return { source: "apikey", how: "API 키 (ANTHROPIC_API_KEY)" };
  return { source: "local", how: "로컬 Claude Code 로그인" };
}

export { ROLE_LABEL };
export type { Witness };
