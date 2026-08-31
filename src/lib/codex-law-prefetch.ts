import {
  CodexLocalAiError,
  type CodexMcpToolCaller,
  type CodexMcpToolResult,
} from "./codex-app-server-client";

type LawMention = {
  name: string;
  articles: string[];
};

const COMMON_LAWS = [
  "형사소송법",
  "민사소송법",
  "근로기준법",
  "도로교통법",
  "폭력행위 등 처벌에 관한 법률",
  "형법",
  "민법",
  "상법",
];

function unique(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function articlesNear(material: string, lawName: string, allLawNames: string[]) {
  const articles: string[] = [];
  let cursor = 0;
  while (cursor < material.length && articles.length < 3) {
    const index = material.indexOf(lawName, cursor);
    if (index < 0) break;
    const start = index + lawName.length;
    let end = Math.min(material.length, start + 180);
    const lineBreak = material.indexOf("\n", start);
    if (lineBreak >= 0 && lineBreak < end) end = lineBreak;
    for (const other of allLawNames) {
      if (other === lawName) continue;
      const otherIndex = material.indexOf(other, start);
      if (otherIndex >= 0 && otherIndex < end) end = otherIndex;
    }
    const nearby = material.slice(index, end);
    for (const match of nearby.matchAll(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/g)) {
      const article = `제${match[1]}조${match[2] ? `의${match[2]}` : ""}`;
      if (!articles.includes(article)) articles.push(article);
      if (articles.length >= 3) break;
    }
    cursor = index + lawName.length;
  }
  return articles;
}

export function extractLawMentions(material: string): LawMention[] {
  const names: string[] = [];
  for (const match of material.matchAll(/「([^」]{1,80}?(?:법률|법))」/g)) names.push(match[1]);
  for (const law of COMMON_LAWS) {
    if (material.includes(law)) names.push(law);
  }
  const selected = unique(names)
    .sort((left, right) => right.length - left.length)
    .filter((name, index, all) => !all.some((other, otherIndex) => otherIndex < index && other.includes(name)))
    .slice(0, 3);
  if (selected.length === 0) selected.push("형법");
  return selected.map((name) => ({ name, articles: articlesNear(material, name, selected) }));
}

function findScalar(value: unknown, keys: Set<string>, depth = 0): string | null {
  if (!value || typeof value !== "object" || depth > 6) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findScalar(item, keys, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const record = value as Record<string, unknown>;
  for (const [key, item] of Object.entries(record)) {
    if (keys.has(key.toLowerCase()) && (typeof item === "string" || typeof item === "number")) {
      return String(item);
    }
  }
  for (const item of Object.values(record)) {
    const found = findScalar(item, keys, depth + 1);
    if (found) return found;
  }
  return null;
}

function lawIdentifier(result: CodexMcpToolResult) {
  const structuredLawId = findScalar(
    result.structuredContent,
    new Set(["lawid", "law_id", "법령id"]),
  );
  const structuredMst = findScalar(result.structuredContent, new Set(["mst", "법령일련번호"]));
  const lawId = structuredLawId ?? result.text.match(/법령ID:\s*([\w-]+)/i)?.[1] ?? null;
  const mst = structuredMst ?? result.text.match(/MST:\s*([\w-]+)/i)?.[1] ?? null;
  return { lawId, mst };
}

function resultText(result: CodexMcpToolResult) {
  if (result.text.trim()) return result.text.trim();
  return result.structuredContent == null ? "" : JSON.stringify(result.structuredContent);
}

/**
 * 법령 MCP를 모델 밖에서 결정적으로 호출한다. 반환값은 이후 프롬프트의 비신뢰 참고자료로만 사용한다.
 */
export async function buildVerifiedLawContext(
  material: string,
  callTool: CodexMcpToolCaller,
) {
  const sources: Array<{
    lawName: string;
    searchResult: string;
    articles: Array<{ article: string | null; text: string }>;
  }> = [];
  let remainingArticleCalls = 4;

  for (const mention of extractLawMentions(material)) {
    const search = await callTool("gqai-law", "search_law", { query: mention.name });
    const identifier = lawIdentifier(search);
    if (!identifier.lawId && !identifier.mst) {
      throw new CodexLocalAiError(
        "CODEX_INVALID_OUTPUT",
        `법령 검색 결과에서 ${mention.name}의 식별자를 찾지 못했습니다.`,
      );
    }

    const requestedArticles = mention.articles.length > 0 ? mention.articles : [null];
    const articles: Array<{ article: string | null; text: string }> = [];
    for (const article of requestedArticles) {
      if (remainingArticleCalls <= 0) break;
      const args: Record<string, unknown> = identifier.lawId
        ? { lawId: identifier.lawId }
        : { mst: identifier.mst };
      if (article) args.jo = article;
      const lawText = await callTool("gqai-law", "get_law_text", args);
      articles.push({ article, text: resultText(lawText).slice(0, 12_000) });
      remainingArticleCalls -= 1;
    }
    sources.push({
      lawName: mention.name,
      searchResult: resultText(search).slice(0, 3_000),
      articles,
    });
    if (remainingArticleCalls <= 0) break;
  }

  return JSON.stringify({ source: "gqai-law", verifiedAt: new Date().toISOString(), sources });
}
