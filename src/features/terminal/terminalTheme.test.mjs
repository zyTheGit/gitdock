import assert from "node:assert/strict";
import test from "node:test";
import { buildAnsiPalette, buildTerminalTheme } from "./terminalTheme.ts";

function reader(tokens) {
  return (name, fallback) => tokens[name] ?? fallback;
}

test("falls back to light/dark ANSI base colors when tokens are absent", () => {
  const read = reader({});
  const dark = buildTerminalTheme("dark", read);
  const light = buildTerminalTheme("light", read);
  assert.equal(dark.background, "#111318");
  assert.equal(light.background, "#ffffff");
  assert.equal(dark.red, "#cd3131");
  assert.equal(light.blue, "#0451a5");
});

test("reads scheme tokens for palette and selection colors", () => {
  const tokens = {
    "--terminal-bg": "#fffdf8",
    "--text": "#24262b",
    "--diff-selection-bg": "#dff0f1",
    "--diff-selection-text": "#24262b",
    "--del": "#bd3b3b",
    "--add": "#1b8048",
    "--warn": "#8f6210",
    "--lane-1": "#2f7fd0",
    "--lane-4": "#9a6fcf",
    "--lane-6": "#2a94a1",
  };
  const theme = buildTerminalTheme("light", reader(tokens));
  assert.equal(theme.background, "#fffdf8");
  assert.equal(theme.foreground, "#24262b");
  assert.equal(theme.selectionBackground, "#dff0f1");
  assert.equal(theme.red, "#bd3b3b");
  assert.equal(theme.green, "#1b8048");
  assert.equal(theme.yellow, "#8f6210");
  assert.equal(theme.blue, "#2f7fd0");
  assert.equal(theme.magenta, "#9a6fcf");
  assert.equal(theme.cyan, "#2a94a1");
  assert.equal(theme.brightBlue, "#2f7fd0");
});

test("two schemes with the same theme produce different ANSI colors", () => {
  const a = buildAnsiPalette("dark", reader({ "--del": "#ff7d88", "--add": "#57cc94", "--lane-1": "#6ea8ff" }));
  const c = buildAnsiPalette("dark", reader({ "--del": "#ff777c", "--add": "#62d68c", "--lane-1": "#7fb2ff" }));
  assert.notEqual(a.red, c.red);
  assert.notEqual(a.green, c.green);
  assert.notEqual(a.blue, c.blue);
});
