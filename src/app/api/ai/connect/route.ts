import { NextResponse } from "next/server";
import { connectCodex, publicCodexError } from "@/lib/codex-local-ai";
import { hasOnlyKeys, jsonInputFailure, readJsonObject, validateLocalRequest } from "@/lib/local-request";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const localFailure = validateLocalRequest(req);
  if (localFailure) return NextResponse.json(localFailure, { status: localFailure.status });
  try {
    const body = await readJsonObject(req, 1024);
    if (!hasOnlyKeys(body, [])) {
      return NextResponse.json(
        { code: "INVALID_REQUEST", message: "알 수 없는 입력 필드가 있습니다." },
        { status: 400 },
      );
    }
    return NextResponse.json(await connectCodex(), {
      headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    const failure =
      error instanceof SyntaxError || (error instanceof Error && error.message.startsWith("JSON_"))
        ? jsonInputFailure(error)
        : publicCodexError(error);
    return NextResponse.json(failure, { status: failure.status });
  }
}
