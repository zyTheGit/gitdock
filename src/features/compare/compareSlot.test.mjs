import assert from "node:assert/strict";
import test from "node:test";
import { resolveCompareSlot } from "./compareSlot.ts";

function fakeRepo(refs) {
  return {
    path: "/repo",
    object_format: "sha1",
    head: { kind: "branch", branch: "feature/project-dept", oid: "new-head" },
    refs,
    generation: 2,
    is_bare: false,
    is_linked_worktree: false,
    is_shallow: false,
    interruption: { kinds: [], files: [], message: "", terminal_hint: "" },
    git_version_supported: true,
    minimum_git_version: "2.30.0",
    warnings: [],
  };
}

test("resolveCompareSlot tracks branch tip updates when refFullName is present", () => {
  const repo = fakeRepo([
    {
      full_name: "refs/heads/feature/project-dept",
      short_name: "feature/project-dept",
      kind: "local_branch",
      target_oid: "new-oid-2",
      commit_oid: "new-oid-2",
      is_head: true,
    },
  ]);

  const tracked = {
    oid: "old-oid-1",
    label: "feature/project-dept",
    refFullName: "refs/heads/feature/project-dept",
  };
  const updated = resolveCompareSlot(tracked, repo);
  assert.deepEqual(updated, {
    oid: "new-oid-2",
    label: "feature/project-dept",
    refFullName: "refs/heads/feature/project-dept",
  });

  // 已经对齐时保持引用稳定，避免触发无效重渲染。
  assert.equal(resolveCompareSlot(updated, repo), updated);

  // 固定提交对比（无 refFullName）保持原 OID 不动。
  const pinnedCommit = { oid: "old-oid-1", label: "old-oid" };
  assert.equal(resolveCompareSlot(pinnedCommit, repo), pinnedCommit);

  // 引用被删除或缺失时清空对应槽位，避免保留过期对比状态。
  const missingRef = {
    oid: "old-oid-1",
    label: "deleted-branch",
    refFullName: "refs/heads/deleted-branch",
  };
  assert.equal(resolveCompareSlot(missingRef, repo), null);
});
