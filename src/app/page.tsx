"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { AiProvider } from "@/lib/types";

interface CaseSummary {
  id: string;
  title: string;
  createdAt: string;
  statementCount: number;
  provider: AiProvider;
}

type CodexStatus = {
  state: "connected" | "authRequired" | "unavailable";
  planType: string | null;
  rateLimit?: { usedPercent: number | null; resetsAt: number | null; reached: boolean };
};

const SAMPLE = `피고인 김OO(35세, 남)은 2026. 3. 14. 23:40경 서울 강남구 소재 편의점에서
계산대 위에 놓여 있던 피해자 이OO 소유의 휴대전화(시가 120만 원 상당)를 발견하고,
주위에 사람이 없는 틈을 타 이를 가지고 나왔다.

피고인은 경찰 조사에서 "누가 버리고 간 물건인 줄 알았다"고 진술하였다.
매장 CCTV에는 피고인이 휴대전화를 집어 들고 약 4초간 주위를 둘러본 뒤
주머니에 넣는 장면이 촬영되어 있다.

피해자는 사건 발생 20분 후 편의점으로 돌아와 분실 사실을 신고하였다.
피고인은 다음 날 오전 자진하여 경찰서에 출석해 휴대전화를 반환하였고,
피해자와 합의하였다. 피고인에게는 동종 전과가 없다.`;

export default function Home() {
  const router = useRouter();
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [auth, setAuth] = useState<{ source: string; how: string } | null>(null);
  const [codex, setCodex] = useState<CodexStatus | null>(null);
  const [provider, setProvider] = useState<AiProvider>("claude");
  const [title, setTitle] = useState("");
  const [facts, setFacts] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    void fetch("/api/cases")
      .then((r) => r.json())
      .then((d) => {
        setCases(d.cases);
        setAuth(d.auth);
      });
    void fetch("/api/ai/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setCodex(d));
  };

  useEffect(() => {
    refresh();
  }, []);

  async function create() {
    setBusy(true);
    const res = await fetch("/api/cases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, facts, provider }),
    });
    setBusy(false);
    if (!res.ok) {
      alert((await res.json()).error);
      return;
    }
    const { id } = await res.json();
    router.push(`/case/${id}`);
  }

  async function connectCodex() {
    const res = await fetch("/api/ai/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const result = await res.json();
    if (!res.ok) return alert(result.message ?? "Codex 연결에 실패했습니다.");
    if (result.state === "loginRequired") {
      window.open(result.login.verificationUrl, "_blank", "noopener,noreferrer");
      alert(`브라우저에서 코드 ${result.login.userCode}를 입력한 뒤 상태 새로고침을 눌러주세요.`);
    }
    refresh();
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-14">
      <h1 className="text-2xl font-bold tracking-tight">모의법정</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        판사·검사·변호인이 선택한 AI 구독의 독립된 맥락으로 움직입니다. 세 페르소나는 서로의
        정보를 공유하지 않으며, 진술이 상대에게 전달되는 것은 당신이 버튼을 눌렀을 때뿐입니다.
      </p>

      {auth && (
        <div className="mt-6 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-xs text-[var(--muted)]">
          인증: <span className="text-[var(--ink)]">{auth.how}</span>
          {auth.source === "local" && (
            <>
              {" — "}이 머신의 Claude Code 로그인을 그대로 사용합니다. 다른 머신에 올리려면{" "}
              <code className="text-[var(--ink)]">claude setup-token</code> 으로 발급한 토큰을{" "}
              <code className="text-[var(--ink)]">.env.local</code> 의{" "}
              <code className="text-[var(--ink)]">CLAUDE_CODE_OAUTH_TOKEN</code> 에 넣으세요.
            </>
          )}
        </div>
      )}

      <section className="mt-8 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <h2 className="text-sm font-semibold">새 사건 접수</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setProvider("claude")}
            className="rounded-lg border p-3 text-left text-xs"
            style={{ borderColor: provider === "claude" ? "var(--defense)" : "var(--line)" }}
          >
            <span className="font-semibold">Claude 구독</span>
            <span className="mt-1 block text-[11px] text-[var(--muted)]">
              {auth?.how ?? "상태 확인 중…"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => codex?.state === "connected" && setProvider("codex")}
            className="rounded-lg border p-3 text-left text-xs disabled:opacity-50"
            style={{ borderColor: provider === "codex" ? "var(--defense)" : "var(--line)" }}
            disabled={codex?.state !== "connected"}
          >
            <span className="font-semibold">GPT 구독 (Codex)</span>
            <span className="mt-1 block text-[11px] text-[var(--muted)]">
              {codex?.state === "connected"
                ? `연결됨${codex.planType ? ` · ${codex.planType}` : ""}${
                    codex.rateLimit?.usedPercent != null
                      ? ` · 한도 ${Math.round(codex.rateLimit.usedPercent)}% 사용`
                      : ""
                  }`
                : codex?.state === "authRequired"
                  ? "ChatGPT 로그인 필요"
                  : codex?.state === "unavailable"
                    ? "Codex를 사용할 수 없음"
                    : "상태 확인 중…"}
            </span>
          </button>
        </div>
        {codex && codex.state !== "connected" && (
          <div className="mt-2 flex items-center gap-3 text-[11px] text-[var(--muted)]">
            <button onClick={connectCodex} className="underline underline-offset-4">
              Codex에 ChatGPT 연결
            </button>
            <button onClick={refresh} className="underline underline-offset-4">
              상태 새로고침
            </button>
          </div>
        )}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="사건명 (예: 편의점 휴대전화 절도 사건)"
          className="mt-3 w-full rounded-md border border-[var(--line)] bg-[var(--panel2)] px-3 py-2 text-sm outline-none focus:border-[var(--defense)]"
        />
        <textarea
          value={facts}
          onChange={(e) => setFacts(e.target.value)}
          placeholder="사건기록 — 사실관계, 증거, 피고인 진술 등"
          rows={10}
          className="mt-2 w-full resize-y rounded-md border border-[var(--line)] bg-[var(--panel2)] px-3 py-2 font-mono text-[13px] leading-relaxed outline-none focus:border-[var(--defense)]"
        />
        <div className="mt-3 flex items-center gap-3">
          <button
            onClick={create}
            disabled={
              busy || !title.trim() || !facts.trim() || (provider === "codex" && codex?.state !== "connected")
            }
            className="rounded-md bg-[var(--defense)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-35"
          >
            {busy ? "접수 중…" : "개정(開廷)"}
          </button>
          <button
            onClick={() => {
              setTitle("편의점 휴대전화 절도 사건");
              setFacts(SAMPLE);
            }}
            className="text-xs text-[var(--muted)] underline underline-offset-4 hover:text-[var(--ink)]"
          >
            예시 사건 채우기
          </button>
        </div>
      </section>

      {cases.length > 0 && (
        <section className="mt-10">
          <h2 className="text-sm font-semibold text-[var(--muted)]">진행 중인 사건</h2>
          <ul className="mt-3 space-y-2">
            {cases.map((k) => (
              <li key={k.id}>
                <Link
                  href={`/case/${k.id}`}
                  className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-sm transition hover:border-[var(--defense)]/60"
                >
                  <span className="font-medium">{k.title}</span>
                  <span className="text-xs text-[var(--muted)]">
                    {k.provider === "codex" ? "GPT" : "Claude"} · 발언 {k.statementCount}건 ·{" "}
                    {new Date(k.createdAt).toLocaleDateString("ko-KR")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
