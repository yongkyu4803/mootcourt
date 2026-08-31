import { examine } from "@/lib/court";
import { hasOnlyKeys, jsonInputFailure, readJsonObject, validateLocalRequest } from "@/lib/local-request";
import { sseFrom } from "@/lib/sse";
import type { Role } from "@/lib/types";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 900;

/** 트리거 한 번 = 신문 한 라운드(질문 + 답변). 자동으로 다음 라운드가 이어지지 않는다. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const localFailure = validateLocalRequest(req);
  if (localFailure) return NextResponse.json(localFailure, { status: localFailure.status });
  const { id } = await ctx.params;
  let body: Record<string, unknown>;
  try {
    body = await readJsonObject(req, 16 * 1024);
  } catch (error) {
    const failure = jsonInputFailure(error);
    return NextResponse.json(failure, { status: failure.status });
  }
  if (!hasOnlyKeys(body, ["examiner", "witnessId", "directive"])) {
    return NextResponse.json({ code: "INVALID_REQUEST", message: "알 수 없는 입력 필드가 있습니다." }, { status: 400 });
  }
  const examiner = body.examiner;
  const witnessId = body.witnessId;
  const directive = body.directive;
  if (
    !["judge", "prosecutor", "defense"].includes(String(examiner)) ||
    typeof witnessId !== "string" ||
    witnessId.length > 100 ||
    (directive !== undefined && (typeof directive !== "string" || directive.length > 5000))
  ) {
    return NextResponse.json({ code: "INVALID_REQUEST", message: "신문 입력값이 올바르지 않습니다." }, { status: 400 });
  }
  return sseFrom(examine(id, examiner as Role, witnessId, directive as string | undefined));
}
