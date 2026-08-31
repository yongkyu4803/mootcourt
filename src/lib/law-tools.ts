import "server-only";

import { isAbsolute } from "node:path";

export const DEFAULT_GQAI_LAW_MCP_URL = "https://gqai-law-mcp.vercel.app/mcp";

export const LAW_MCP_TOOLS = {
  "gqai-law": [
    "search_law",
    "get_law_text",
    "search_decisions",
    "get_decision_text",
    "read_admin_rule",
    "get_annexes",
    "legal_research",
    "legal_analysis",
  ],
  law: ["search_law", "get_law"],
} as const;

export type LawMcpServerName = keyof typeof LAW_MCP_TOOLS;

export type LawMcpSettings = {
  gqaiUrl: string | null;
  lawEntry: string | null;
};

function httpMcpUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("GQAI_LAW_MCP_URL은 올바른 HTTP(S) URL이어야 합니다.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("GQAI_LAW_MCP_URL은 사용자 정보가 없는 HTTP(S) URL이어야 합니다.");
  }
  return url.toString();
}

/**
 * 공개 읽기 전용 서버를 기본으로 사용한다. 환경변수를 빈 값으로 명시하면 끌 수 있다.
 * stdio 엔트리는 Codex/Claude가 같은 설정을 공유하도록 절대경로만 허용한다.
 */
export function lawMcpSettings(): LawMcpSettings {
  const configuredUrl = process.env.GQAI_LAW_MCP_URL;
  const url = configuredUrl === undefined ? DEFAULT_GQAI_LAW_MCP_URL : configuredUrl.trim();
  const entry = process.env.LAW_MCP_ENTRY?.trim() || null;
  if (entry && !isAbsolute(entry)) {
    throw new Error("LAW_MCP_ENTRY는 절대경로여야 합니다.");
  }
  return {
    gqaiUrl: url ? httpMcpUrl(url) : null,
    lawEntry: entry,
  };
}

export function allowedLawToolNames(serverNames: LawMcpServerName[]) {
  return serverNames.flatMap((server) =>
    LAW_MCP_TOOLS[server].map((tool) => `mcp__${server}__${tool}`),
  );
}

export function codexLawMcpServers() {
  const settings = lawMcpSettings();
  const servers: Record<string, Record<string, unknown>> = {};
  if (settings.gqaiUrl) {
    servers["gqai-law"] = {
      enabled: true,
      url: settings.gqaiUrl,
      required: true,
      enabled_tools: [...LAW_MCP_TOOLS["gqai-law"]],
      default_tools_approval_mode: "auto",
      startup_timeout_sec: 20,
      tool_timeout_sec: 120,
    };
  }
  if (settings.lawEntry) {
    servers.law = {
      enabled: true,
      command: "node",
      args: [settings.lawEntry],
      env_vars: process.env.LAW_OC ? ["LAW_OC"] : [],
      required: true,
      enabled_tools: [...LAW_MCP_TOOLS.law],
      default_tools_approval_mode: "auto",
      startup_timeout_sec: 20,
      tool_timeout_sec: 120,
    };
  }
  return servers;
}
