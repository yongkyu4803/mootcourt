import { speak } from "@/lib/court";
import { sseFrom } from "@/lib/sse";

export const runtime = "nodejs";
export const maxDuration = 900;

/** 사용자 트리거 하나 = 발언 하나. 자동으로 다음 차례가 이어지지 않는다. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { action } = (await req.json()) as { action: string };
  return sseFrom(speak(id, action));
}
