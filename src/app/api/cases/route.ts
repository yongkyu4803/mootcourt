import { NextResponse } from "next/server";
import { authStatus } from "@/lib/court";
import { listCases, saveCase } from "@/lib/store";
import { newCase } from "@/lib/types";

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
    })),
  });
}

export async function POST(req: Request) {
  const { title, facts } = (await req.json()) as { title?: string; facts?: string };
  if (!title?.trim() || !facts?.trim()) {
    return NextResponse.json({ error: "사건명과 사건기록을 모두 입력하세요." }, { status: 400 });
  }
  const k = newCase(title.trim(), facts.trim());
  await saveCase(k);
  return NextResponse.json({ id: k.id });
}
