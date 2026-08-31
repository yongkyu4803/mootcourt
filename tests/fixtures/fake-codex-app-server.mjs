import readline from "node:readline";

const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let lastThreadConfig = null;
let lastThreadModel = null;
let lastTurnOptions = null;

function send(message, fragmented = false) {
  const line = `${JSON.stringify(message)}\n`;
  if (!fragmented) return process.stdout.write(line);
  const split = Math.floor(line.length / 2);
  process.stdout.write(line.slice(0, split));
  setTimeout(() => process.stdout.write(line.slice(split)), 5);
}

input.on("line", (line) => {
  const message = JSON.parse(line);
  const { id, method, params } = message;
  if (method === "initialize") {
    send({ id, result: { userAgent: "fake" } }, true);
  } else if (method === "account/read") {
    send({ id, result: { account: { type: "chatgpt", planType: "plus" } } });
  } else if (method === "account/rateLimits/read") {
    send({
      id,
      result: {
        rateLimits: { primary: { usedPercent: 1, resetsAt: null }, rateLimitReachedType: null },
      },
    });
  } else if (method === "config/read") {
    send({
      id,
      result: {
        config: {
          mcp_servers: {
            "unrelated-global": { url: "https://example.invalid/mcp" },
          },
        },
      },
    });
  } else if (method === "thread/start") {
    lastThreadConfig = params.config;
    lastThreadModel = params.model ?? null;
    send({ id, result: { thread: { id: "fake-thread" } } });
  } else if (method === "turn/start") {
    lastTurnOptions = { model: params.model ?? null, effort: params.effort ?? null };
    const prompt = params.input[0].text;
    if (prompt.includes("[fail-start]")) {
      send({
        method: "turn/completed",
        params: {
          threadId: params.threadId,
          turn: { status: "failed", error: { message: "rejected test turn" } },
        },
      });
      setTimeout(() => send({ id, error: { message: "turn start rejected" } }), 5);
      return;
    }
    send({ id, result: { turn: { id: "fake-turn" } } });
    setTimeout(() => {
      if (prompt.includes("[mcp]")) {
        const item = {
          type: "mcpToolCall",
          id: "fake-tool-call",
          server: "gqai-law",
          tool: "get_law_text",
          status: "completed",
          arguments: { lawId: "001692", jo: "제329조" },
          result: { content: [], structuredContent: null, _meta: null },
          error: null,
        };
        send({ method: "item/started", params: { threadId: params.threadId, item } });
        send({ method: "item/completed", params: { threadId: params.threadId, item } });
      }
      send({
        method: "item/agentMessage/delta",
        params: { threadId: params.threadId, delta: "가짜 " },
      });
      send({
        method: "item/agentMessage/delta",
        params: { threadId: params.threadId, delta: "응답" },
      });
      send({
        method: "turn/completed",
        params: { threadId: params.threadId, turn: { status: "completed", error: null } },
      });
    }, 20);
  } else if (method === "thread/unsubscribe") {
    send({ id, result: {} });
  } else if (method === "test/exit") {
    process.exit(7);
  } else if (method === "test/lastThreadConfig") {
    send({ id, result: lastThreadConfig });
  } else if (method === "test/lastThreadModel") {
    send({ id, result: lastThreadModel });
  } else if (method === "test/lastTurnOptions") {
    send({ id, result: lastTurnOptions });
  } else if (method !== "test/never") {
    send({ id, result: {} });
  }
});
