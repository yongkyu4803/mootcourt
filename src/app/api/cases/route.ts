import { NextResponse } from "next/server";
import { authStatus } from "@/lib/court";
import { hasOnlyKeys, jsonInputFailure, readJsonObject, validateLocalRequest } from "@/lib/local-request";
import { listCases, saveCase } from "@/lib/store";
import { newCase, type AiProvider } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  const cases = await listCases();
  return NextResponse.json({
    auth: authStatus(),
    cases: cases.map((k) => ({
      id: k.id,
      title: k.title,
      createdAt: k.createdAt,
      statementCount: k.statements.length,
      provider: k.provider,
    })),
  });
}

export async function POST(req: Request) {
  const localFailure = validateLocalRequest(req);
  if (localFailure) return NextResponse.json(localFailure, { status: localFailure.status });
  let body: Record<string, unknown>;
  try {
    body = await readJsonObject(req);
  } catch (error) {
    const failure = jsonInputFailure(error);
    return NextResponse.json(failure, { status: failure.status });
  }
  if (!hasOnlyKeys(body, ["title", "facts", "provider"])) {
    return NextResponse.json({ error: "알 수 없는 입력 필드가 있습니다." }, { status: 400 });
  }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const facts = typeof body.facts === "string" ? body.facts.trim() : "";
  const provider: AiProvider = body.provider === "codex" ? "codex" : "claude";
  if (!title || !facts) {
    return NextResponse.json({ error: "사건명과 사건기록을 모두 입력하세요." }, { status: 400 });
  }
  if (title.length > 200 || facts.length > 100_000) {
    return NextResponse.json({ error: "사건명 또는 사건기록이 너무 깁니다." }, { status: 413 });
  }
  const k = newCase(title, facts, provider);
  await saveCase(k);
  return NextResponse.json({ id: k.id });
}
