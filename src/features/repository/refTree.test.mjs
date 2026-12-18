import assert from "node:assert/strict";
import test from "node:test";
import { filterRefs } from "./refTree.ts";

function ref(short_name, overrides = {}) {
  return {
    full_name: short_name,
    short_name,
    kind: "local_branch",
    target_oid: "0".repeat(40),
    is_head: false,
    ...overrides,
  };
}

test("keeps slash-prefixed names intact and preserves sidebar order", () => {
  const refs = [
    ref("main", { is_head: true }),
    ref("feature/compare-3dot"),
    ref("fix/refresh-race"),
    ref("origin/release/0.4", { kind: "remote_branch" }),
  ];
  assert.deepEqual(filterRefs(refs, "").map((entry) => entry.short_name), [
    "main",
    "feature/compare-3dot",
    "fix/refresh-race",
    "origin/release/0.4",
  ]);
});

test("filters complete names and descriptions without splitting path segments", () => {
  const refs = [
    ref("feature/compare-3dot"),
    ref("fix/refresh-race", { description: "修复刷新竞态" }),
    ref("origin/release/0.4", { kind: "remote_branch" }),
  ];
  assert.deepEqual(filterRefs(refs, "FEATURE/").map((entry) => entry.short_name), [
    "feature/compare-3dot",
  ]);
  assert.deepEqual(filterRefs(refs, "release/0.4").map((entry) => entry.short_name), [
    "origin/release/0.4",
  ]);
  assert.deepEqual(filterRefs(refs, "竞态").map((entry) => entry.short_name), [
    "fix/refresh-race",
  ]);
});
