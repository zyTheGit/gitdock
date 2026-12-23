import assert from "node:assert/strict";
import test from "node:test";
import { splitPathTail } from "./pathEllipsis.ts";

test("splitPathTail keeps short paths whole", () => {
  assert.deepEqual(splitPathTail("src/App.tsx"), { head: "", tail: "src/App.tsx" });
  assert.deepEqual(splitPathTail("a".repeat(30)), { head: "", tail: "a".repeat(30) });
});

test("splitPathTail preserves the distinguishing tail of long Chinese paths", () => {
  const prd = splitPathTail("docs/GitDock文件冲突解决-PRD-20261223.docx");
  const sheet = splitPathTail("docs/GitDock文件冲突解决-需求确认表-20261223.xlsx");
  assert.ok(prd.head.length > 0);
  assert.equal(prd.head + prd.tail, "docs/GitDock文件冲突解决-PRD-20261223.docx");
  assert.ok(prd.tail.includes("PRD-20261223.docx"));
  assert.ok(sheet.tail.includes("需求确认表-20261223.xlsx"));
});

test("splitPathTail does not split surrogate pairs and handles tiny tailLength", () => {
  const emojiPath = "目录/😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀.txt";
  const parts = splitPathTail(emojiPath, 10, 12);
  assert.equal(parts.head + parts.tail, emojiPath);
  assert.equal(splitPathTail("short", 10, 0).head, "");
});
