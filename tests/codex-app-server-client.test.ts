import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  CodexAppServerClient,
  CodexLocalAiError,
} from "../src/lib/codex-app-server-client";

const fakeServer = fileURLToPath(new URL("./fixtures/fake-codex-app-server.mjs", import.meta.url));

function fakeClient(timeout = 200) {
  return new CodexAppServerClient({
    binary: process.execPath,
    binaryArgs: [fakeServer],
    requestTimeoutMs: timeout,
    turnTimeoutMs: 1000,
  });
}

test("fragmented JSONL, request correlation, and text turn complete", async (t) => {
  const client = fakeClient();
  t.after(() => client.stop());
  assert.deepEqual(await client.readAccount(), { type: "chatgpt", planType: "plus" });
  const result = await client.runText("사건 자료", "고정 역할 규칙");
  assert.equal(result.text, "가짜 응답");
  assert.deepEqual(result.toolCalls, []);
  assert.deepEqual(result.successfulToolCalls, []);
});

test("concurrent first requests wait for the same initialize handshake", async (t) => {
  const client = fakeClient();
  t.after(() => client.stop());
  const [first, second] = await Promise.all([client.readAccount(), client.readAccount()]);
  assert.equal(first?.type, "chatgpt");
  assert.equal(second?.type, "chatgpt");
});

test("captures MCP calls once and disables unrelated global MCP servers", async (t) => {
  const client = fakeClient();
  t.after(() => client.stop());
  const result = await client.runText("[mcp] 사건 자료", "고정 역할 규칙", {
    model: "gpt-test",
    effort: "medium",
    mcpServers: {
      "gqai-law": {
        enabled: true,
        url: "https://law.example/mcp",
        enabled_tools: ["search_law", "get_law_text"],
      },
    },
  });
  assert.deepEqual(result.toolCalls, ["mcp__gqai-law__get_law_text"]);
  assert.deepEqual(result.successfulToolCalls, ["mcp__gqai-law__get_law_text"]);
  assert.deepEqual(await client.request("test/lastThreadConfig"), {
    apps: { _default: { enabled: false } },
    mcp_servers: {
      "unrelated-global": { enabled: false },
      "gqai-law": {
        enabled: true,
        url: "https://law.example/mcp",
        enabled_tools: ["search_law", "get_law_text"],
      },
    },
  });
  assert.deepEqual(await client.request("test/lastTurnOptions"), {
    model: null,
    effort: "medium",
  });
  assert.equal(await client.request("test/lastThreadModel"), "gpt-test");
});

test("calls MCP directly before the model turn and injects bounded source data", async (t) => {
  const client = fakeClient();
  t.after(() => client.stop());
  const result = await client.runText("사건 자료", "고정 역할 규칙", {
    mcpServers: {
      "gqai-law": {
        enabled: true,
        url: "https://law.example/mcp",
        enabled_tools: ["search_law", "get_law_text"],
      },
    },
    prepareMcpContext: async (callTool) => {
      const search = await callTool("gqai-law", "search_law", { query: "형법" });
      assert.match(search.text, /법령ID: 001692/);
      const law = await callTool("gqai-law", "get_law_text", {
        lawId: "001692",
        jo: "제334조",
      });
      return JSON.stringify({ search: search.text, law: law.text });
    },
  });
  assert.deepEqual(result.toolCalls, [
    "mcp__gqai-law__search_law",
    "mcp__gqai-law__get_law_text",
  ]);
  assert.deepEqual(result.successfulToolCalls, result.toolCalls);
  assert.deepEqual(await client.request("test/directMcpCalls"), [
    { server: "gqai-law", tool: "search_law", arguments: { query: "형법" } },
    {
      server: "gqai-law",
      tool: "get_law_text",
      arguments: { lawId: "001692", jo: "제334조" },
    },
  ]);
  const prompt = await client.request("test/lastTurnPrompt");
  assert.equal(typeof prompt, "string");
  assert.match(prompt as string, /<mcp_source_data>/);
  assert.match(prompt as string, /형법 제334조\(특수강도\) 검증 원문/);
});

test("retries once when required MCP calls are missing", async (t) => {
  const client = fakeClient();
  t.after(() => client.stop());
  const result = await client.runText("첫 초안", "규칙", {
    requiredToolCalls: ["mcp__gqai-law__get_law_text"],
    missingToolRetryPrompt: "[mcp] 원문 조회 후 다시 답변",
  });
  assert.deepEqual(result.toolCalls, ["mcp__gqai-law__get_law_text"]);
  assert.deepEqual(result.successfulToolCalls, ["mcp__gqai-law__get_law_text"]);
});

test("generation lock rejects a concurrent turn and recovers", async (t) => {
  const client = fakeClient();
  t.after(() => client.stop());
  const first = client.runText("첫 요청", "규칙");
  await assert.rejects(
    client.runText("동시 요청", "규칙"),
    (error: unknown) => error instanceof CodexLocalAiError && error.code === "CODEX_BUSY",
  );
  assert.equal((await first).text, "가짜 응답");
  assert.equal((await client.runText("다음 요청", "규칙")).text, "가짜 응답");
});

test("early failed turn/start is handled without an unhandled rejection", async (t) => {
  const client = fakeClient();
  t.after(() => client.stop());
  await assert.rejects(client.runText("[fail-start]", "규칙"));
  assert.deepEqual(await client.readAccount(), { type: "chatgpt", planType: "plus" });
});

test("request timeout does not kill the bridge", async (t) => {
  const client = fakeClient(40);
  t.after(() => client.stop());
  await client.readAccount();
  await assert.rejects(
    client.request("test/never"),
    (error: unknown) => error instanceof CodexLocalAiError && error.code === "CODEX_TIMEOUT",
  );
  assert.equal((await client.readAccount())?.type, "chatgpt");
});

test("child exit rejects active requests", async () => {
  const client = fakeClient();
  await client.readAccount();
  await assert.rejects(client.request("test/exit"));
  client.stop();
});
