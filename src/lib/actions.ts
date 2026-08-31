import type { ActorId, CaseRecord, Role, Statement } from "./types";

export interface ActionDef {
  id: string;
  role: Role;
  label: string;
  hint: string;
  /** 아직 전달되지 않은 남의 발언을 이 사람에게 넘길 것인가 */
  deliversPending: boolean;
  blockedReason: (k: CaseRecord) => string | null;
  instruction: string;
  /** GPT가 반환할 법률 문서의 고정 목차. Claude의 기존 프롬프트에는 영향을 주지 않는다. */
  documentStructure: string;
}

const spoke = (k: CaseRecord, action: string) => k.statements.some((s) => s.action === action);
const spokeAny = (k: CaseRecord, actor: ActorId) => k.statements.some((s) => s.actor === actor);

export const ACTIONS: ActionDef[] = [
  {
    id: "prosecutor:opening",
    role: "prosecutor",
    label: "모두진술",
    hint: "사건기록만 보고 공소사실을 진술합니다",
    deliversPending: false,
    blockedReason: (k) => (spoke(k, "prosecutor:opening") ? "이미 진술했습니다" : null),
    instruction:
      "위 사건기록을 검토하고 검사 모두진술을 하십시오. 공소사실의 요지, 적용 법조, 그리고 이를 뒷받침하는 핵심 근거를 밝히십시오.",
    documentStructure: `# 검사 모두진술서

## 1. 공소사실의 요지

## 2. 적용 법조 및 구성요건

## 3. 핵심 증거와 입증 취지

## 4. 결론`,
  },
  {
    id: "defense:opening",
    role: "defense",
    label: "모두진술",
    hint: "사건기록만 보고 변론 방향을 진술합니다 (검사 진술은 전달되지 않음)",
    deliversPending: false,
    blockedReason: (k) => (spoke(k, "defense:opening") ? "이미 진술했습니다" : null),
    instruction:
      "위 사건기록을 검토하고 변호인 모두진술을 하십시오. 피고인의 입장, 다툴 쟁점, 그리고 변론의 기본 방향을 밝히십시오.",
    documentStructure: `# 변호인 모두진술서

## 1. 피고인의 입장

## 2. 주요 쟁점

## 3. 증거에 대한 의견

## 4. 변론 방향 및 결론`,
  },
  {
    id: "prosecutor:rebut",
    role: "prosecutor",
    label: "반박",
    hint: "아직 전달되지 않은 발언을 넘겨주고 반박시킵니다",
    deliversPending: true,
    blockedReason: (k) =>
      !spokeAny(k, "prosecutor")
        ? "먼저 모두진술을 해야 합니다"
        : pending(k, "prosecutor").length === 0
          ? "전달할 새 발언이 없습니다"
          : null,
    instruction:
      "위 발언에 대해 반박하십시오. 상대 주장 중 가장 취약한 지점을 특정해 공격하고, 당신의 논증이 여전히 유지되는 이유를 밝히십시오. 증언이 포함되어 있다면 그 신빙성도 함께 다루십시오.",
    documentStructure: `# 검사 반박 의견서

## 1. 상대방 주장의 요지

## 2. 핵심 반박

## 3. 증거 및 법리 검토

## 4. 결론`,
  },
  {
    id: "defense:rebut",
    role: "defense",
    label: "반박",
    hint: "아직 전달되지 않은 발언을 넘겨주고 반박시킵니다",
    deliversPending: true,
    blockedReason: (k) =>
      !spokeAny(k, "defense")
        ? "먼저 모두진술을 해야 합니다"
        : pending(k, "defense").length === 0
          ? "전달할 새 발언이 없습니다"
          : null,
    instruction:
      "위 발언에 대해 반박하십시오. 검사 논증의 가장 취약한 지점을 특정해 공격하고, 합리적 의심이 남는 이유를 밝히십시오. 증언이 포함되어 있다면 그 신빙성도 함께 다루십시오.",
    documentStructure: `# 변호인 반박 의견서

## 1. 검사 주장의 요지

## 2. 핵심 반박

## 3. 증거 및 법리 검토

## 4. 결론`,
  },
  {
    id: "judge:question",
    role: "judge",
    label: "쟁점정리",
    hint: "여태 나온 발언을 판사에게 전달하고 쟁점을 정리시킵니다",
    deliversPending: true,
    blockedReason: (k) =>
      pending(k, "judge").length === 0 ? "판사에게 전달할 새 발언이 없습니다" : null,
    instruction:
      "위 진술들을 심리하고, 쟁점을 정리한 뒤 양측에 각각 물을 질문을 제시하십시오. 아직 결론을 내리지 마십시오.",
    documentStructure: `# 쟁점정리서

## 1. 현재까지 확인된 사항

## 2. 주요 쟁점

## 3. 검사에게 묻는 사항

## 4. 변호인에게 묻는 사항`,
  },
  {
    id: "judge:verdict",
    role: "judge",
    label: "판결",
    hint: "전달된 진술만으로 판결을 선고합니다",
    deliversPending: true,
    blockedReason: (k) =>
      !spokeAny(k, "prosecutor") || !spokeAny(k, "defense")
        ? "양측 모두 진술한 뒤에 가능합니다"
        : null,
    instruction:
      "심리를 종결하고 판결을 선고하십시오. 인정되는 사실, 적용 법조, 쟁점별 판단, 주문 순서로 작성하십시오. 증언이 있었다면 어느 증언을 믿고 어느 증언을 배척하는지 이유와 함께 밝히십시오.",
    documentStructure: `# 판결

## 주문

## 이유

### 1. 공소사실과 양측 주장

### 2. 인정 사실 및 증거 판단

### 3. 적용 법조

### 4. 쟁점별 판단

## 결론`,
  },
];

export const ACTION_BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a])) as Record<
  string,
  ActionDef
>;

/**
 * 이 사람에게 아직 전달되지 않은 "남의 발언" 목록.
 * 이 함수가 애플리케이션의 격리 규칙 그 자체다.
 */
export function pending(k: CaseRecord, actor: ActorId): Statement[] {
  return k.statements.slice(k.delivered[actor] ?? 0).filter((s) => s.actor !== actor);
}

export function describeStatement(s: Statement): string {
  return `${s.actorLabel} ${s.label} (#${s.seq})`;
}
