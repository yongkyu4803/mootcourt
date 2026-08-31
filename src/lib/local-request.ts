import "server-only";

export type LocalRequestFailure = {
  status: number;
  code: string;
  message: string;
};

function normalizedHostname(hostname: string) {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "");
}

function isLoopback(hostname: string) {
  return ["localhost", "127.0.0.1", "::1"].includes(normalizedHostname(hostname));
}

function effectivePort(url: URL) {
  if (url.port) return url.port;
  return url.protocol === "https:" ? "443" : "80";
}

/** 브라우저가 로컬 Codex 구독을 원격 사이트에서 구동하지 못하게 한다. */
export function validateLocalRequest(req: Request): LocalRequestFailure | null {
  const host = req.headers.get("host");
  if (!host) {
    return { status: 403, code: "FORBIDDEN_ORIGIN", message: "로컬 Host 헤더가 필요합니다." };
  }

  let hostUrl: URL;
  try {
    hostUrl = new URL(`http://${host}`);
  } catch {
    return { status: 403, code: "FORBIDDEN_ORIGIN", message: "허용되지 않은 Host입니다." };
  }
  if (!isLoopback(hostUrl.hostname)) {
    return { status: 403, code: "FORBIDDEN_ORIGIN", message: "localhost에서만 사용할 수 있습니다." };
  }

  const origin = req.headers.get("origin");
  if (!origin) return null;
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return { status: 403, code: "FORBIDDEN_ORIGIN", message: "허용되지 않은 Origin입니다." };
  }
  if (
    originUrl.protocol !== "http:" ||
    !isLoopback(originUrl.hostname) ||
    effectivePort(originUrl) !== effectivePort(hostUrl)
  ) {
    return { status: 403, code: "FORBIDDEN_ORIGIN", message: "로컬 동일 포트 요청만 허용됩니다." };
  }
  return null;
}

export async function readJsonObject(req: Request, maxBytes = 128 * 1024) {
  const type = req.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (type !== "application/json") throw new Error("JSON_CONTENT_TYPE_REQUIRED");
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) throw new Error("JSON_BODY_TOO_LARGE");
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new Error("JSON_BODY_TOO_LARGE");
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("JSON_OBJECT_REQUIRED");
  return value as Record<string, unknown>;
}

export function jsonInputFailure(error: unknown): LocalRequestFailure {
  const message = error instanceof Error ? error.message : "";
  if (message === "JSON_CONTENT_TYPE_REQUIRED") {
    return { status: 415, code: "INVALID_CONTENT_TYPE", message: "application/json 요청만 허용됩니다." };
  }
  if (message === "JSON_BODY_TOO_LARGE") {
    return { status: 413, code: "REQUEST_TOO_LARGE", message: "요청 본문이 너무 큽니다." };
  }
  return { status: 400, code: "INVALID_REQUEST", message: "올바른 JSON 요청이 아닙니다." };
}

export function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]) {
  const keys = new Set(allowed);
  return Object.keys(value).every((key) => keys.has(key));
}
