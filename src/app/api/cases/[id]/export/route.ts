import { loadCase } from "@/lib/store";
import { PROVIDER_LABEL, WITNESS_KIND_LABEL, type CaseRecord } from "@/lib/types";

/** 발언 본문의 제목을 3단계 낮춰 조서의 목차 구조와 겹치지 않게 한다. */
function demote(body: string): string {
  return body.replace(/^(#{1,3}) /gm, (_m, h: string) => `${"#".repeat(h.length + 3)} `);
}

/** 로컬 시각 기준 YYYY-MM-DD */
function localDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const runtime = "nodejs";

/** 공판조서를 마크다운으로 조립한다. 격리 감사 기록(전달된 정보)도 함께 남긴다. */
function toMarkdown(k: CaseRecord): string {
  const out: string[] = [];
  out.push(`# 공판조서 — ${k.title}`);
  out.push(
    `- 사건번호(내부): \`${k.id}\`\n- 개정: ${new Date(k.createdAt).toLocaleString("ko-KR")}` +
      `\n- 발언 수: ${k.statements.length}건\n- AI 공급자: ${PROVIDER_LABEL[k.provider]}\n- 작성: 모의법정`,
  );
  out.push(`\n> 교육·연습용 모의재판 기록입니다. 실제 재판기록이나 법률자문이 아닙니다.`);

  out.push(`\n---\n\n## 사건기록\n\n${k.facts}`);

  if (k.witnesses.length > 0) {
    out.push(`\n---\n\n## 출석자`);
    for (const w of k.witnesses) {
      out.push(
        `\n### ${WITNESS_KIND_LABEL[w.kind]} ${w.name}\n` +
          `${w.inCourt ? "법정 상주 — 오간 발언을 모두 들음" : "격리 — 자기 신문 차례에만 입정"}\n\n` +
          `<details><summary>본인이 아는 것 (신문 전 비공개)</summary>\n\n${w.profile}\n\n</details>`,
      );
    }
  }

  out.push(`\n---\n\n## 공판 진행`);
  for (const s of k.statements) {
    out.push(
      `\n### #${s.seq} ${s.actorLabel} — ${s.label}\n` +
        `*${new Date(s.createdAt).toLocaleString("ko-KR")}*  \n` +
        `**전달된 정보:** ${s.fedWith.length ? s.fedWith.join(" · ") : "없음(세션 기억만)"}` +
        (s.toolCalls.length
          ? `  \n**법령 검색:** ${s.toolCalls.map((t) => t.replace(/^mcp__.+?__/, "")).join(", ")}`
          : "") +
        `\n\n${demote(s.text)}`,
    );
  }
  return out.join("\n");
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const k = await loadCase(id);
  if (!k) return new Response("사건을 찾을 수 없습니다.", { status: 404 });

  const format = new URL(req.url).searchParams.get("format") ?? "md";
  const safe = k.title.replace(/[^\p{L}\p{N}\s_-]/gu, "").trim() || "공판조서";
  const stamp = localDate(k.createdAt);

  const [body, mime, ext] =
    format === "json"
      ? [JSON.stringify(k, null, 2), "application/json", "json"]
      : [toMarkdown(k), "text/markdown", "md"];

  return new Response(body, {
    headers: {
      "Content-Type": `${mime}; charset=utf-8`,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
        `${safe}_${stamp}.${ext}`,
      )}`,
    },
  });
}
