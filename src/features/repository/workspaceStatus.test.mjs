import assert from "node:assert/strict";
import test from "node:test";
import { workspaceFromStaging } from "./workspaceStatus.ts";

function makeStagingStatus(overrides = {}) {
  return {
    generation: 1,
    head: { kind: "branch", branch: "main", oid: "0".repeat(40) },
    unborn: false,
    detached: false,
    is_bare: false,
    staged: [],
    unstaged: [],
    conflicted_files: [],
    warnings: [],
    ...overrides,
  };
}

function makeFile(path, untracked = false) {
  return {
    path,
    status: untracked ? "untracked" : "modified",
    additions: 1,
    deletions: 0,
    binary: false,
    gitlink: false,
    untracked,
  };
}

test("maps empty staging status to clean workspace", () => {
  assert.deepEqual(workspaceFromStaging(makeStagingStatus()), {
    dirty: false,
    staged: 0,
    tracked: 0,
    untracked: 0,
    conflicted: 0,
    is_bare: false,
    detached: false,
  });
});

test("counts staged, tracked, untracked, and conflicted entries accurately", () => {
  const status = makeStagingStatus({
    detached: true,
    staged: [makeFile("a.ts"), makeFile("b.ts")],
    unstaged: [makeFile("b.ts", false), makeFile("c.ts", true), makeFile("d.ts", true)],
    conflicted_files: ["conflict.ts"],
  });
  assert.deepEqual(workspaceFromStaging(status), {
    dirty: true,
    staged: 2,
    tracked: 1,
    untracked: 2,
    conflicted: 1,
    is_bare: false,
    detached: true,
  });
});

test("preserves bare flag with zero dirty counts", () => {
  const status = makeStagingStatus({ is_bare: true });
  assert.deepEqual(workspaceFromStaging(status), {
    dirty: false,
    staged: 0,
    tracked: 0,
    untracked: 0,
    conflicted: 0,
    is_bare: true,
    detached: false,
  });
});
