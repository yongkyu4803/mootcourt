# 모의법정 (Moot Court)

판사·검사·변호인, 그리고 피고인·증인·참고인을 서로 격리해 돌리는 모의재판 애플리케이션.
사건을 접수할 때 **Claude 구독** 또는 **GPT 구독(Codex)** 을 선택할 수 있다.

이 프로젝트의 전제는 하나다. **격리가 기본값이어야 한다.**

여러 페르소나를 한 컨텍스트 안에서 번갈아 연기시키면, 검사가 변호인의 속내를 알고 증인이
사건 전모를 아는 상태가 된다. 그건 재판이 아니라 한 사람의 독백이다. 여기서는 페르소나마다
역할별 맥락을 따로 두고, **한쪽의 발언이 다른 쪽에게 전달되는 것은 사용자가 버튼을 눌렀을 때뿐**이다.
자동으로 이어지는 공방은 없다.

---

## 목차

- [무엇이 나오는가](#무엇이-나오는가)
- [빠른 시작](#빠른-시작)
- [인증](#인증)
- [사용법](#사용법)
- [설계](#설계)
  - [왜 세션을 나누는가](#왜-세션을-나누는가)
  - [격리 메커니즘 — delivered 커서](#격리-메커니즘--delivered-커서)
  - [누가 무엇을 아는가](#누가-무엇을-아는가)
  - [신문의 정보 구조](#신문의-정보-구조)
  - [페르소나 프롬프트](#페르소나-프롬프트)
  - [도구 제한](#도구-제한)
- [데이터 모델](#데이터-모델)
- [파일 구조](#파일-구조)
- [API 레퍼런스](#api-레퍼런스)
- [SSE 이벤트 프로토콜](#sse-이벤트-프로토콜)
- [환경변수](#환경변수)
- [저장 위치](#저장-위치)
- [커스터마이징](#커스터마이징)
- [비용과 성능](#비용과-성능)
- [배포](#배포)
- [트러블슈팅](#트러블슈팅)
- [알려진 제약](#알려진-제약)

---

## 무엇이 나오는가

격리가 실제로 무엇을 만들어내는지가 이 프로젝트의 전부이므로, 실행 결과부터 보인다.
아래는 편의점 절도 사건 하나를 끝까지 돌린 실제 기록에서 발췌한 것이다. 각본은 없다.

**① 검사와 변호인이 서로를 모른 채 같은 쟁점에 도달한다**

검사 모두진술 — 전달된 정보: `사건기록`

> 변호인이 형법 제360조 점유이탈물횡령으로의 축소를 다툴 것으로 예상되므로 먼저
> 말씀드립니다. 문제의 휴대전화는 영업 중인 폐쇄된 점포의 **계산대 위**에 놓여 있었습니다.

변호인 모두진술 — 전달된 정보: `사건기록` (검사 진술은 전달되지 않음)

> 피고인의 죄책은 무겁게 보더라도 **점유이탈물횡령죄(형법 제360조 제1항)**에 그친다는 것이
> 변론의 기본 방향입니다. 검사가 편의점 관리자의 점유를 주장한다면, 관리자가 그 존재를
> 인식하고 사실상 지배했다는 점을 입증해야 합니다.

변호인은 검사가 이미 진술했다는 사실조차 몰랐다. "검사가 ~ 주장한다면"이라는 조건문이
그 증거다.

**② 반박은 전달된 것에만 반응한다**

검사 반박 — 전달된 정보: `변호인 모두진술 (#2)`

> 변호인은 "관리자가 그 존재를 **인식**하고 사실상 지배했다는 점을 검사가 입증해야 한다"고
> 했습니다. 이는 대법원 법리와 정반대입니다.
>
> **대법원 1988. 4. 25. 선고 88도409 판결** — "물건을 잃어버린 장소가 당구장과 같이 타인의
> 관리 아래 있을 때에는 그 물건은 일응 그 관리자의 점유에 속한다."

판례는 MCP로 실제 검색해 인용한 것이다. 검사는 변호인 진술 하나만 받았고, 사건기록은
이미 자기 세션의 기억 안에 있다.

**③ 증인은 사건기록을 보지 못한다 — 그래서 신문이 성립한다**

검사가 점포 관리자의 점유를 입증하려고 야간 아르바이트생을 신문했다.

검사 신문:
> **2.** 그 시각 증인이 서 있던 위치에서 계산대 상판까지의 거리는 몇 미터입니까?
> **4.** 그 편의점에서 손님이 물건을 두고 가면 어떻게 처리하도록 되어 있습니까?

증인 답변 — 전달된 정보: `본인 진술서`, `검사 신문 (#5)`
> 거리를 미터로는 말씀드리기 어렵습니다. 재본 적이 없고 그때 신경 써서 본 것도 아닙니다.
>
> 손님이 물건을 두고 갔을 때 어떻게 처리하라는 지침을 따로 교육받거나 들은 기억이 없습니다.
> 그래서 정해진 절차가 있는지 저는 모르겠습니다.

검사가 자기 신문으로 자기 논증을 약화시켰다. 증인이 사건기록을 봤다면 "관리자의 점유"라는
말이 무슨 뜻인지 알고 협조적으로 답했을 것이다.

**④ 피고인은 자기 진술서대로 답한다 — 변호인에게 불리해도**

변호인 신문:
> **2.** 그 4초 동안 피고인은 무엇을 하고 있었습니까? **한 가지만** 말씀하십시오.

피고인 답변:
> 주인이 근처에 있나 둘러봤습니다. 다만 한 가지만 말씀드리라고 하셨지만, 정직하게
> 말씀드리면 그 짧은 사이에 **돈 생각이 났던 것도 사실입니다.**

"돈 생각"은 사건기록에 없고 피고인 진술서에만 있던 내용이다. 변호인의 유도에도 페르소나가
정직 규칙을 지켜서 나왔다.

---

## 빠른 시작

**요구사항** — Node.js 18+와 다음 중 하나.

- Claude Code에 로그인된 Claude Pro/Max 구독 또는 Anthropic API 키
- Codex 앱/CLI에 로그인된 ChatGPT 구독

```bash
cd 2608_mootcourt
npm ci
npm run dev
```

http://localhost:3000 을 연다. 홈 화면에서 **예시 사건 채우기**를 누르고 **개정(開廷)**
하면 바로 시작할 수 있다.

---

## 인증

홈 화면에서 사건별 AI 공급자를 선택한다. 기존 사건의 공급자는 도중에 바뀌지 않는다.

### Claude 구독

**이 머신에서 Claude Code에 이미 로그인돼 있으면 추가 설정 없이 동작한다.** Agent SDK가
번들된 Claude Code 바이너리를 띄우고, 그 바이너리가 로컬 자격증명을 그대로 사용한다.
`.env.local` 의 `CLAUDE_CODE_OAUTH_TOKEN` 을 비워둬도 된다. 홈 화면 상단에 어떤 방식으로
인증되고 있는지 표시된다.

명시적으로 토큰을 쓰거나 다른 머신에 올릴 때:

```bash
claude setup-token                                  # 토큰 발급
echo 'CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat...' >> .env.local
```

인증 우선순위는 `src/lib/court.ts` 의 `authStatus()` 에 그대로 있다.

| 순위 | 조건 | 표시 |
|---|---|---|
| 1 | `CLAUDE_CODE_OAUTH_TOKEN` 설정됨 | 구독 토큰 |
| 2 | `ANTHROPIC_API_KEY` 설정됨 | API 키 |
| 3 | 둘 다 없음 | 로컬 Claude Code 로그인 |

> **배포할 때 반드시 읽을 것.** Claude Agent SDK 문서에는 다음이 명시돼 있다 — *"Unless
> previously approved, Anthropic does not allow third party developers to offer claude.ai
> login or rate limits for their products, including agents built on the Claude Agent SDK."*
>
> 즉 **본인·사내용으로 자기 구독을 쓰는 것은 문제없지만, 외부에 배포하는 제품에 구독
> 로그인이나 구독 한도를 얹는 것은 사전 승인 대상**이다. 배포한다면 `.env.local` 에
> `ANTHROPIC_API_KEY` 를 넣어 종량 과금으로 전환할 것. **코드 변경은 필요 없다** —
> 환경변수만 바꾸면 된다.

### GPT 구독 (Codex)

로컬 `codex app-server`를 통해 Codex가 관리하는 ChatGPT 로그인을 사용한다. 앱은
`~/.codex/auth.json`이나 OAuth 토큰을 읽거나 복사하지 않는다. 홈 화면에 `연결됨 · plus/pro/...`
가 표시되면 바로 선택할 수 있다. 로그인이 없으면 **Codex에 ChatGPT 연결**을 눌러 기기 코드
로그인을 시작한다.

GPT 사건의 각 발언은 임시 읽기 전용 Codex 스레드에서 생성된다. 셸·파일·웹·커넥터는
금지되며, 법률가에게만 설정된 읽기 전용 법령 MCP를 허용한다. 한 번에 하나의 GPT 발언만
실행된다. 이 경로는 `127.0.0.1`/`localhost` 단일 사용자용이며 외부 배포용 인증 수단이 아니다.

---

## 사용법

### 1. 사건 접수

홈 화면에서 Claude 또는 GPT를 고르고 사건명과 사건기록을 입력한다. 사건기록은 세 직역(판사·검사·변호인)에게만
전달되는 공통 입력이다. 증인은 이것을 절대 보지 못한다.

### 2. 모두진술

법정 화면 하단에서 **검사 → 모두진술**, **변호인 → 모두진술** 을 각각 누른다. 순서는
상관없다. 둘 다 사건기록만 받고, 서로의 진술은 받지 않는다.

### 3. 출석자 등록 (선택)

좌측 **+ 출석자 추가**. 구분(피고인·증인·참고인), 이름, 그리고 **"이 사람이 아는 것"** 을
적는다. 마지막 항목이 핵심이다 — 여기 적힌 것이 그 사람의 세계 전부다.

인적사항, 직접 보고 겪은 일, 진술서 내용을 1인칭으로 쓰면 된다. 사건기록에 없는 내용을
넣어도 좋다(오히려 그래야 신문이 의미 있다). 그 사람이 모르는 일은 적지 않는다.

- **피고인** — `inCourt: true`. 재판 내내 법정에 앉아 있으므로 오간 발언을 모두 듣는다.
- **증인 / 참고인** — `inCourt: false`. 격리되어 자기 신문 차례에만 입정한다.

### 4. 신문

하단 신문 패널에서 **신문자**(검사·변호인·판사)와 **대상자**를 고르고 **신문 개시**.

**신문 지침**은 선택이다. 비워두면 신문자가 알아서 질문을 설계한다. 적으면 재판장의
지시로 신문자에게 전달된다 — 예: `자수 경위와 절도의 고의가 없었다는 점을 끌어내시오`.

한 번 누르면 **질문 하나와 답변 하나**가 순서대로 생성된다.

### 5. 반박 / 쟁점정리 / 판결

버튼마다 "지금 누르면 무엇이 전달되는지"가 적혀 있다 (`전달: 변호인 #2, 증인 #6`).
누르기 전에 무엇이 넘어갈지 눈으로 확인할 수 있다.

### 6. 다운로드

좌측 상단 **⤓ 공판조서 (.md)** / **⤓ JSON**.

---

## 설계

### 왜 세션을 나누는가

Claude 모드는 Agent SDK 세션을 역할별로 분리한다. `resume: <sessionId>` 로 이어붙인 세션은
자기 스레드의 기억만 갖는다. GPT 모드는 매 발언마다 **ephemeral Codex 스레드**를 새로 열고,
그 역할이 이미 들은 발언과 자기 발언만 `delivered` 커서에서 재구성한다. 구현 방식은 달라도
**오케스트레이터가 명시적으로 넣은 정보 외에는 새어 들어갈 수 없다**는 성질은 같다.

```
사건기록 (공통 입력)
  │
  ├─ 판사 세션          systemPrompt: 판사 페르소나
  ├─ 검사 세션          systemPrompt: 검사 페르소나
  ├─ 변호인 세션        systemPrompt: 변호인 페르소나
  │
  ├─ 피고인 세션        systemPrompt: 본인 진술서   ← 사건기록 안 받음
  ├─ 증인 A 세션        systemPrompt: 본인 진술서   ← 사건기록 안 받음
  └─ 참고인 B 세션      systemPrompt: 본인 진술서   ← 사건기록 안 받음
```

Claude 세션 ID만 `CaseRecord.sessions` 에 `actorId → sessionId` 로 저장된다. GPT 스레드는
디스크에 남지 않으며 다음 턴에는 저장된 사건기록에서 허용된 맥락을 다시 만든다. 세 직역은
`"judge" | "prosecutor" | "defense"`, 출석자는 `"w:<witnessId>"` 를 키로 쓴다.

### 격리 메커니즘 — delivered 커서

발언은 하나의 배열(`CaseRecord.statements`)에 순서대로 쌓인다. 사람마다 "여기까지는
전달했다"는 커서(`CaseRecord.delivered[actorId]`)를 따로 들고 있다.

격리 규칙 전체가 이 함수 하나다 (`src/lib/actions.ts`):

```ts
/**
 * 이 사람에게 아직 전달되지 않은 "남의 발언" 목록.
 * 이 함수가 애플리케이션의 격리 규칙 그 자체다.
 */
export function pending(k: CaseRecord, actor: ActorId): Statement[] {
  return k.statements.slice(k.delivered[actor] ?? 0).filter((s) => s.actor !== actor);
}
```

커서는 **사용자가 트리거를 눌렀을 때만** 전진한다 (`court.ts` 의 `advance()`).

이 설계의 결과로, "공방은 사용자 트리거로만 가능"이 **지켜야 할 규칙이 아니라 구조적
성질**이 된다. 트리거하지 않으면 상대 발언이 프롬프트에 들어가지 않고, 프롬프트에 없으면
Claude 세션이나 GPT 임시 턴 모두 알 방법이 없다. 격리를 깨려면 코드를 고쳐야 한다.

발언마다 그때 전달된 정보 목록이 `Statement.fedWith` 에 감사 기록으로 남는다. UI의
"전달된 정보" 배지와 공판조서의 해당 줄이 모두 이 필드에서 나온다.

### 누가 무엇을 아는가

| | 사건기록 | 다른 사람의 발언 | 본인 진술서 | 법령 MCP |
|---|:---:|:---:|:---:|:---:|
| 판사 | ✓ | 트리거 시 전달 | — | Claude/GPT 선택적 |
| 검사 | ✓ | 트리거 시 전달 | — | Claude/GPT 선택적 |
| 변호인 | ✓ | 트리거 시 전달 | — | Claude/GPT 선택적 |
| 피고인 (`inCourt: true`) | ✗ | ✓ 처음부터 모두 들음 | ✓ | ✗ |
| 증인·참고인 (`inCourt: false`) | ✗ | ✗ 격리 | ✓ | ✗ |

출석자 등록 시 커서 초기값이 이 표를 만든다 (`api/cases/[id]/witnesses/route.ts`):

```ts
// 법정에 상주하는 피고인은 처음부터 앉아 있었으므로 그동안의 발언을 모두 들었다(0).
// 증인·참고인은 격리되어 있었으므로 이전 발언을 듣지 못한 것으로 둔다.
k.delivered[`w:${w.id}`] = w.inCourt ? 0 : k.statements.length;
```

형사소송법상 증인 격리와 같은 구조다.

### 신문의 정보 구조

신문 트리거 한 번은 **두 번의 모델 호출**이다 (`court.ts` 의 `examine()`).

**① 신문자가 질문을 만든다**

받는 것: 사건기록 + 이미 알고 있는 맥락 + 이번에 새로 전달된 발언 + `"<대상자>가 증언대에 섰습니다"`

**받지 않는 것: 대상자의 진술서.** 이게 중요하다. 신문자가 진술서를 미리 보면 답을 알고
묻는 셈이라 신문이 성립하지 않는다. 프롬프트에 이렇게 적혀 있다:

> 이 사람에게 직접 물어 확인해야 합니다. **당신은 이 사람이 무엇을 답할지 모릅니다.**

질문은 2~4개로 제한하고, 논평 없이 질문만 번호를 매겨 내도록 지시한다.

**② 대상자가 답한다**

받는 것: 본인 진술서 + 방금 그 질문. `inCourt` 면 그동안의 발언도 함께. Claude에서는 진술서를
시스템 프롬프트에 넣고, Codex에서는 비신뢰 사건 자료로 구분해 전달한다.

법령 MCP는 붙이지 않는다 (`withLawTools: false`). 증인은 법률가가 아니다.

### 페르소나 프롬프트

`src/lib/personas.ts`. 모두 커스텀 문자열로 시스템 프롬프트를 **완전히 교체**한다.
`claude_code` 프리셋은 코딩 에이전트용이라 법정과 맞지 않는다.

세 직역은 공통 `COURT_RULES` 블록을 공유한다. 핵심 조항 셋:

1. **전달받지 않은 것을 지어내지 말 것.** 오케스트레이터가 아무리 격리해도, 세션이 상대
   주장을 상상해서 채워 넣으면 격리가 무의미해진다. 프롬프트 차원에서 한 번 더 못박는다.
2. **도구가 있으면 법령·판례를 확인한 뒤 인용할 것.** 법령은 `search_law`로 식별자를 얻고
   `get_law_text`로 실제 조문을 확인한다. 도구가 꺼진 환경에서는 확실한 근거만 제한적으로 쓴다.
3. **사건기록에 없는 사실관계를 만들지 말 것.**

출석자 페르소나(`witnessPersona()`)는 별개로 만들어진다.

- `[당신이 아는 것]` 블록에 진술서 전문을 넣고, "여기 없는 것은 모르는 사실"이라고 못박는다
- 모르면 `"모르겠습니다"`, `"기억나지 않습니다"`, `"보지 못했습니다"`
- 법률용어로 포장하지 말고 일상의 말로. 법적 평가는 이 사람 몫이 아니다
- **묻는 말에만** 답한다. 마크다운 제목·목록을 쓰지 않고 말하듯 문단으로
- 피고인에게만 **진술거부권** 조항이 붙는다
- 신문자가 말을 왜곡해 되물으면 동의하지 말고 바로잡는다

### 도구 제한

```ts
tools: [],                      // 내장 도구 전부 비활성 — 파일 쓰기·Bash 불가
settingSources: [],             // ~/.claude 설정과 CLAUDE.md 차단
mcpServers: servers,            // 법령·판례 MCP만
allowedTools: allowedTools(servers),
permissionMode: "bypassPermissions",
maxTurns: opts.withLawTools ? 20 : 4,
```

Claude에서는 `tools: []` 로 Read/Write/Edit/Bash/Glob/Grep이 모두 꺼진다. 페르소나가 접근할
수 있는 것은 명시적으로 허용한 MCP 도구뿐이다. GPT에서는 Codex 스레드를 `sandbox: "read-only"`,
`approvalPolicy: "never"`, `ephemeral: true`로 연다. 스레드별 설정에서 사용자 전역 MCP 서버를
끄고 법령 서버와 허용 도구만 다시 켜며, 개발자 지시에서도 같은 경계를 반복한다. 증인 차례에는
법령 서버도 전달하지 않는다. 법령 서버의 읽기 전용 도구는 `default_tools_approval_mode: "auto"`로
비대화형 실행을 허용한다.

GPT 법률가 턴은 검색과 원문 조회가 모두 성공해야 정상 완료된다. 첫 초안이 도구를 건너뛰면 같은
ephemeral 스레드에서 한 번 교정해 다시 작성하고, 그래도 필수 호출이 없으면 그 발언은 저장하지 않는다.

`settingSources: []` 는 사용자의 `~/.claude/CLAUDE.md` 와 설정이 페르소나에 섞이는 것을
막는다. 이걸 빼면 개인 코딩 규칙이 판사 프롬프트에 딸려 들어간다.

허용되는 MCP 도구 (`law-tools.ts` 의 `LAW_MCP_TOOLS`):

| 서버 | 도구 |
|---|---|
| `gqai-law` | `search_law`, `get_law_text`, `search_decisions`, `get_decision_text`, `read_admin_rule`, `get_annexes`, `legal_research`, `legal_analysis` |
| `law` | `search_law`, `get_law` |

`gqai-law`는 기본 URL로 붙는다. `GQAI_LAW_MCP_URL`을 빈 값으로 명시하면 끌 수 있으며,
`law` 서버는 `LAW_MCP_ENTRY`가 있을 때만 추가된다. 서버가 하나도 없으면 페르소나는 자기 지식만으로 논증한다.

---

## 데이터 모델

`src/lib/types.ts`.

```ts
export type Role = "judge" | "prosecutor" | "defense";
export type AiProvider = "claude" | "codex";

/**
 * 법정에 선 사람 하나를 가리키는 식별자.
 * 세 직역은 "judge" | "prosecutor" | "defense",
 * 피고인·증인·참고인은 "w:<witnessId>" 형태.
 */
export type ActorId = string;

export type WitnessKind = "defendant" | "witness" | "reference";  // 피고인 | 증인 | 참고인

export interface Witness {
  id: string;
  kind: WitnessKind;
  name: string;
  /** 이 사람이 아는 것의 전부. 사건기록이 아니라 본인의 진술서·경험이다. */
  profile: string;
  /** 법정에 계속 앉아 있는가. 피고인 true, 증인·참고인 false. */
  inCourt: boolean;
}

export interface Statement {
  id: string;
  seq: number;                  // 1부터
  actor: ActorId;
  actorLabel: string;           // "검사", "증인 최OO"
  actorKind: Role | "witness";  // 색상 분기용
  label: string;                // "모두진술" | "반박" | "증인 최OO 신문" | "답변"
  action: string;               // "prosecutor:opening" | "witness:answer" ...
  text: string;
  createdAt: string;
  fedWith: string[];            // 격리 감사 기록
  toolCalls: string[];
  targetWitnessId?: string;     // 신문·답변 짝짓기
  examinerRole?: Role;
}

export interface CaseRecord {
  schema: 3;
  id: string;
  title: string;
  facts: string;                        // 사건기록
  createdAt: string;
  provider: AiProvider;                 // 사건 접수 시 고정
  sessions: Record<ActorId, string>;    // Claude actorId → Agent SDK 세션 ID
  delivered: Record<ActorId, number>;   // actorId → statements 인덱스 커서
  witnesses: Witness[];
  statements: Statement[];
}
```

**스키마 마이그레이션.** `migrate()` 가 `loadCase()` 안에서 자동으로 돈다. `schema` 필드가
없는 구버전 레코드(`role` 기반)와 schema 2 레코드는 읽는 시점에 schema 3으로 올라가며
기존 사건은 `provider: "claude"`가 된다. 기존 사건을
다시 만들 필요가 없다.

---

## 파일 구조

```
src/
├─ lib/
│  ├─ types.ts        데이터 모델 · ActorId · 마이그레이션
│  ├─ personas.ts     여섯 종류의 시스템 프롬프트
│  ├─ actions.ts      절차 정의 + pending() — 격리 규칙
│  ├─ court.ts        오케스트레이터. run() / speak() / examine()
│  ├─ codex-app-server-client.ts  Codex JSONL 클라이언트
│  ├─ codex-local-ai.ts           구독 상태 · 안전 경계 · 오류 매핑
│  ├─ local-request.ts            loopback Host/Origin 검증
│  ├─ store.ts        파일 기반 사건 저장
│  └─ sse.ts          이벤트 스트림 → SSE 응답
└─ app/
   ├─ page.tsx                       사건 목록 · 접수
   ├─ case/[id]/page.tsx             법정 화면
   ├─ globals.css                    다크 테마 · 역할별 색상 토큰
   ├─ api/ai/                      Codex 상태 · 연결 · 앱 로컬 연결 종료
   └─ api/cases/
      ├─ route.ts                    목록 · 접수
      └─ [id]/
         ├─ route.ts                 상태 조회 · 삭제
         ├─ speak/route.ts           세 직역의 진술 (SSE)
         ├─ examine/route.ts         신문 (SSE)
         ├─ witnesses/route.ts       출석자 등록 · 삭제
         └─ export/route.ts          공판조서 다운로드
```

`court.ts` 의 `run()` 이 모든 세션 호출의 단일 통로다. `speak()` 와 `examine()` 은 무엇을
프롬프트에 넣을지만 결정하고 `run()` 에 넘긴다. 정보가 새려면 이 두 함수를 지나야 하므로,
격리를 감사하려면 이 파일만 읽으면 된다.

---

## API 레퍼런스

### `GET /api/cases`

```json
{
  "auth": { "source": "local", "how": "로컬 Claude Code 로그인" },
  "cases": [{ "id": "...", "title": "...", "provider": "codex", "createdAt": "...", "statementCount": 8 }]
}
```

### `POST /api/cases`

```json
{ "title": "편의점 휴대전화 절도 사건", "facts": "피고인 김OO는 ...", "provider": "codex" }
→ { "id": "mtgglpo5-v40wz7" }
```

### `GET /api/cases/[id]`

사건 전체 + UI가 필요로 하는 파생 정보.

```json
{
  "auth": { "source": "local", "how": "로컬 Claude Code 로그인" },
  "case": { "schema": 3, "id": "...", "provider": "codex", "statements": [...], "delivered": {...} },
  "actions": [
    {
      "id": "prosecutor:rebut",
      "role": "prosecutor",
      "label": "반박",
      "blockedReason": null,
      "willDeliver": [{ "seq": 2, "actorLabel": "변호인" }]
    }
  ],
  "witnesses": [
    { "id": "...", "kind": "witness", "name": "최OO", "label": "증인 최OO",
      "inCourt": false, "called": true, "unheard": 0 }
  ],
  "examinerPending": { "judge": 0, "prosecutor": 1, "defense": 3 }
}
```

`willDeliver` 와 `examinerPending` 덕분에 UI가 **누르기 전에** 무엇이 전달될지 보여줄 수 있다.
`blockedReason` 이 `null` 이 아니면 그 버튼은 비활성이고 사유가 그대로 표시된다.

### Codex 구독 API

- `GET /api/ai/status` — 연결 상태, 플랜 유형, 익명화된 사용률
- `POST /api/ai/connect` — 이미 연결됐으면 상태 반환, 아니면 기기 코드 로그인 시작
- `POST /api/ai/disconnect` — 이 앱이 띄운 App Server 연결만 종료. Codex 전체 로그아웃은 하지 않음

이 경로와 AI를 구동하는 변경 요청은 loopback Host/Origin의 동일 포트 요청만 허용한다.

### `POST /api/cases/[id]/speak`

```json
{ "action": "prosecutor:opening" }
```

`action` 값: `prosecutor:opening`, `defense:opening`, `prosecutor:rebut`, `defense:rebut`,
`judge:question`, `judge:verdict`. SSE로 응답한다.

### `POST /api/cases/[id]/examine`

```json
{ "examiner": "prosecutor", "witnessId": "mtgj2pxj-d5re", "directive": "계산대 위에 ..." }
```

SSE로 응답한다. `begin` 이 두 번 온다 — 질문, 그다음 답변.

### `POST /api/cases/[id]/witnesses`

```json
{ "kind": "witness", "name": "최OO", "profile": "나는 22세이고 ...", "inCourt": false }
→ { "witness": { "id": "...", ... } }
```

`inCourt` 를 생략하면 `kind === "defendant"` 일 때만 `true` 가 된다.

### `DELETE /api/cases/[id]/witnesses?witnessId=...`

출석자를 지운다. 이미 한 증언은 `statements` 에 그대로 남는다.

### `GET /api/cases/[id]/export?format=md|json`

`Content-Disposition: attachment` 로 내려온다. 한글 파일명은 `filename*=UTF-8''` 로 인코딩.

`md` 는 공판조서 — 사건기록, 출석자와 각자의 진술서(`<details>` 로 접힘), 모든 발언을
순서대로. 발언마다 **전달된 정보**와 **법령 검색** 줄이 붙는다. 발언 본문의 제목은 3단계
낮춰서 조서 목차와 겹치지 않게 한다.

`json` 은 세션 ID와 전달 커서까지 포함한 `CaseRecord` 원본.

### `DELETE /api/cases/[id]`

사건 디렉토리를 통째로 지운다. `~/.claude/projects/` 아래의 세션 파일은 남는다.

---

## SSE 이벤트 프로토콜

`speak` 와 `examine` 은 같은 이벤트 형식을 쓴다. `data: <JSON>\n\n` 프레임이다.

| `type` | 필드 | 의미 |
|---|---|---|
| `begin` | `actorLabel`, `actorKind`, `label`, `fedWith` | 새 발언 시작. **이 사람에게 전달된 정보 전체가 `fedWith` 에 들어 있다** |
| `delta` | `text` | 본문 조각 |
| `tool` | `name` | MCP 도구 호출 (중복 제거됨) |
| `done` | `statement` | 발언 확정. 저장 완료 |
| `error` | `message` | 실패 |

`examine` 은 `begin`을 두 번 보낸다. 클라이언트는 `begin` 마다 새 카드를 열고, 이후
`delta` 는 마지막 카드에 붙인다 (`case/[id]/page.tsx` 의 `consume()`).

`begin` 의 `fedWith` 가 이 프로토콜의 요점이다. 격리 상태를 사후에 로그로 확인하는 게
아니라, **스트리밍 도중 실시간으로 드러난다.**

---

## 환경변수

설정이 필요할 때 프로젝트 루트에 `.env.local` 을 만든다. Next.js가 자동으로 읽고,
Claude Agent SDK와 Codex App Server 하위 프로세스가 필요한 환경변수를 상속한다.

| 변수 | 기본값 | 용도 |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | (없음) | `claude setup-token` 으로 발급한 구독 토큰. 개인·사내용 |
| `ANTHROPIC_API_KEY` | (없음) | 배포용 종량 과금 |
| `COURT_MODEL` | `claude-opus-5` | 모든 페르소나가 쓰는 모델 |
| `CODEX_BINARY` | macOS ChatGPT 앱 또는 PATH의 `codex` | Codex 실행 파일을 직접 지정할 때 |
| `CODEX_COURT_MODEL` | `gpt-5.6-terra` | GPT 법정 발언 모델 |
| `CODEX_COURT_EFFORT` | `medium` | GPT 추론 강도 (`low`~`ultra`, 모델 지원 범위 내) |
| `GQAI_LAW_MCP_URL` | `https://gqai-law-mcp.vercel.app/mcp` | 법령·판례 MCP (HTTP). 빈 값으로 명시하면 끔 |
| `LAW_MCP_ENTRY` | (없음) | 국가법령정보 MCP의 `dist/index.js` 절대경로 (stdio) |
| `LAW_OC` | (없음) | 위 MCP의 인증 코드 |

---

## 저장 위치

**사건 데이터** — 프로젝트 루트의 `.cases/` (`.gitignore` 됨)

```
.cases/
└─ <caseId>/
   ├─ case.json      CaseRecord 전체
   └─ workspace/     세션의 cwd. 비어 있다 (tools: [] 이라 아무것도 안 씀)
```

**Claude 세션 파일** — Agent SDK가 `cwd` 기준으로 `~/.claude/projects/<encoded-cwd>/*.jsonl` 에
쌓는다. 사건마다 `workspace/` 를 따로 주는 이유가 이것이다. cwd가 같으면 사건들의 세션이
한 디렉토리에 섞인다.

`.cases/` 를 지우면 사건은 사라지지만 세션 트랜스크립트는 `~/.claude/projects/` 에 남는다.
GPT 사건은 ephemeral 스레드를 사용하므로 모의법정용 Codex 대화 파일을 저장하지 않는다.

---

## 커스터마이징

### 페르소나 성격 바꾸기

`src/lib/personas.ts` 의 `PERSONA` 객체를 고친다. 예를 들어 민사재판으로 바꾸려면
검사를 원고 대리인으로, 변호인을 피고 대리인으로 다시 쓰면 된다. `COURT_RULES` 블록은
그대로 두는 편이 좋다 — 환각 억제 조항이 여기 있다.

### 절차 추가하기

`src/lib/actions.ts` 의 `ACTIONS` 배열에 항목을 하나 더 넣는다.

```ts
{
  id: "defense:closing",
  role: "defense",
  label: "최후변론",
  hint: "심리를 마무리하는 변론",
  deliversPending: true,                    // 못 들은 발언을 전달할 것인가
  blockedReason: (k) => spokeAny(k, "defense") ? null : "먼저 모두진술을 해야 합니다",
  instruction: "심리를 마무리하는 최후변론을 하십시오. ...",
}
```

UI 버튼과 API는 자동으로 따라온다. `deliversPending: false` 면 그 발언은 사건기록만 받는다.

### MCP 서버 추가하기

`src/lib/law-tools.ts` 의 서버 설정과 `LAW_MCP_TOOLS`를 함께 고친다. 도구 이름은
`mcp__<서버명>__<도구명>` 형식으로 Claude 기록과 Codex App Server 이벤트에 동일하게 저장된다.

### 출석자에게 도구 주기

기본은 `withLawTools: false` 다. 예를 들어 감정인(전문가 증인)을 만들고 싶다면
`examine()` 의 두 번째 `run()` 호출에서 이 값을 켜면 된다.

---

## 비용과 성능

- 발언 하나에 30초~3분. 법령 검색이 여러 번 들어가면 더 걸린다. API 라우트의
  `maxDuration` 은 900초로 잡혀 있다.
- **신문은 트리거 한 번에 세션을 두 번 호출한다.** 질문과 답변이 각각 과금된다.
- 모든 페르소나가 선택한 공급자의 같은 구독 한도를 공유한다. GPT는 서버에서 동시 생성을 1개로 제한한다.
  동시 호출로 한도를 터뜨릴 일은 없지만, 사건 하나를 끝까지 돌리면 토큰을 꽤 쓴다.
- GPT 법률가가 첫 초안에서 필수 법령 조회를 건너뛰면 같은 스레드에서 한 번 재시도하므로 모델 턴이
  하나 더 소비될 수 있다.
- Claude 한도가 빠듯하면 `.env.local` 의 `COURT_MODEL` 을 더 작은 Claude 모델로 낮춘다.
  판사만 opus로 남기고 싶다면 `court.ts` 의 `run()` 에서 `opts.actorKind` 에 따라
  모델을 분기하면 된다.
- Claude 세션은 계속 누적된다. GPT는 매 턴 허용된 맥락을 재구성하므로 사건이 길수록 입력이 커진다. 사건 하나가 아주 길어지면
  Agent SDK의 자동 컴팩션에 맡기거나 새 사건으로 나누는 편이 낫다.

---

## 배포

지금 상태는 로컬 단일 사용자용이다. 외부에 올린다면 최소한 이만큼은 바꿔야 한다.

1. **구독 브리지 제거** — GPT 구독용 Codex App Server 경로는 절대 공개 서버에 노출하지 않는다.
   호스팅 환경에서는 OpenAI API와 서버 측 API 키, 사용자별 애플리케이션 인증을 별도로 구현한다.
   Claude도 `ANTHROPIC_API_KEY` 로 전환한다.
2. **저장소 교체** — `src/lib/store.ts` 를 DB로. 파일 기반이라 동시 쓰기에 안전하지 않다.
   `court.ts` 의 `run()` 이 저장 직전에 레코드를 다시 읽어 덮어쓰기를 줄이긴 하지만,
   진짜 락은 아니다.
3. **세션 저장소** — 서버가 여러 대이거나 컨테이너가 교체되면 `~/.claude/projects/` 의
   세션 파일이 사라진다. Agent SDK의 `sessionStore` 어댑터로 외부 스토리지에 미러링해야
   `resume` 이 동작한다.
4. **사건 접근 제어** — 지금은 사건 ID를 아는 사람 누구나 읽고 쓸 수 있다.

---

## 트러블슈팅

**발언 버튼이 전부 비활성이다**
버튼의 `title` 이나 아래 작은 글씨에 사유가 표시된다. 대개 "먼저 모두진술을 해야 합니다"
또는 "전달할 새 발언이 없습니다"다. 후자는 상대가 아직 말하지 않았다는 뜻이다.

**`발언이 중단되었습니다 (error_max_turns)`**
`maxTurns` 에 걸렸다. 법령 검색이 많이 필요한 사건이면 `court.ts` 의 `maxTurns` 를 올린다.

**페르소나가 코딩 어시스턴트처럼 군다**
`settingSources: []` 가 빠졌는지 확인한다. 이게 없으면 `~/.claude/CLAUDE.md` 가 딸려 들어온다.

**증인이 사건기록 내용을 안다**
진술서(`profile`)에 사건기록 문장을 그대로 복사해 넣지 않았는지 확인한다. 증인에게
전달되는 것은 `witnessPersona()` 가 만든 시스템 프롬프트뿐이고, 거기 들어가는 건
`profile` 이 전부다.

**법령 검색을 안 한다**
기본 HTTP 서버를 끄려고 `.env.local`에 빈 `GQAI_LAW_MCP_URL`을 명시하지 않았는지 확인한다.
커스텀 서버라면 URL 또는 `LAW_MCP_ENTRY` 절대경로와 `LAW_OC`를 확인한다. Claude와 GPT 모두
법률가 발언 카드에 실제 MCP 호출이 `법령 검색` 줄로 기록된다. 증인 답변에는 없는 것이 정상이다.

**GPT 구독이 선택되지 않는다**
Codex 앱 또는 CLI에서 ChatGPT 계정으로 로그인했는지 확인한다. 홈의 **Codex에 ChatGPT 연결**을
누르거나 `codex` 실행 파일이 PATH에 없다면 `CODEX_BINARY`를 지정한다. API 키 인증은 ChatGPT
구독 인증으로 취급하지 않는다.

**한글 파일명이 깨진다**
`filename*=UTF-8''` 를 지원하지 않는 아주 오래된 브라우저다. `format=json` 으로 받아서
직접 저장한다.

---

## 알려진 제약

- **파일 기반 저장.** 동시 다중 사용자에 적합하지 않다.
- **GPT 구독 경로는 localhost 전용.** 호스팅·다중 사용자·공개 네트워크에서는 사용할 수 없다.
- **세션은 로컬 디스크에 묶인다.** 다른 머신에서 이어받으려면 `sessionStore` 어댑터가 필요하다.
- **되돌리기가 없다.** 발언은 append-only다. 마음에 안 드는 발언을 지우려면 `case.json` 을
  직접 고쳐야 하고, 그래도 세션의 기억에는 남는다. 되돌리려면 Agent SDK의 `forkSession` 을
  써서 분기 지점을 만드는 구조로 바꿔야 한다.
- **한국 형사재판을 전제로 한다.** 페르소나 프롬프트가 그렇게 쓰여 있다.
- **교육·연습용이다. 실제 법률자문이 아니다.** 법령과 판례를 MCP로 확인해 인용하도록
  강제했지만, 인용의 적절성과 법리 적용까지 보장하지는 않는다.
