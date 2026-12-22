import assert from "node:assert/strict";
import test from "node:test";
import { refreshAction } from "./syncRefresh.ts";

test("behind only pulls ff-only so remote commits land locally", () => {
  assert.equal(refreshAction({ ahead: 0, behind: 12 }), "pull");
});

test("ahead only keeps fetch and never pushes from the refresh button", () => {
  assert.equal(refreshAction({ ahead: 3, behind: 0 }), "fetch");
});

test("diverged falls back to fetch instead of a failing ff-only pull", () => {
  assert.equal(refreshAction({ ahead: 2, behind: 5 }), "fetch");
});

test("in sync or missing upstream keeps fetch", () => {
  assert.equal(refreshAction({ ahead: 0, behind: 0 }), "fetch");
  assert.equal(refreshAction(null), "fetch");
});
