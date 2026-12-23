import assert from "node:assert/strict";
import test from "node:test";
import { buildFileTree, collectDirPaths, flattenVisibleTree } from "./fileTree.ts";

test("collectDirPaths gathers compact and nested directory paths, and returns empty for root-only files", () => {
  const rootOnly = buildFileTree([{ path: "README.md" }, { path: "package.json" }]);
  assert.deepEqual(collectDirPaths(rootOnly), []);

  const nested = buildFileTree([
    { path: "src/features/compare/CompareView.tsx" },
    { path: "src/features/compare/nested/Item.tsx" },
    { path: "src/main.tsx" },
  ]);
  assert.deepEqual(collectDirPaths(nested), [
    "src",
    "src/features/compare",
    "src/features/compare/nested",
  ]);
});

test("flattenVisibleTree handles expand-all and collapse-all directory sets", () => {
  const tree = buildFileTree([
    { path: "src/features/a.ts" },
    { path: "src/features/sub/b.ts" },
    { path: "src/index.ts" },
  ]);

  const allDirs = collectDirPaths(tree);
  assert.deepEqual(allDirs, ["src", "src/features", "src/features/sub"]);

  const expandedRows = flattenVisibleTree(tree, new Set());
  assert.deepEqual(
    expandedRows.map((row) => `${row.kind}:${row.path}:${row.depth}`),
    [
      "dir:src:0",
      "dir:src/features:1",
      "dir:src/features/sub:2",
      "file:src/features/sub/b.ts:3",
      "file:src/features/a.ts:2",
      "file:src/index.ts:1",
    ],
  );

  const collapsedRows = flattenVisibleTree(tree, new Set(allDirs));
  assert.deepEqual(
    collapsedRows.map((row) => `${row.kind}:${row.path}:${row.depth}`),
    ["dir:src:0"],
  );
});

test("root-level files stay visible alongside directories in tree mode", () => {
  const tree = buildFileTree([
    { path: "docs/16-guide.md" },
    { path: "README.md" },
    { path: "package.json" },
  ]);

  assert.deepEqual(
    flattenVisibleTree(tree, new Set()).map((row) => `${row.kind}:${row.path}:${row.depth}`),
    [
      "dir:docs:0",
      "file:docs/16-guide.md:1",
      "file:README.md:0",
      "file:package.json:0",
    ],
  );

  // 折叠目录只隐藏其子树，根级文件仍在可视行中。
  assert.deepEqual(
    flattenVisibleTree(tree, new Set(["docs"])).map((row) => `${row.kind}:${row.path}:${row.depth}`),
    ["dir:docs:0", "file:README.md:0", "file:package.json:0"],
  );
});
