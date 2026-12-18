import assert from "node:assert/strict";
import test from "node:test";
import { SYNTAX_THEME_NAMES, syntaxThemeFor } from "./syntaxTheme.ts";

test("resolves a distinct shiki theme for every scheme and theme", () => {
  const seen = new Set();
  const names = new Set();
  for (const scheme of ["a", "b", "c"]) {
    for (const theme of ["light", "dark"]) {
      const key = syntaxThemeFor(scheme, theme);
      seen.add(key);
      const name = SYNTAX_THEME_NAMES[key];
      assert.ok(name, `missing shiki theme name for ${key}`);
      names.add(name);
    }
  }
  assert.equal(seen.size, 6);
  assert.equal(names.size, 6, "A/B/C themes must not collapse back to 2 palettes");
});

test("keeps A on GitHub palettes and maps B/C to their calibrated themes", () => {
  assert.equal(SYNTAX_THEME_NAMES[syntaxThemeFor("a", "light")], "github-light");
  assert.equal(SYNTAX_THEME_NAMES[syntaxThemeFor("a", "dark")], "github-dark");
  assert.equal(SYNTAX_THEME_NAMES[syntaxThemeFor("b", "light")], "catppuccin-latte");
  assert.equal(SYNTAX_THEME_NAMES[syntaxThemeFor("b", "dark")], "nord");
  assert.equal(SYNTAX_THEME_NAMES[syntaxThemeFor("c", "light")], "vitesse-light");
  assert.equal(SYNTAX_THEME_NAMES[syntaxThemeFor("c", "dark")], "vitesse-black");
});
