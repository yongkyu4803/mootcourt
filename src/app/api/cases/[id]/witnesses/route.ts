import { NextResponse } from "next/server";
import { loadCase, saveCase } from "@/lib/store";
import { newWitness, type WitnessKind } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const k = await loadCase(id);
  if (!k) return NextResponse.json({ error: "사건을 찾을 수 없습니다." }, { status: 404 });

  const { kind, name, profile, inCourt } = (await req.json()) as {
    kind: WitnessKind;
    name?: string;
    profile?: string;
    inCourt?: boolean;
  };
  if (!name?.trim() || !profile?.trim()) {
    return NextResponse.json({ error: "이름과 '아는 것'을 모두 입력하세요." }, { status: 400 });
  }
  const w = newWitness(kind, name.trim(), profile.trim(), inCourt);
  k.witnesses.push(w);
  // 법정에 상주하는 피고인은 처음부터 앉아 있었으므로 그동안의 발언을 모두 들었다(0).
  // 증인·참고인은 격리되어 있었으므로 이전 발언을 듣지 못한 것으로 둔다.
  k.delivered[`w:${w.id}`] = w.inCourt ? 0 : k.statements.length;
  await saveCase(k);
  return NextResponse.json({ witness: w });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const k = await loadCase(id);
  if (!k) return NextResponse.json({ error: "사건을 찾을 수 없습니다." }, { status: 404 });
  const witnessId = new URL(req.url).searchParams.get("witnessId");
  k.witnesses = k.witnesses.filter((w) => w.id !== witnessId);
  await saveCase(k);
  return NextResponse.json({ ok: true });
}
