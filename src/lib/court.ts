import { query, type McpServerConfig, type Options } from "@anthropic-ai/claude-agent-sdk";
import { ACTION_BY_ID, describeStatement, pending } from "./actions";
import { publicCodexError, runCodexCourtTurn } from "./codex-local-ai";
import { allowedLawToolNames, lawMcpSettings, type LawMcpServerName } from "./law-tools";
import { codexWitnessPersona, PERSONA, witnessPersona } from "./personas";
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
  const settings = lawMcpSettings();
  if (settings.gqaiUrl) servers["gqai-law"] = { type: "http", url: settings.gqaiUrl };
  if (settings.lawEntry) {
    servers["law"] = {
      type: "stdio",
      command: "node",
      args: [settings.lawEntry],
      env: process.env.LAW_OC ? { LAW_OC: process.env.LAW_OC } : {},
    };
  }
  return servers;
}

function allowedTools(servers: Record<string, McpServerConfig>): string[] {
  const names = Object.keys(servers).filter(
    (name): name is LawMcpServerName => name === "gqai-law" || name === "law",
  );
  return allowedLawToolNames(names);
}

const quote = (body: string) =>
  body
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");

function knownStatements(k: CaseRecord, actor: ActorId) {
  const cursor = k.delivered[actor] ?? 0;
  return k.statements.filter((s, index) => s.actor === actor || index < cursor);
}

function addStatements(parts: string[], fedWith: string[], title: string, items: Statement[]) {
  if (items.length === 0) return;
  parts.push(
    `# ${title}\n\n${items
      .map((s) => `## ${describeStatement(s)}\n\n${quote(s.text)}`)
      .join("\n\n")}`,
  );
  for (const item of items) {
    const description = describeStatement(item);
    if (!fedWith.includes(description)) fedWith.push(description);
  }
}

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
    /** Codex의 개발자 지시로 전달되는 고정된 과업. 사건 자료와 분리한다. */
    taskInstruction: string;
    /** 사용자 진술서가 섞인 Claude systemPrompt 대신 사용할 정적 Codex 역할 규칙. */
    codexPersona?: string;
    /** 증인은 법령을 검색하지 않는다 — 그들은 법률가가 아니다 */
    withLawTools: boolean;
    /** GPT 법률가 발언에만 적용할 고정 Markdown 문서 목차. */
    documentStructure?: string;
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

  let text = "";
  let sessionId: string | undefined = k.sessions[opts.actor];
  const toolCalls: string[] = [];

  try {
    if (k.provider === "codex") {
      const result = await runCodexCourtTurn(
        opts.prompt,
        opts.codexPersona ?? opts.systemPrompt,
        opts.taskInstruction,
        opts.withLawTools,
        opts.documentStructure,
      );
      text = result.text;
      for (const name of result.toolCalls) {
        if (toolCalls.includes(name)) continue;
        toolCalls.push(name);
        yield { type: "tool", name };
      }
      yield { type: "delta", text };
      sessionId = undefined;
    } else {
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
        env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: "mootcourt/0.3" },
      };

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
    }
  } catch (err) {
    const failure = k.provider === "codex" ? publicCodexError(err) : null;
    yield {
      type: "error",
      message: failure?.message ?? (err instanceof Error ? err.message : String(err)),
    };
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
  if (k.provider === "claude" && sessionId) fresh.sessions[opts.actor] = sessionId;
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

  if (k.provider === "codex" || !k.sessions[action.role]) {
    parts.push(`# 사건기록: ${k.title}\n\n${k.facts}`);
    fedWith.push("사건기록");
  }
  if (k.provider === "codex") {
    addStatements(parts, fedWith, "이미 알고 있는 법정 발언", knownStatements(k, action.role));
  }
  if (action.deliversPending) {
    const items = pending(k, action.role);
    addStatements(parts, fedWith, "새로 전달된 법정 발언", items);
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
    taskInstruction: action.instruction,
    withLawTools: true,
    documentStructure: action.documentStructure,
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
  if (k.provider === "codex" || !k.sessions[examinerRole]) {
    qParts.push(`# 사건기록: ${k.title}\n\n${k.facts}`);
    qFed.push("사건기록");
  }
  if (k.provider === "codex") {
    addStatements(qParts, qFed, "이미 알고 있는 법정 발언", knownStatements(k, examinerRole));
  }
  const unheard = pending(k, examinerRole);
  addStatements(qParts, qFed, "새로 전달된 법정 발언", unheard);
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
    taskInstruction:
      "사건 자료에 표시된 출석자를 신문하십시오. 답을 미리 안다고 가정하지 말고, 질문은 2~4개로 좁혀 번호를 매기며 논평 없이 짧고 구체적인 질문만 출력하십시오.",
    withLawTools: true,
    documentStructure: `# ${ROLE_LABEL[examinerRole]}의 ${wName} 신문사항

1. [짧고 구체적인 질문]
2. [짧고 구체적인 질문]`,
    extra: { targetWitnessId: w.id, examinerRole },
  });
  if (!question) return;
  await advance(caseId, examinerRole);

  // ② 대상자가 답한다
  const kk = (await loadCase(caseId))!;
  const aParts: string[] = [];
  const aFed: string[] = [];

  if (kk.provider === "codex") {
    aParts.push(
      `# 본인 진술서\n\n- 구분: ${witnessLabel(w)}\n- 이름: ${w.name}\n\n${w.profile}`,
    );
    aFed.push("본인 진술서");
    const priorAnswers = kk.statements.filter((s) => s.actor === wActor);
    addStatements(aParts, aFed, "이전에 한 답변", priorAnswers);
  } else if (!kk.sessions[wActor]) {
    aFed.push("본인 진술서"); // systemPrompt 안에 이미 들어 있다
  }
  if (w.inCourt) {
    // 피고인은 법정에 계속 있었으므로 그동안 오간 발언을 들었다.
    const heard =
      kk.provider === "codex"
        ? kk.statements.filter((s) => s.id !== question.id && s.actor !== wActor)
        : pending(kk, wActor).filter((s) => s.id !== question.id);
    addStatements(aParts, aFed, "당신이 법정에서 들은 발언", heard);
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
    codexPersona: codexWitnessPersona(w.kind),
    prompt: aParts.join("\n\n---\n\n"),
    fedWith: aFed,
    taskInstruction:
      "사건 자료의 본인 진술서와 법정에서 들었다고 명시된 발언만 바탕으로, 마지막 신문 질문에 순서대로 아는 것만 답하십시오.",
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
