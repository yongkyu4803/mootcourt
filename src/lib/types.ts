export type Role = "judge" | "prosecutor" | "defense";

export type AiProvider = "claude" | "codex";

export const PROVIDER_LABEL: Record<AiProvider, string> = {
  claude: "Claude 구독",
  codex: "GPT 구독 (Codex)",
};

export const ROLE_LABEL: Record<Role, string> = {
  judge: "판사",
  prosecutor: "검사",
  defense: "변호인",
};

export type WitnessKind = "defendant" | "witness" | "reference";

export const WITNESS_KIND_LABEL: Record<WitnessKind, string> = {
  defendant: "피고인",
  witness: "증인",
  reference: "참고인",
};

/**
 * 법정에 선 사람 하나를 가리키는 식별자.
 * 세 직역은 그대로 "judge" | "prosecutor" | "defense",
 * 피고인·증인·참고인은 "w:<witnessId>" 형태.
 */
export type ActorId = string;

export const witnessActor = (id: string): ActorId => `w:${id}`;
export const isWitnessActor = (a: ActorId) => a.startsWith("w:");
export const witnessIdOf = (a: ActorId) => a.slice(2);

export interface Witness {
  id: string;
  kind: WitnessKind;
  name: string;
  /**
   * 이 사람이 이 사건에 대해 아는 것의 전부.
   * 사건기록이 아니라 본인의 진술서·경험이다. 여기 없는 것은 이 사람이 모른다.
   */
  profile: string;
  /**
   * 법정에 계속 앉아 있는가.
   * 피고인은 재판 내내 자리를 지키므로 오간 발언을 모두 듣는다(true).
   * 증인·참고인은 격리되어 자기 신문 차례에만 들어오므로 듣지 못한다(false).
   */
  inCourt: boolean;
}

export interface Statement {
  id: string;
  seq: number;
  actor: ActorId;
  /** 표시용 이름 — "검사", "증인 박OO" */
  actorLabel: string;
  /** 색상·아이콘 분기용 */
  actorKind: Role | "witness";
  /** "모두진술", "반박", "신문", "답변" */
  label: string;
  action: string;
  text: string;
  createdAt: string;
  /** 이 발언을 만들 때 실제로 전달된 정보 — 격리 감사 기록 */
  fedWith: string[];
  toolCalls: string[];
  /** 신문·답변을 짝짓기 위한 연결 정보 */
  targetWitnessId?: string;
  examinerRole?: Role;
}

export interface CaseRecord {
  schema: 3;
  id: string;
  title: string;
  facts: string;
  createdAt: string;
  /** 사건 도중 모델을 바꾸면 역할 기억의 의미가 달라지므로 접수 시 고정한다. */
  provider: AiProvider;
  /** actorId → Agent SDK 세션 ID. 절대 공유하지 않는다. */
  sessions: Record<ActorId, string>;
  /** actorId → statements 배열 인덱스 커서. 사용자 트리거로만 전진한다. */
  delivered: Record<ActorId, number>;
  witnesses: Witness[];
  statements: Statement[];
}

const rid = (n = 6) => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 2 + n)}`;

export function newCase(title: string, facts: string, provider: AiProvider = "claude"): CaseRecord {
  return {
    schema: 3,
    id: rid(),
    title,
    facts,
    createdAt: new Date().toISOString(),
    provider,
    sessions: {},
    delivered: { judge: 0, prosecutor: 0, defense: 0 },
    witnesses: [],
    statements: [],
  };
}

export function newWitness(
  kind: WitnessKind,
  name: string,
  profile: string,
  inCourt?: boolean,
): Witness {
  return {
    id: rid(4),
    kind,
    name,
    profile,
    inCourt: inCourt ?? kind === "defendant",
  };
}

export function witnessLabel(w: Witness): string {
  return `${WITNESS_KIND_LABEL[w.kind]} ${w.name}`;
}

/** 구버전(schema 없음) 사건 레코드를 현재 스키마로 올린다. */
export function migrate(raw: Record<string, unknown>): CaseRecord {
  if (raw.schema === 3) return raw as unknown as CaseRecord;
  if (raw.schema === 2) {
    return { ...(raw as unknown as Omit<CaseRecord, "schema" | "provider">), schema: 3, provider: "claude" };
  }
  const statements = ((raw.statements as Record<string, unknown>[]) ?? []).map((s) => ({
    ...s,
    actor: s.role as string,
    actorLabel: ROLE_LABEL[s.role as Role] ?? String(s.role),
    actorKind: s.role as Role,
    action: (s.action as string) ?? "",
  })) as unknown as Statement[];
  return {
    schema: 3,
    id: raw.id as string,
    title: raw.title as string,
    facts: raw.facts as string,
    createdAt: raw.createdAt as string,
    provider: "claude",
    sessions: (raw.sessions as Record<string, string>) ?? {},
    delivered: (raw.delivered as Record<string, number>) ?? {
      judge: 0,
      prosecutor: 0,
      defense: 0,
    },
    witnesses: [],
    statements,
  };
}
