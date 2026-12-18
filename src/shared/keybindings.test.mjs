import assert from "node:assert/strict";
import test from "node:test";
import {
  BINDABLE_ACTIONS,
  DEFAULT_BINDINGS,
  displaySpec,
  formatCombo,
  matchesBinding,
  parseSpec,
  rejectionReason,
} from "./keybindings.ts";
import { initPlatform } from "./platform.ts";

function fakeEvent(init) {
  return {
    key: init.key,
    ctrlKey: Boolean(init.ctrlKey),
    altKey: Boolean(init.altKey),
    shiftKey: Boolean(init.shiftKey),
    metaKey: Boolean(init.metaKey),
  };
}

test("includes app.commandPalette default binding and rejects malformed specs", () => {
  initPlatform("windows");
  assert.equal(DEFAULT_BINDINGS["app.commandPalette"], "Ctrl+k");
  assert.equal(displaySpec(DEFAULT_BINDINGS["app.commandPalette"]), "Ctrl+K");
  assert.equal(parseSpec(""), null);
  const parsed = parseSpec("Ctrl+Shift+P");
  assert.deepEqual(parsed, { ctrl: true, alt: false, shift: true, key: "p" });
  assert.equal(formatCombo(parsed), "Ctrl+Shift+p");
});

test("allows controlled Ctrl+letter and Ctrl+Shift+letter while enforcing blacklists", () => {
  initPlatform("windows");
  // Safe letters are permitted
  assert.equal(rejectionReason(parseSpec("Ctrl+K")), null);
  assert.equal(rejectionReason(parseSpec("Ctrl+Shift+P")), null);
  assert.equal(rejectionReason(parseSpec("Ctrl+Shift+K")), null);

  // System / clipboard / WebView2 reserved letters stay blocked
  assert.equal(rejectionReason(parseSpec("Ctrl+C"))?.key, "settings.keybindRejectCtrlLetter");
  assert.equal(rejectionReason(parseSpec("Ctrl+V"))?.key, "settings.keybindRejectCtrlLetter");
  assert.equal(
    rejectionReason(parseSpec("Ctrl+Shift+I"))?.key,
    "settings.keybindRejectCtrlShiftLetter",
  );
  assert.equal(
    rejectionReason(parseSpec("Ctrl+Shift+R"))?.key,
    "settings.keybindRejectCtrlShiftLetter",
  );

  // Shift with non-letter and Ctrl+Alt stay rejected
  assert.equal(rejectionReason(parseSpec("Shift+A"))?.key, "settings.keybindRejectNoModifier");
  assert.equal(rejectionReason(parseSpec("Alt+Shift+A"))?.key, "settings.keybindRejectShift");
  assert.equal(rejectionReason(parseSpec("Ctrl+Alt+K"))?.key, "settings.keybindRejectCtrlAltWin");
});

test("matches letter shift strictly while preserving symbol shift flexibility", () => {
  initPlatform("windows");
  assert.equal(
    matchesBinding("Ctrl+Shift+P", fakeEvent({ key: "P", ctrlKey: true, shiftKey: true })),
    true,
  );
  assert.equal(
    matchesBinding("Ctrl+K", fakeEvent({ key: "k", ctrlKey: true, shiftKey: false })),
    true,
  );
  assert.equal(
    matchesBinding("Ctrl+K", fakeEvent({ key: "K", ctrlKey: true, shiftKey: true })),
    false,
  );
  assert.equal(
    matchesBinding("Ctrl+=", fakeEvent({ key: "+", ctrlKey: true, shiftKey: true })),
    true,
  );
});

test("exposes view.compare with Alt+3 default and a conflict-free default table", () => {
  initPlatform("windows");
  assert.equal(BINDABLE_ACTIONS.length, 10);
  assert(BINDABLE_ACTIONS.includes("view.compare"));
  assert.equal(DEFAULT_BINDINGS["view.compare"], "Alt+3");
  assert.equal(displaySpec(DEFAULT_BINDINGS["view.compare"]), "Alt+3");
  assert.equal(DEFAULT_BINDINGS["view.graph"], "Alt+1");
  assert.equal(DEFAULT_BINDINGS["view.staging"], "Alt+2");
  // 默认键位两两不冲突
  const specs = BINDABLE_ACTIONS.map((action) => DEFAULT_BINDINGS[action]);
  assert.equal(new Set(specs).size, BINDABLE_ACTIONS.length);
  assert.equal(rejectionReason(parseSpec(DEFAULT_BINDINGS["view.compare"])), null);
  assert.equal(
    matchesBinding("Alt+3", fakeEvent({ key: "3", altKey: true })),
    true,
  );
  assert.equal(
    matchesBinding("Alt+3", fakeEvent({ key: "3", ctrlKey: true, altKey: true })),
    false,
  );
  assert.equal(
    matchesBinding("Alt+3", fakeEvent({ key: "2", altKey: true })),
    false,
  );
});

test("legacy stored bindings without view.compare fall back to defaults", async () => {
  initPlatform("windows");
  const legacy = {
    ...DEFAULT_BINDINGS,
    "app.commandPalette": "Ctrl+Shift+p",
    "view.graph": "Alt+1",
    "view.staging": "Alt+2",
  };
  delete legacy["view.compare"];
  // 非法值（Shift+3 缺修饰键）与占用值（Alt+1 属于 view.graph）都应回落默认
  for (const storedCompare of [undefined, "Shift+3", "Alt+1"]) {
    const stored = { ...legacy };
    if (storedCompare !== undefined) {
      stored["view.compare"] = storedCompare;
    }
    const store = new Map([["gitdock.keybindings", JSON.stringify(stored)]]);
    globalThis.localStorage = {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
    };
    try {
      const mod = await import(`./keybindings.ts?legacy=${String(storedCompare)}`);
      const loaded = mod.getBindings();
      assert.equal(loaded["view.compare"], "Alt+3", String(storedCompare));
      assert.equal(loaded["view.graph"], "Alt+1");
      assert.equal(loaded["view.staging"], "Alt+2");
      assert.equal(loaded["zoom.in"], DEFAULT_BINDINGS["zoom.in"]);
    } finally {
      delete globalThis.localStorage;
    }
  }
});
