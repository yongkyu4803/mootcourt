import { NextResponse } from "next/server";
import { hasOnlyKeys, jsonInputFailure, readJsonObject, validateLocalRequest } from "@/lib/local-request";
import { loadCase, saveCase } from "@/lib/store";
import { newWitness, type WitnessKind } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const localFailure = validateLocalRequest(req);
  if (localFailure) return NextResponse.json(localFailure, { status: localFailure.status });
  const { id } = await ctx.params;
  const k = await loadCase(id);
  if (!k) return NextResponse.json({ error: "사건을 찾을 수 없습니다." }, { status: 404 });

  let body: Record<string, unknown>;
  try {
    body = await readJsonObject(req);
  } catch (error) {
    const failure = jsonInputFailure(error);
    return NextResponse.json(failure, { status: failure.status });
  }
  if (!hasOnlyKeys(body, ["kind", "name", "profile", "inCourt"])) {
    return NextResponse.json({ error: "알 수 없는 입력 필드가 있습니다." }, { status: 400 });
  }
  const kind = body.kind;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const profile = typeof body.profile === "string" ? body.profile.trim() : "";
  const inCourt = typeof body.inCourt === "boolean" ? body.inCourt : undefined;
  if (!name || !profile) {
    return NextResponse.json({ error: "이름과 '아는 것'을 모두 입력하세요." }, { status: 400 });
  }
  if (!["defendant", "witness", "reference"].includes(String(kind))) {
    return NextResponse.json({ error: "출석자 구분이 올바르지 않습니다." }, { status: 400 });
  }
  if (name.length > 100 || profile.length > 100_000) {
    return NextResponse.json({ error: "이름 또는 진술서가 너무 깁니다." }, { status: 413 });
  }
  const w = newWitness(kind as WitnessKind, name, profile, inCourt);
  k.witnesses.push(w);
  // 법정에 상주하는 피고인은 처음부터 앉아 있었으므로 그동안의 발언을 모두 들었다(0).
  // 증인·참고인은 격리되어 있었으므로 이전 발언을 듣지 못한 것으로 둔다.
  k.delivered[`w:${w.id}`] = w.inCourt ? 0 : k.statements.length;
  await saveCase(k);
  return NextResponse.json({ witness: w });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const localFailure = validateLocalRequest(req);
  if (localFailure) return NextResponse.json(localFailure, { status: localFailure.status });
  const { id } = await ctx.params;
  const k = await loadCase(id);
  if (!k) return NextResponse.json({ error: "사건을 찾을 수 없습니다." }, { status: 404 });
  const witnessId = new URL(req.url).searchParams.get("witnessId");
  k.witnesses = k.witnesses.filter((w) => w.id !== witnessId);
  await saveCase(k);
  return NextResponse.json({ ok: true });
}
