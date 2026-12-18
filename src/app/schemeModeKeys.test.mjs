import assert from "node:assert/strict";
import test from "node:test";
import { schemeModeForKey } from "./schemeModeKeys.ts";

function fakeEvent(init) {
  return {
    key: init.key,
    ctrlKey: Boolean(init.ctrlKey),
    altKey: Boolean(init.altKey),
    shiftKey: Boolean(init.shiftKey),
    metaKey: Boolean(init.metaKey),
    isComposing: Boolean(init.isComposing),
    defaultPrevented: Boolean(init.defaultPrevented),
  };
}

const openOpts = { modalOpen: false, editable: false, repoOpen: true };

test("maps 1/2/3 to graph/staging/compare for scheme c", () => {
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "1" }), openOpts), "graph");
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "2" }), openOpts), "staging");
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "3" }), openOpts), "compare");
});

test("ignores non-mode keys", () => {
  for (const key of ["4", "0", "a", "Enter", " ", "Numpad1"]) {
    assert.equal(schemeModeForKey("c", fakeEvent({ key }), openOpts), null, key);
  }
});

test("does not trigger while typing in editable controls", () => {
  const editable = { ...openOpts, editable: true };
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "1" }), editable), null);
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "2" }), editable), null);
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "3" }), editable), null);
});

test("does not trigger when a modal layer is open", () => {
  const modal = { ...openOpts, modalOpen: true };
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "1" }), modal), null);
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "3" }), modal), null);
});

test("does not trigger with any modifier held", () => {
  for (const modifier of ["ctrlKey", "altKey", "shiftKey", "metaKey"]) {
    assert.equal(
      schemeModeForKey("c", fakeEvent({ key: "1", [modifier]: true }), openOpts),
      null,
      modifier,
    );
  }
});

test("does not trigger for schemes a and b", () => {
  assert.equal(schemeModeForKey("a", fakeEvent({ key: "1" }), openOpts), null);
  assert.equal(schemeModeForKey("b", fakeEvent({ key: "3" }), openOpts), null);
});

test("does not trigger without an open repository", () => {
  const closed = { ...openOpts, repoOpen: false };
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "1" }), closed), null);
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "2" }), closed), null);
  assert.equal(schemeModeForKey("c", fakeEvent({ key: "3" }), closed), null);
});

test("does not trigger during IME composition or after preventDefault", () => {
  assert.equal(
    schemeModeForKey("c", fakeEvent({ key: "1", isComposing: true }), openOpts),
    null,
  );
  assert.equal(
    schemeModeForKey("c", fakeEvent({ key: "2", defaultPrevented: true }), openOpts),
    null,
  );
});

test("tolerates minimal event objects without composition fields", () => {
  const minimal = { key: "3", ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
  assert.equal(schemeModeForKey("c", minimal, openOpts), "compare");
});
