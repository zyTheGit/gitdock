import test from "node:test";
import assert from "node:assert/strict";
import { deriveFileDisplayState } from "./conflictDisplayState.ts";

test("resolved takes top priority", () => {
  assert.equal(
    deriveFileDisplayState({ isText: false, isResolved: true, dirty: true, savedOnce: true }),
    "resolved",
  );
});

test("non-text files map to external before dirty", () => {
  assert.equal(
    deriveFileDisplayState({ isText: false, isResolved: false, dirty: true }),
    "external",
  );
});

test("dirty wins over saved flags", () => {
  assert.equal(
    deriveFileDisplayState({ isText: true, isResolved: false, dirty: true, savedOnce: true }),
    "dirty",
  );
});

test("savedOnce with clean result maps to saved", () => {
  assert.equal(
    deriveFileDisplayState({
      isText: true,
      isResolved: false,
      dirty: false,
      savedOnce: true,
      resultEqualsSaved: true,
    }),
    "saved",
  );
});

test("initial clean text maps to unresolved", () => {
  assert.equal(
    deriveFileDisplayState({ isText: true, isResolved: false, dirty: false, savedOnce: false }),
    "unresolved",
  );
});
