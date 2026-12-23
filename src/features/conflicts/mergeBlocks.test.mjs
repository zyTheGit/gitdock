import test from "node:test";
import assert from "node:assert/strict";
import {
  assembleResult,
  buildInitialResult,
  buildMergeSegments,
  countMergeBlocks,
  countPendingBlocks,
  diffChars,
  shouldDegradeBlocks,
} from "./mergeBlocks.ts";

test("non-overlapping ours and theirs edits auto-merge without markers", () => {
  const base = "a\nb\nc\nd\ne\n";
  const ours = "a\nB\nc\nd\ne\n";
  const theirs = "a\nb\nc\nD\ne\n";
  const segments = buildMergeSegments(base, ours, theirs);
  assert.equal(countMergeBlocks(segments).total, 2);
  assert.equal(countMergeBlocks(segments).conflicts, 0);
  assert.equal(countPendingBlocks(segments, {}), 0);
  assert.equal(buildInitialResult(segments), "a\nB\nc\nD\ne\n");
});

test("overlapping edit produces one conflict block with stable ids and markers", () => {
  const base = "a\nb\nc\n";
  const ours = "a\nours\nc\n";
  const theirs = "a\ntheirs\nc\n";
  const segments = buildMergeSegments(base, ours, theirs);
  const ids = segments.filter((s) => s.type === "block").map((s) => s.block.id);
  assert.deepEqual(ids, [1]);
  assert.equal(countPendingBlocks(segments, {}), 1);
  const initial = buildInitialResult(segments);
  assert.equal(initial, "a\n<<<<<<< ours\nours\n=======\ntheirs\n>>>>>>> theirs\nc\n");
});

test("choices ours/theirs/base/both/manual assemble exact strings", () => {
  const segments = buildMergeSegments("x\nbase\ny\n", "x\nours\ny\n", "x\ntheirs\ny\n");
  const wrap = (choice, manual) => assembleResult(segments, { 1: { choice, manual } });
  assert.equal(wrap("ours"), "x\nours\ny\n");
  assert.equal(wrap("theirs"), "x\ntheirs\ny\n");
  assert.equal(wrap("base"), "x\nbase\ny\n");
  assert.equal(wrap("both"), "x\nours\ntheirs\ny\n");
  assert.equal(wrap("manual", "custom\n"), "x\ncustom\ny\n");
  assert.equal(countPendingBlocks(segments, { 1: { choice: "manual", manual: "z" } }), 0);
});

test("base choice on add-add empty base yields empty string", () => {
  const segments = buildMergeSegments("", "new\n", "other\n");
  assert.equal(assembleResult(segments, { 1: { choice: "base" } }), "");
});

test("both joins without newline gluing or duplicate blank line", () => {
  const segments = buildMergeSegments("a\n", "ours", "theirs\n");
  assert.equal(assembleResult(segments, { 1: { choice: "both" } }), "ours\ntheirs\n");
});

test("unresolved markers do not glue following lines when sides lack trailing newline", () => {
  const segments = buildMergeSegments("a\nend\n", "a\nours", "a\ntheirs");
  const out = buildInitialResult(segments);
  assert.ok(out.includes("ours\n=======\ntheirs\n>>>>>>> theirs\n"));
});

test("block ids increase continuously across multiple separated blocks", () => {
  const base = "1\n2\n3\n4\n5\n6\n7\n8\n9\n";
  const ours = "one\n2\n3\n4\n5\n6\n7\n8\nnine\n";
  const theirs = "1\n2\nT\n4\n5\n6\n7\nE\n9\n";
  const blocks = buildMergeSegments(base, ours, theirs).filter((s) => s.type === "block");
  assert.deepEqual(blocks.map((b) => b.block.id), [1, 2, 3]);
});

test("LCS budget fallback produces single non-dropping block marked degraded", () => {
  const base = Array.from({ length: 1500 }, (_, i) => `b${i}`).join("\n");
  const ours = Array.from({ length: 1500 }, (_, i) => `o${i}`).join("\n");
  const segments = buildMergeSegments(base, ours, ours);
  assert.equal(segments.length, 1);
  assert.equal(segments[0].type, "block");
  assert.equal(segments[0].block.degraded, true);
  assert.equal(shouldDegradeBlocks(segments), true);
  assert.equal(assembleResult(segments, { 1: { choice: "ours" } }), ours);
});

test("shouldDegradeBlocks triggers strictly above 5000 blocks", () => {
  const mk = (n) =>
    Array.from({ length: n }, (_, i) => ({
      type: "block",
      block: { id: i + 1, base: "", ours: "a", theirs: "b", nonConflict: "none" },
    }));
  assert.equal(shouldDegradeBlocks(mk(5000)), false);
  assert.equal(shouldDegradeBlocks(mk(5001)), true);
});

test("single block manual choice without trailing newline stays exact", () => {
  const segments = buildMergeSegments("", "ours", "theirs");
  assert.equal(assembleResult(segments, { 1: { choice: "manual", manual: "typed" } }), "typed");
});

test("diffChars trims common prefix and suffix and handles long lines", () => {
  const d = diffChars("hello world!", "hello brave world!");
  assert.deepEqual(d.a, [
    { text: "hello ", changed: false },
    { text: "world!", changed: false },
  ]);
  assert.deepEqual(d.b, [
    { text: "hello ", changed: false },
    { text: "brave ", changed: true },
    { text: "world!", changed: false },
  ]);
  const clean = diffChars("abc", "abc");
  assert.deepEqual(clean.a, [{ text: "abc", changed: false }]);
  const long = diffChars(`a${"x".repeat(3001)}`, `b${"x".repeat(3001)}`);
  assert.equal(long.a.length, 1);
  assert.equal(long.a[0].changed, true);
});
