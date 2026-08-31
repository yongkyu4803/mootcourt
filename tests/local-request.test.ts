import assert from "node:assert/strict";
import test from "node:test";
import { readJsonObject, validateLocalRequest } from "../src/lib/local-request";

function request(host: string, origin?: string) {
  const headers = new Headers({ host });
  if (origin) headers.set("origin", origin);
  return new Request(`http://${host}/api/test`, { headers });
}

test("same-port loopback aliases are accepted", () => {
  assert.equal(validateLocalRequest(request("localhost:3000", "http://127.0.0.1:3000")), null);
  assert.equal(validateLocalRequest(request("[::1]:3000", "http://localhost:3000")), null);
});

test("remote, HTTPS, and mismatched-port origins are rejected", () => {
  assert.equal(validateLocalRequest(request("example.com:3000"))?.code, "FORBIDDEN_ORIGIN");
  assert.equal(
    validateLocalRequest(request("localhost:3000", "https://localhost:3000"))?.code,
    "FORBIDDEN_ORIGIN",
  );
  assert.equal(
    validateLocalRequest(request("localhost:3000", "http://localhost:3001"))?.code,
    "FORBIDDEN_ORIGIN",
  );
});

test("JSON reader enforces type and size", async () => {
  const ok = new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"ok":true}',
  });
  assert.deepEqual(await readJsonObject(ok), { ok: true });

  const wrongType = new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: "{}",
  });
  await assert.rejects(readJsonObject(wrongType), /JSON_CONTENT_TYPE_REQUIRED/);

  const tooLarge = new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"value":"too long"}',
  });
  await assert.rejects(readJsonObject(tooLarge, 5), /JSON_BODY_TOO_LARGE/);
});
