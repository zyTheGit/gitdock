import assert from "node:assert/strict";
import test from "node:test";
import { shouldConfirmOnEnter } from "./enterConfirm.ts";

const baseCtx = { capturing: false, textEntry: false, inTopModal: true };

test("Enter without modifiers confirms in the top modal", () => {
  assert.equal(shouldConfirmOnEnter({ key: "Enter" }, baseCtx), true);
});

test("modified, repeat, composing and already-handled Enter are ignored", () => {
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
    assert.equal(shouldConfirmOnEnter({ key: "Enter", ...extra }, baseCtx), false);
  }
  assert.equal(shouldConfirmOnEnter({ key: " " }, baseCtx), false);
});

test("does not hijack text inputs, keybinding capture, or non-top modals", () => {
  const event = { key: "Enter" };
  assert.equal(shouldConfirmOnEnter(event, { ...baseCtx, textEntry: true }), false);
  assert.equal(shouldConfirmOnEnter(event, { ...baseCtx, capturing: true }), false);
  assert.equal(shouldConfirmOnEnter(event, { ...baseCtx, inTopModal: false }), false);
});
