import { NextResponse } from "next/server";
import { codexStatus } from "@/lib/codex-local-ai";
import { validateLocalRequest } from "@/lib/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const failure = validateLocalRequest(req);
  if (failure) return NextResponse.json(failure, { status: failure.status });
  const status = await codexStatus();
  return NextResponse.json(status, {
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
