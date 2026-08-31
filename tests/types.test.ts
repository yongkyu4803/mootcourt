import assert from "node:assert/strict";
import test from "node:test";
import { migrate, newCase } from "../src/lib/types";

test("new cases keep the selected provider", () => {
  assert.equal(newCase("사건", "사실", "codex").provider, "codex");
});

test("schema 2 cases migrate to Claude without changing their history", () => {
  const migrated = migrate({
    schema: 2,
    id: "old",
    title: "기존 사건",
    facts: "사실",
    createdAt: "2026-01-01T00:00:00.000Z",
    sessions: { judge: "session" },
    delivered: { judge: 0, prosecutor: 0, defense: 0 },
    witnesses: [],
    statements: [],
  });
  assert.equal(migrated.schema, 3);
  assert.equal(migrated.provider, "claude");
  assert.equal(migrated.sessions.judge, "session");
});
