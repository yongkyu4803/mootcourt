"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { PROVIDER_LABEL, type CaseRecord, type Role, type Statement, type Witness, type WitnessKind } from "@/lib/types";

type ActorKind = Role | "witness";

const ROLE_LABEL: Record<Role, string> = { judge: "판사", prosecutor: "검사", defense: "변호인" };
const COLOR: Record<ActorKind, string> = {
  judge: "var(--judge)",
  prosecutor: "var(--prosecutor)",
  defense: "var(--defense)",
  witness: "var(--witness)",
};
const KIND_LABEL: Record<WitnessKind, string> = {
  defendant: "피고인",
  witness: "증인",
  reference: "참고인",
};

interface ActionView {
  id: string;
  role: Role;
  label: string;
  hint: string;
  blockedReason: string | null;
  willDeliver: { seq: number; actorLabel: string }[];
}
type WitnessView = Witness & { label: string; called: boolean; unheard: number };

interface Payload {
  auth: { source: string; how: string };
  case: CaseRecord;
  actions: ActionView[];
  witnesses: WitnessView[];
  examinerPending: Record<Role, number>;
}

interface LiveBlock {
  actorLabel: string;
  actorKind: ActorKind;
  label: string;
  fed: string[];
  tools: string[];
  text: string;
}

function Dot({ kind }: { kind: ActorKind }) {
  return (
    <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: COLOR[kind] }} />
  );
}

