import assert from "node:assert/strict";
import test from "node:test";
import { ACTIONS } from "../src/lib/actions";
import { codexDocumentFormat } from "../src/lib/codex-document-format";

test("모든 법정 절차가 GPT용 법률 문서 목차를 정의한다", () => {
  for (const action of ACTIONS) {
    assert.match(action.documentStructure, /^# /);
    assert.match(action.documentStructure, /^## /m);
  }
});

test("문서 형식 가이드는 필수 목차를 보존하고 줄글 출력을 금지한다", () => {
  const structure = "# 판결\n\n## 주문\n\n## 이유";
  const guide = codexDocumentFormat(structure);

  assert.match(guide, /제목 문구와 순서까지 그대로/);
  assert.match(guide, /목차 없는 단일 줄글/);
  assert.match(guide, /필수 목차의 완결성을 우선/);
  assert.match(guide, /기록상 확인되지 않음/);
  assert.ok(guide.endsWith(structure));
});

test("증인 답변처럼 목차가 없는 발언에는 형식 지시를 추가하지 않는다", () => {
  assert.equal(codexDocumentFormat(), "");
  assert.equal(codexDocumentFormat("   "), "");
});
