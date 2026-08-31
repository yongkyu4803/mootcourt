import { examine } from "@/lib/court";
import { sseFrom } from "@/lib/sse";
import type { Role } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 900;

/** 트리거 한 번 = 신문 한 라운드(질문 + 답변). 자동으로 다음 라운드가 이어지지 않는다. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { examiner, witnessId, directive } = (await req.json()) as {
    examiner: Role;
    witnessId: string;
    directive?: string;
  };
  return sseFrom(examine(id, examiner, witnessId, directive));
}
