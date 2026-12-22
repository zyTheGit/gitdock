import assert from "node:assert/strict";
import test from "node:test";
import { autoPushRemote, gateHasImpact } from "./quickActionPolicy.ts";

test("auto-pushes without a dialog when the target remote is unambiguous", () => {
  assert.deepEqual(autoPushRemote(["origin"]), { auto: true, remote: "origin" });
  assert.deepEqual(autoPushRemote([]), { auto: true, remote: null });
});

test("keeps the selection dialog when multiple remotes exist", () => {
  assert.deepEqual(autoPushRemote(["origin", "upstream"]), { auto: false });
});

test("treats dirty warnings or affected paths as impact that still needs confirmation", () => {
  assert.equal(gateHasImpact({ warnings: [], affected_paths: [], affected_total: 0 }), false);
  assert.equal(gateHasImpact({ warnings: [], affected_paths: [] }), false);
  assert.equal(gateHasImpact({ warnings: [{ code: "worktree_dirty" }], affected_paths: [] }), true);
  assert.equal(gateHasImpact({ warnings: [], affected_paths: ["a.txt"] }), true);
  assert.equal(gateHasImpact({ warnings: [], affected_paths: [], affected_total: 2 }), true);
});
