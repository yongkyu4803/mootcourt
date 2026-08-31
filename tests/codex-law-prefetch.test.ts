import assert from "node:assert/strict";
import test from "node:test";
import {
  buildVerifiedLawContext,
  extractLawMentions,
} from "../src/lib/codex-law-prefetch";
import type { CodexMcpToolCaller } from "../src/lib/codex-app-server-client";

test("extracts cited laws and nearby articles from a criminal case record", () => {
  const mentions = extractLawMentions(
    "특수강도치상(형법 제334조, 제337조), 「폭력행위 등 처벌에 관한 법률」 제3조 제1항",
  );
  assert.deepEqual(mentions, [
    { name: "폭력행위 등 처벌에 관한 법률", articles: ["제3조"] },
    { name: "형법", articles: ["제334조", "제337조"] },
  ]);
});

test("builds verified context by calling search before article text", async () => {
  const calls: Array<{ server: string; tool: string; args: Record<string, unknown> }> = [];
  const callTool: CodexMcpToolCaller = async (server, tool, args) => {
    calls.push({ server, tool, args });
    if (tool === "search_law") {
      return {
        text: `1. ${String(args.query)} [현행]\n- 법령ID: 001692\n- MST: 284025`,
        structuredContent: null,
      };
    }
    return { text: `${String(args.jo)} 검증 원문`, structuredContent: null };
  };
  const context = await buildVerifiedLawContext("형법 제334조", callTool);
  assert.deepEqual(calls, [
    { server: "gqai-law", tool: "search_law", args: { query: "형법" } },
    {
      server: "gqai-law",
      tool: "get_law_text",
      args: { lawId: "001692", jo: "제334조" },
    },
  ]);
  assert.match(context, /제334조 검증 원문/);
});
