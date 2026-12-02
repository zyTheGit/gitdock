import assert from "node:assert/strict";
import test from "node:test";
import { installNativeContextMenuGuard, shouldAllowNativeContextMenu } from "./nativeContextMenu.ts";

function makeElement(opts = {}) {
  const {
    nodeType = 1,
    tagName = "DIV",
    classList = [],
    attrs = {},
    disabled = false,
    readOnly = false,
    isContentEditable = false,
    type,
    parent = null,
  } = opts;

  const el = {
    nodeType,
    tagName,
    disabled,
    readOnly,
    isContentEditable,
    type,
    parentElement: parent,
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
    },
    matches(selector) {
      return selector
        .split(",")
        .map((part) => part.trim())
        .some((part) => {
          if (part.startsWith(".")) {
            return classList.includes(part.slice(1));
          }
          if (part === "[contenteditable]") {
            return Object.prototype.hasOwnProperty.call(attrs, "contenteditable") || isContentEditable;
          }
          return tagName.toUpperCase() === part.toUpperCase();
        });
    },
    closest(selector) {
      let cur = el;
      while (cur) {
        if (cur.matches?.(selector)) {
          return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    },
  };
  return el;
}

test("blocks native context menu on non-editable page regions and text nodes", () => {
  const button = makeElement({ tagName: "BUTTON" });
  const textNode = makeElement({ nodeType: 3, parent: button });
  assert.equal(shouldAllowNativeContextMenu(null), false);
  assert.equal(shouldAllowNativeContextMenu(button), false);
  assert.equal(shouldAllowNativeContextMenu(textNode), false);
});

test("allows native context menu on editable text inputs and textareas", () => {
  for (const type of [undefined, "text", "search", "password", "url", "email", "tel", "number"]) {
    const input = makeElement({ tagName: "INPUT", type });
    assert.equal(shouldAllowNativeContextMenu(input), true, `expected ${type ?? "default"} allowed`);
  }
  const textarea = makeElement({ tagName: "TEXTAREA" });
  assert.equal(shouldAllowNativeContextMenu(textarea), true);
});

test("blocks native context menu on non-text inputs, disabled/readonly fields, and xterm", () => {
  for (const type of ["checkbox", "radio", "range", "button", "file"]) {
    assert.equal(
      shouldAllowNativeContextMenu(makeElement({ tagName: "INPUT", type })),
      false,
      `expected ${type} blocked`,
    );
  }
  assert.equal(
    shouldAllowNativeContextMenu(makeElement({ tagName: "INPUT", type: "text", disabled: true })),
    false,
  );
  assert.equal(
    shouldAllowNativeContextMenu(makeElement({ tagName: "TEXTAREA", readOnly: true })),
    false,
  );

  const xtermHost = makeElement({ tagName: "DIV", classList: ["xterm"] });
  const xtermHelperTextarea = makeElement({
    tagName: "TEXTAREA",
    classList: ["xterm-helper-textarea"],
    parent: xtermHost,
  });
  assert.equal(shouldAllowNativeContextMenu(xtermHost), false);
  assert.equal(shouldAllowNativeContextMenu(xtermHelperTextarea), false);
});

test("handles contenteditable attributes accurately", () => {
  assert.equal(
    shouldAllowNativeContextMenu(
      makeElement({ attrs: { contenteditable: "true" }, isContentEditable: true }),
    ),
    true,
  );
  assert.equal(
    shouldAllowNativeContextMenu(makeElement({ attrs: { contenteditable: "" } })),
    true,
  );
  assert.equal(
    shouldAllowNativeContextMenu(
      makeElement({ attrs: { contenteditable: "false" }, isContentEditable: false }),
    ),
    false,
  );
});

test("installNativeContextMenuGuard prevents default unless editable or already handled", () => {
  const listeners = new Map();
  const fakeDoc = {
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type, fn) {
      if (listeners.get(type) === fn) {
        listeners.delete(type);
      }
    },
  };

  const cleanup = installNativeContextMenuGuard(fakeDoc);
  const handler = listeners.get("contextmenu");
  assert.equal(typeof handler, "function");

  let prevented = false;
  handler({
    defaultPrevented: false,
    target: makeElement({ tagName: "DIV" }),
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, true);

  prevented = false;
  handler({
    defaultPrevented: false,
    target: makeElement({ tagName: "INPUT", type: "text" }),
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, false);

  prevented = false;
  handler({
    defaultPrevented: true,
    target: makeElement({ tagName: "DIV" }),
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, false);

  cleanup();
  assert.equal(listeners.has("contextmenu"), false);
});
