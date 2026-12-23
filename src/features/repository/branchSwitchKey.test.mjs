import assert from "node:assert/strict";
import test from "node:test";
import { isBranchSwitchSpaceKey } from "./branchSwitchKey.ts";

const baseCtx = { capturing: false, modalOpen: false };

test("plain Space triggers branch switch", () => {
  assert.equal(isBranchSwitchSpaceKey({ key: " " }, baseCtx), true);
  assert.equal(isBranchSwitchSpaceKey({ key: "Spacebar" }, baseCtx), true);
  assert.equal(isBranchSwitchSpaceKey({ key: "", code: "Space" }, baseCtx), true);
});

test("modified, repeat, composing or consumed Space is ignored", () => {
  for (const extra of [
    { ctrlKey: true },
    { altKey: true },
    { metaKey: true },
    { shiftKey: true },
    { repeat: true },
    { isComposing: true },
    { keyCode: 229 },
    { defaultPrevented: true },
  ]) {
    assert.equal(isBranchSwitchSpaceKey({ key: " ", ...extra }, baseCtx), false);
  }
  assert.equal(isBranchSwitchSpaceKey({ key: "Enter" }, baseCtx), false);
});

test("does not fire during keybinding capture or while a modal is open", () => {
  assert.equal(isBranchSwitchSpaceKey({ key: " " }, { ...baseCtx, capturing: true }), false);
  assert.equal(isBranchSwitchSpaceKey({ key: " " }, { ...baseCtx, modalOpen: true }), false);
});
