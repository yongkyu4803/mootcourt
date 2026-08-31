import { speak } from "@/lib/court";
import { hasOnlyKeys, jsonInputFailure, readJsonObject, validateLocalRequest } from "@/lib/local-request";
import { sseFrom } from "@/lib/sse";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 900;

/** 사용자 트리거 하나 = 발언 하나. 자동으로 다음 차례가 이어지지 않는다. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const localFailure = validateLocalRequest(req);
  if (localFailure) return NextResponse.json(localFailure, { status: localFailure.status });
  const { id } = await ctx.params;
  let body: Record<string, unknown>;
  try {
    body = await readJsonObject(req, 4096);
  } catch (error) {
    const failure = jsonInputFailure(error);
    return NextResponse.json(failure, { status: failure.status });
  }
  if (!hasOnlyKeys(body, ["action"]) || typeof body.action !== "string" || body.action.length > 100) {
    return NextResponse.json({ code: "INVALID_REQUEST", message: "올바른 재판 절차를 선택하세요." }, { status: 400 });
  }
  const action = body.action;
  return sseFrom(speak(id, action));
}