export default function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Payload | null>(null);
  const [live, setLive] = useState<LiveBlock[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFacts, setShowFacts] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/cases/${id}`);
    if (res.ok) setData(await res.json());
  }, [id]);

  useEffect(() => {
    let ignore = false;
    (async () => {
      const res = await fetch(`/api/cases/${id}`);
      if (!ignore && res.ok) setData(await res.json());
    })();
    return () => {
      ignore = true;
    };
  }, [id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [live, data?.case.statements.length]);

  /** SSE 스트림 하나를 소비한다. begin 이벤트마다 새 카드가 열린다. */
  const consume = useCallback(
    async (url: string, body: unknown) => {
      if (running) return;
      setError(null);
      setRunning(true);
      setLive([]);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.body) throw new Error("스트림을 열지 못했습니다.");
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const chunks = buf.split("\n\n");
          buf = chunks.pop() ?? "";
          for (const chunk of chunks) {
            const line = chunk.split("\n").find((l) => l.startsWith("data: "));
            if (!line) continue;
            const ev = JSON.parse(line.slice(6));
            if (ev.type === "begin") {
              setLive((p) => [
                ...p,
                {
                  actorLabel: ev.actorLabel,
                  actorKind: ev.actorKind,
                  label: ev.label,
                  fed: ev.fedWith,
                  tools: [],
                  text: "",
                },
              ]);
            } else if (ev.type === "delta") {
              setLive((p) =>
                p.map((b, i) => (i === p.length - 1 ? { ...b, text: b.text + ev.text } : b)),
              );
            } else if (ev.type === "tool") {
              setLive((p) =>
                p.map((b, i) => (i === p.length - 1 ? { ...b, tools: [...b.tools, ev.name] } : b)),
              );
            } else if (ev.type === "error") {
              setError(ev.message);
            }
          }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setRunning(false);
        setLive([]);
        refresh();
      }
    },
    [running, refresh],
  );

  if (!data) return <main className="p-10 text-sm text-[var(--muted)]">불러오는 중…</main>;
  const k = data.case;

  return (
    <main className="mx-auto grid max-w-[1500px] grid-cols-1 gap-6 px-6 py-8 lg:grid-cols-[320px_1fr]">
      {/* ── 좌측 ─────────────────────────────────────────────── */}
      <aside className="space-y-4 lg:sticky lg:top-8 lg:max-h-[calc(100vh-4rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
        <div>
          <Link href="/" className="text-xs text-[var(--muted)] hover:text-[var(--ink)]">
            ← 사건 목록
          </Link>
          <h1 className="mt-2 text-lg font-bold leading-snug">{k.title}</h1>
          <div className="mt-1 text-[11px] text-[var(--muted)]">{PROVIDER_LABEL[k.provider]}</div>
          <div className="mt-3 flex gap-2">
            <a
              href={`/api/cases/${id}/export?format=md`}
              className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1.5 text-[11px] hover:border-[var(--defense)]"
            >
              ⤓ 공판조서 (.md)
            </a>
            <a
              href={`/api/cases/${id}/export?format=json`}
              className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1.5 text-[11px] text-[var(--muted)] hover:border-[var(--defense)]"
            >
              ⤓ JSON
            </a>
          </div>
        </div>

        <Panel title="사건기록">
          <button
            onClick={() => setShowFacts((v) => !v)}
            className="text-[11px] text-[var(--muted)] underline underline-offset-2"
          >
            {showFacts ? "접기" : "펼치기"}
          </button>
          {showFacts && (
            <pre className="mt-2 whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed text-[var(--muted)]">
              {k.facts}
            </pre>
          )}
        </Panel>

        <Panel title="맥락 격리 상태">
          <ul className="space-y-3">
            {(["judge", "prosecutor", "defense"] as Role[]).map((role) => {
              const unheard = k.statements.slice(k.delivered[role] ?? 0).filter((s) => s.actor !== role);
              const hasSpoken = k.statements.some((s) => s.actor === role);
              return (
                <li key={role} className="text-[11.5px] leading-relaxed">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Dot kind={role} />
                    {ROLE_LABEL[role]}
                  </div>
                  <div className="mt-0.5 text-[var(--muted)]">
                    {!hasSpoken
                      ? "아직 개정 전 — 사건기록조차 보지 않음"
                      : k.provider === "codex"
                        ? `격리된 GPT 턴 · 아직 못 들은 발언 ${unheard.length}건`
                        : `세션 ${k.sessions[role]?.slice(0, 8)} · 아직 못 들은 발언 ${unheard.length}건`}
                  </div>
                </li>
              );
            })}
            {data.witnesses.map((w) => (
              <li key={w.id} className="text-[11.5px] leading-relaxed">
                <div className="flex items-center gap-1.5 font-semibold">
                  <Dot kind="witness" />
                  {w.label}
                </div>
                <div className="mt-0.5 text-[var(--muted)]">
                  {w.called ? "증언대에 선 적 있음" : "아직 신문 전"} ·{" "}
                  {w.inCourt ? `법정 상주, 못 들은 발언 ${w.unheard}건` : "격리 — 사건기록 못 봄"}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-4 border-t border-[var(--line)] pt-3 text-[11px] leading-relaxed text-[var(--muted)]">
            발언이 상대에게 전달되는 것은 트리거를 눌렀을 때뿐입니다. 증인과 참고인은 사건기록을
            보지 못하며, 자기가 겪은 것만 알고 답합니다.
          </p>
        </Panel>

        <WitnessPanel caseId={id} witnesses={data.witnesses} onChange={refresh} />
      </aside>

      {/* ── 우측 ─────────────────────────────────────────────── */}
      <section className="min-w-0">
        <div className="space-y-4">
          {k.statements.length === 0 && live.length === 0 && (
            <div className="rounded-xl border border-dashed border-[var(--line)] p-10 text-center text-sm text-[var(--muted)]">
              아직 발언이 없습니다. 아래에서 모두진술을 시작하거나, 출석자를 추가해 신문하세요.
            </div>
          )}

          {k.statements.map((s) => (
            <Card key={s.id} s={s} />
          ))}

          {live.map((b, i) => (
            <article
              key={i}
              className="rounded-xl border bg-[var(--panel)] p-5"
              style={{ borderColor: COLOR[b.actorKind] }}
            >
              <header className="flex flex-wrap items-center gap-2 text-xs">
                <Dot kind={b.actorKind} />
                <span className="font-bold" style={{ color: COLOR[b.actorKind] }}>
                  {b.actorLabel}
                </span>
                <span className="text-[var(--muted)]">{b.label}</span>
                {i === live.length - 1 && <span className="text-[var(--muted)]">· 발언 중…</span>}
              </header>
              <Fed fed={b.fed} />
              {b.tools.length > 0 && (
                <div className="mt-1.5 text-[10.5px] text-[var(--muted)]">
                  검색 중: {b.tools.map((t) => t.replace(/^mcp__.+?__/, "")).join(", ")}
                </div>
              )}
              <div className="speech mt-3">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{b.text}</ReactMarkdown>
                {!b.text && <span className="caret" />}
              </div>
            </article>
          ))}

          {error && (
            <div className="rounded-lg border border-[var(--prosecutor)]/50 bg-[var(--prosecutor)]/10 px-4 py-3 text-sm">
              {error}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="sticky bottom-0 mt-8 space-y-4 border-t border-[var(--line)] bg-[var(--bg)]/95 pt-4 pb-6 backdrop-blur">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(["prosecutor", "defense", "judge"] as Role[]).map((role) => (
              <div key={role} className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                  <Dot kind={role} />
                  {ROLE_LABEL[role]}
                </div>
                {data.actions
                  .filter((a) => a.role === role)
                  .map((a) => (
                    <button
                      key={a.id}
                      onClick={() => consume(`/api/cases/${id}/speak`, { action: a.id })}
                      disabled={!!a.blockedReason || running}
                      title={a.blockedReason ?? a.hint}
                      className="w-full rounded-lg border px-3 py-2.5 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-30"
                      style={{
                        borderColor: a.blockedReason ? "var(--line)" : COLOR[role],
                        background: a.blockedReason ? "transparent" : "var(--panel)",
                      }}
                    >
                      <div className="font-semibold">{a.label}</div>
                      <div className="mt-0.5 text-[10.5px] leading-snug text-[var(--muted)]">
                        {a.blockedReason ??
                          (a.willDeliver.length
                            ? `전달: ${a.willDeliver.map((d) => `${d.actorLabel} #${d.seq}`).join(", ")}`
                            : "사건기록만")}
                      </div>
                    </button>
                  ))}
              </div>
            ))}
          </div>

          <ExaminePanel
            witnesses={data.witnesses}
            examinerPending={data.examinerPending}
            running={running}
            onExamine={(examiner, witnessId, directive) =>
              consume(`/api/cases/${id}/examine`, { examiner, witnessId, directive })
            }
          />
        </div>
      </section>
    </main>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
      <div className="mb-2.5 text-xs font-semibold text-[var(--muted)]">{title}</div>
      {children}
    </div>
  );
}

function Fed({ fed }: { fed: string[] }) {
  if (!fed.length) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <span className="text-[10.5px] text-[var(--muted)]">전달된 정보:</span>
      {fed.map((f) => (
        <span
          key={f}
          className="rounded border border-[var(--line)] bg-[var(--panel2)] px-1.5 py-0.5 text-[10.5px] text-[var(--muted)]"
        >
          {f}
        </span>
      ))}
    </div>
  );
}

function Card({ s }: { s: Statement }) {
  const kind = s.actorKind as ActorKind;
  return (
    <article
      className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5"
      style={{ borderLeft: `3px solid ${COLOR[kind]}` }}
    >
      <header className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-[var(--muted)]">#{s.seq}</span>
        <span className="font-bold" style={{ color: COLOR[kind] }}>
          {s.actorLabel}
        </span>
        <span className="text-[var(--muted)]">{s.label}</span>
        <span className="ml-auto text-[10.5px] text-[var(--muted)]">
          {new Date(s.createdAt).toLocaleTimeString("ko-KR")}
        </span>
      </header>
      <Fed fed={s.fedWith} />
      {s.toolCalls.length > 0 && (
        <div className="mt-1.5 text-[10.5px] text-[var(--muted)]">
          법령 검색: {s.toolCalls.map((t) => t.replace(/^mcp__.+?__/, "")).join(", ")}
        </div>
      )}
      <div className="speech mt-3">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{s.text}</ReactMarkdown>
      </div>
    </article>
  );
}

/** 출석자 등록 — 이 사람이 아는 것이 곧 이 사람의 세계 전부가 된다. */
function WitnessPanel({
  caseId,
  witnesses,
  onChange,
}: {
  caseId: string;
  witnesses: WitnessView[];
  onChange: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<WitnessKind>("witness");
  const [name, setName] = useState("");
  const [profile, setProfile] = useState("");
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    const res = await fetch(`/api/cases/${caseId}/witnesses`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, name, profile }),
    });
    setBusy(false);
    if (!res.ok) return alert((await res.json()).error);
    setName("");
    setProfile("");
    setOpen(false);
    onChange();
  }

  async function remove(id: string) {
    if (!confirm("이 출석자를 삭제할까요? 이미 한 증언은 조서에 남습니다.")) return;
    await fetch(`/api/cases/${caseId}/witnesses?witnessId=${id}`, { method: "DELETE" });
    onChange();
  }

  return (
    <Panel title="출석자">
      {witnesses.length === 0 && !open && (
        <p className="text-[11px] leading-relaxed text-[var(--muted)]">
          아직 없습니다. 피고인·증인·참고인을 등록하면 신문할 수 있습니다.
        </p>
      )}
      <ul className="space-y-1.5">
        {witnesses.map((w) => (
          <li
            key={w.id}
            className="flex items-start justify-between gap-2 rounded-md border border-[var(--line)] bg-[var(--panel2)] px-2.5 py-2"
          >
            <div className="min-w-0">
              <div className="text-[11.5px] font-semibold">{w.label}</div>
              <div className="truncate text-[10.5px] text-[var(--muted)]">{w.profile}</div>
            </div>
            <button
              onClick={() => remove(w.id)}
              className="shrink-0 text-[10.5px] text-[var(--muted)] hover:text-[var(--prosecutor)]"
            >
              삭제
            </button>
          </li>
        ))}
      </ul>

      {open ? (
        <div className="mt-3 space-y-2">
          <div className="flex gap-1">
            {(Object.keys(KIND_LABEL) as WitnessKind[]).map((kd) => (
              <button
                key={kd}
                onClick={() => setKind(kd)}
                className="flex-1 rounded border px-2 py-1 text-[11px]"
                style={{
                  borderColor: kind === kd ? "var(--witness)" : "var(--line)",
                  background: kind === kd ? "var(--panel2)" : "transparent",
                }}
              >
                {KIND_LABEL[kd]}
              </button>
            ))}
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="이름 (예: 박OO)"
            className="w-full rounded-md border border-[var(--line)] bg-[var(--panel2)] px-2.5 py-1.5 text-[12px] outline-none focus:border-[var(--witness)]"
          />
          <textarea
            value={profile}
            onChange={(e) => setProfile(e.target.value)}
            rows={6}
            placeholder="이 사람이 아는 것 — 인적사항, 직접 보고 겪은 일, 진술서 내용. 여기 없는 것은 이 사람이 모릅니다."
            className="w-full resize-y rounded-md border border-[var(--line)] bg-[var(--panel2)] px-2.5 py-1.5 text-[11.5px] leading-relaxed outline-none focus:border-[var(--witness)]"
          />
          <p className="text-[10.5px] leading-relaxed text-[var(--muted)]">
            {kind === "defendant"
              ? "피고인은 법정에 계속 앉아 있으므로 오간 발언을 모두 듣습니다."
              : "증인·참고인은 격리되어 사건기록도, 다른 사람의 발언도 보지 못합니다."}
          </p>
          <div className="flex gap-2">
            <button
              onClick={add}
              disabled={busy || !name.trim() || !profile.trim()}
              className="rounded-md bg-[var(--witness)] px-3 py-1.5 text-[11.5px] font-semibold text-white disabled:opacity-35"
            >
              {busy ? "등록 중…" : "등록"}
            </button>
            <button
              onClick={() => setOpen(false)}
              className="text-[11.5px] text-[var(--muted)]"
            >
              취소
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="mt-3 w-full rounded-md border border-dashed border-[var(--line)] py-1.5 text-[11.5px] text-[var(--muted)] hover:border-[var(--witness)] hover:text-[var(--ink)]"
        >
          + 출석자 추가
        </button>
      )}
    </Panel>
  );
}

/** 신문 트리거 — 한 번 누르면 질문 하나와 답변 하나가 생성된다. */
function ExaminePanel({
  witnesses,
  examinerPending,
  running,
  onExamine,
}: {
  witnesses: WitnessView[];
  examinerPending: Record<Role, number>;
  running: boolean;
  onExamine: (examiner: Role, witnessId: string, directive: string) => void;
}) {
  const [examiner, setExaminer] = useState<Role>("prosecutor");
  const [target, setTarget] = useState("");
  const [directive, setDirective] = useState("");

  if (witnesses.length === 0) return null;
  const chosen = target || witnesses[0].id;

  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3">
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
        <Dot kind="witness" />
        신문 — 신문자가 질문을 만들고, 대상자가 자기가 아는 것만으로 답합니다
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={examiner}
          onChange={(e) => setExaminer(e.target.value as Role)}
          className="rounded-md border border-[var(--line)] bg-[var(--panel2)] px-2 py-1.5 text-xs outline-none"
        >
          {(["prosecutor", "defense", "judge"] as Role[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}가 신문
            </option>
          ))}
        </select>
        <select
          value={chosen}
          onChange={(e) => setTarget(e.target.value)}
          className="rounded-md border border-[var(--line)] bg-[var(--panel2)] px-2 py-1.5 text-xs outline-none"
        >
          {witnesses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label}
            </option>
          ))}
        </select>
        <input
          value={directive}
          onChange={(e) => setDirective(e.target.value)}
          placeholder="신문 지침 (선택) — 비워두면 신문자가 알아서 묻습니다"
          className="min-w-[220px] flex-1 rounded-md border border-[var(--line)] bg-[var(--panel2)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--witness)]"
        />
        <button
          onClick={() => onExamine(examiner, chosen, directive)}
          disabled={running}
          className="rounded-md bg-[var(--witness)] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-35"
        >
          신문 개시
        </button>
      </div>
      <div className="mt-1.5 text-[10.5px] text-[var(--muted)]">
        {ROLE_LABEL[examiner]}에게 아직 전달되지 않은 발언 {examinerPending[examiner]}건이 함께
        전달됩니다.
      </div>
    </div>
  );
}
