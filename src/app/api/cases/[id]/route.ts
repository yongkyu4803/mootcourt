import { NextResponse } from "next/server";
import { ACTIONS, pending } from "@/lib/actions";
import { authStatus } from "@/lib/court";
import { validateLocalRequest } from "@/lib/local-request";
import { deleteCase, loadCase } from "@/lib/store";
import { witnessActor, witnessLabel, type Role } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const k = await loadCase(id);
  if (!k) return NextResponse.json({ error: "사건을 찾을 수 없습니다." }, { status: 404 });

  return NextResponse.json({
    auth:
      k.provider === "claude"
        ? authStatus()
        : { source: "codex", how: "GPT 구독 (Codex App Server)" },
    case: k,
    actions: ACTIONS.map((a) => ({
      id: a.id,
      role: a.role,
      label: a.label,
      hint: a.hint,
      blockedReason: a.blockedReason(k),
      // 이 버튼을 누르면 어떤 발언이 넘어가는지 미리 보여준다.
      willDeliver: a.deliversPending
        ? pending(k, a.role).map((s) => ({ seq: s.seq, actorLabel: s.actorLabel }))
        : [],
    })),
    witnesses: k.witnesses.map((w) => {
      const actor = witnessActor(w.id);
      return {
        ...w,
        label: witnessLabel(w),
        called: k.statements.some((s) => s.actor === actor),
        // 피고인처럼 법정에 상주하는 사람만 못 들은 발언이 쌓인다.
        unheard: w.inCourt ? pending(k, actor).length : 0,
      };
    }),
    // 신문자가 이 사람을 신문할 때 함께 전달될 발언 수
    examinerPending: Object.fromEntries(
      (["judge", "prosecutor", "defense"] as Role[]).map((r) => [r, pending(k, r).length]),
    ),
  });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const localFailure = validateLocalRequest(req);
  if (localFailure) return NextResponse.json(localFailure, { status: localFailure.status });
  const { id } = await ctx.params;
  await deleteCase(id);
  return NextResponse.json({ ok: true });
}
