import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const stubUrl = (source) => `data:text/javascript,${encodeURIComponent(source)}`;

// Node 直接加载 TS 时无法解析前端目录导入；只替换通知/写流程的运行时依赖，
// 被测 store 与锁辅助函数仍是仓库中的真实实现。
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith("/src/app/operationNotice.ts")) {
      if (specifier === "../i18n") {
        return {
          url: stubUrl("export function tLoose(key, options = {}) { return Object.entries(options).reduce((text, [name, value]) => text.replaceAll('{{' + name + '}}', String(value)), key); }"),
          shortCircuit: true,
        };
      }
      if (specifier === "../features/write/messages") {
        return {
          url: stubUrl("export function outcomeMessage(_kind, outcome) { return outcome.message; }"),
          shortCircuit: true,
        };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  OPERATION_NOTICE_SUCCESS_TTL_MS,
  bindOperationNoticeRepo,
  captureOperationNoticeRepoPath,
  clearOperationNotice,
  dismissOperationNotice,
  expireOperationNotices,
  getOperationNoticeSnapshot,
  publishOperationNotice,
  remoteDeletePartialNotice,
  writeOutcomeNotice,
} = await import("./operationNotice.ts");
const {
  acquireWriteFlowLock,
  nextBatchPromptState,
  prepareBatchCommits,
  releaseWriteFlowLock,
  shouldSkipWriteConfirm,
} = await import("./writeFlowState.ts");

function input(tone, summary, overrides = {}) {
  return { tone, title: summary, summary, ...overrides };
}

function summaries() {
  return getOperationNoticeSnapshot().notices.map((notice) => notice.summary);
}

test("success expires at 4500ms while warnings remain", () => {
  bindOperationNoticeRepo("/repo-success", 1);
  const successId = publishOperationNotice(input("success", "success"));
  publishOperationNotice(input("warning", "warning"));
  const success = getOperationNoticeSnapshot().notices.find((notice) => notice.id === successId);

  assert.equal(OPERATION_NOTICE_SUCCESS_TTL_MS, 4500);
  assert.equal(typeof success?.expiresAt, "number");
  assert.equal(getOperationNoticeSnapshot(), getOperationNoticeSnapshot());

  expireOperationNotices(success.expiresAt - 1);
  assert.deepEqual(summaries(), ["success", "warning"]);
  expireOperationNotices(success.expiresAt);
  assert.deepEqual(summaries(), ["warning"]);
  expireOperationNotices(Number.MAX_SAFE_INTEGER);
  assert.deepEqual(summaries(), ["warning"]);
});

test("new errors and warnings append without overwriting earlier notices", () => {
  bindOperationNoticeRepo("/repo-errors", 2);
  publishOperationNotice(input("error", "first", { stderr: "first stderr" }));
  publishOperationNotice(input("error", "second", { stderr: "second stderr" }));
  publishOperationNotice(input("warning", "third"));

  assert.deepEqual(summaries(), ["first", "second", "third"]);
  assert.deepEqual(
    getOperationNoticeSnapshot().notices.map((notice) => notice.stderr),
    ["first stderr", "second stderr", undefined],
  );
});

test("dismiss removes only the requested id and keeps snapshots stable on no-op", () => {
  bindOperationNoticeRepo("/repo-dismiss", 3);
  const firstId = publishOperationNotice(input("error", "first"));
  const secondId = publishOperationNotice(input("error", "second"));

  dismissOperationNotice(firstId);
  assert.deepEqual(summaries(), ["second"]);
  const current = getOperationNoticeSnapshot();
  dismissOperationNotice(firstId);
  assert.equal(getOperationNoticeSnapshot(), current);
  dismissOperationNotice(secondId);
  assert.deepEqual(summaries(), []);
});

test("repository sessions clear on path or session-key changes", () => {
  bindOperationNoticeRepo("/same-path", 10);
  publishOperationNotice(input("error", "old session"));
  bindOperationNoticeRepo("/same-path", 11);
  assert.deepEqual(summaries(), []);

  publishOperationNotice(input("error", "current session"));
  bindOperationNoticeRepo("/other-path", 12);
  assert.deepEqual(summaries(), []);

  publishOperationNotice(input("error", "other session"));
  clearOperationNotice("/other-path");
  assert.deepEqual(summaries(), []);
});

test("A to B to A rejects results captured by the old A session", () => {
  bindOperationNoticeRepo("/repo-a", 20);
  const oldA = captureOperationNoticeRepoPath();
  assert.equal(captureOperationNoticeRepoPath(), oldA);
  bindOperationNoticeRepo("/repo-b", 21);
  bindOperationNoticeRepo("/repo-a", 20);

  assert.equal(publishOperationNotice(input("error", "stale A"), oldA), 0);
  assert.deepEqual(summaries(), []);
  assert.ok(publishOperationNotice(input("error", "fresh A")) > 0);
  assert.deepEqual(summaries(), ["fresh A"]);
});

test("stderr and recovery actions survive notice construction and queue cloning", () => {
  bindOperationNoticeRepo("/repo-recovery", 30);
  const noticeInput = writeOutcomeNotice("pull", {
    status: "failed",
    message: "non-fast-forward",
    conflict_files: [],
    stderr: "  rejected by remote\n",
  });
  const originalFetchLabel = noticeInput.actions[0].label;
  publishOperationNotice(noticeInput);
  noticeInput.actions[0].label = "mutated";

  const [notice] = getOperationNoticeSnapshot().notices;
  assert.equal(notice.stderr, "rejected by remote");
  assert.equal(notice.tone, "error");
  assert.deepEqual(
    notice.actions.map((action) => [action.target, action.operation]),
    [["remote", "fetch"], ["remote", "pull"]],
  );
  assert.equal(notice.actions[0].label, originalFetchLabel);

  const partial = remoteDeletePartialNotice("delete_branch", "local ok", "remote failed", " remote stderr ");
  assert.equal(partial.tone, "warning");
  assert.equal(partial.stderr, "remote stderr");
  assert.equal(
    partial.details,
    "notices.remoteDeleteLocalResult\n\nnotices.remoteDeleteRemoteResult",
  );
});

test("write-flow ref lock rejects same-tick reentry and releases only its owner", () => {
  const lock = { current: null };
  const owner = acquireWriteFlowLock(lock);
  assert.equal(typeof owner, "symbol");
  assert.equal(acquireWriteFlowLock(lock), null);

  releaseWriteFlowLock(lock, Symbol("not-owner"));
  assert.notEqual(lock.current, null);
  assert.equal(acquireWriteFlowLock(lock), null);

  releaseWriteFlowLock(lock, owner);
  assert.equal(lock.current, null);
  assert.equal(typeof acquireWriteFlowLock(lock), "symbol");
});

test("shouldSkipWriteConfirm skips only clean switch_branch, continue_operation, and single non-merge revert/cherry-pick", () => {
  const cleanGate = {
    ok: true,
    issues: [],
    warnings: [],
    summary: "ok",
    affected_paths: [],
    affected_total: 0,
    is_merge_commit: false,
    parents: [],
  };
  assert.equal(shouldSkipWriteConfirm("switch_branch", cleanGate), true);
  assert.equal(shouldSkipWriteConfirm("continue_operation", cleanGate), true);
  assert.equal(shouldSkipWriteConfirm("revert", cleanGate, false), true);
  assert.equal(shouldSkipWriteConfirm("revert", cleanGate, true), false);
  assert.equal(
    shouldSkipWriteConfirm("revert", { ...cleanGate, is_merge_commit: true }, false),
    false,
  );
  assert.equal(shouldSkipWriteConfirm("cherry_pick", cleanGate, false), true);
  assert.equal(shouldSkipWriteConfirm("cherry_pick", cleanGate, true), false);
  assert.equal(
    shouldSkipWriteConfirm("cherry_pick", { ...cleanGate, is_merge_commit: true }, false),
    false,
  );
  assert.equal(
    shouldSkipWriteConfirm("cherry_pick", {
      ...cleanGate,
      warnings: [{ code: "worktree_dirty", message: "dirty" }],
    }),
    false,
  );

  assert.equal(
    shouldSkipWriteConfirm("switch_branch", {
      ...cleanGate,
      warnings: [{ code: "worktree_dirty", message: "dirty" }],
      affected_paths: ["a.txt"],
      affected_total: 1,
    }),
    false,
  );
  assert.equal(
    shouldSkipWriteConfirm("switch_branch", {
      ...cleanGate,
      affected_total: 2,
    }),
    false,
  );
  assert.equal(
    shouldSkipWriteConfirm("switch_branch", {
      ...cleanGate,
      ok: false,
    }),
    false,
  );
  for (const kind of ["merge", "rebase", "abort_operation", "skip_operation"]) {
    assert.equal(shouldSkipWriteConfirm(kind, cleanGate), false);
  }
});

test("nextBatchPromptState handles empty, single-commit transition, and batch preservation", () => {
  const mkCommit = (oid, parents = ["p1"]) => ({
    oid,
    short_oid: oid.slice(0, 7),
    parents,
    summary: `commit ${oid}`,
    author_name: "tester",
    author_email: "tester@example.com",
    authored_at: 1,
    committed_at: 1,
    refs: [],
  });
  const c1 = mkCommit("aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111", ["p1", "p2"]);
  const c2 = mkCommit("bbbb2222bbbb2222bbbb2222bbbb2222bbbb2222");
  const c3 = mkCommit("cccc3333cccc3333cccc3333cccc3333cccc3333");

  assert.equal(nextBatchPromptState("cherry_pick", []), null);

  const single = nextBatchPromptState("cherry_pick", [c1]);
  assert.deepEqual(single, {
    prompt: { kind: "cherry_pick", commit: c1, gate: null },
    request: { kind: "cherry_pick", oid: c1.oid },
  });
  assert.equal("commits" in single.prompt, false);
  assert.equal("oids" in single.request, false);

  const batch = nextBatchPromptState("revert", [c2, c3]);
  assert.deepEqual(batch, {
    prompt: { kind: "revert", commits: [c2, c3], gate: null },
    request: { kind: "revert", oids: [c2.oid, c3.oid] },
  });
  assert.equal("commit" in batch.prompt, false);
  assert.equal("oid" in batch.request, false);
});

test("prepareBatchCommits skips merge commits and orders revert newest-first", () => {
  const mkCommit = (oid, parents = ["p1"]) => ({
    oid,
    short_oid: oid.slice(0, 7),
    parents,
    summary: `commit ${oid}`,
    author_name: "tester",
    author_email: "tester@example.com",
    authored_at: 1,
    committed_at: 1,
    refs: [],
  });
  const oldCommit = mkCommit("1111111111111111111111111111111111111111");
  const mergeCommit = mkCommit("2222222222222222222222222222222222222222", ["p1", "p2"]);
  const newCommit = mkCommit("3333333333333333333333333333333333333333");

  const picked = prepareBatchCommits("cherry_pick", [oldCommit, mergeCommit, newCommit]);
  assert.deepEqual(picked.commits.map((c) => c.oid), [oldCommit.oid, newCommit.oid]);
  assert.equal(picked.skippedMergeCount, 1);

  const reverted = prepareBatchCommits("revert", [oldCommit, mergeCommit, newCommit]);
  assert.deepEqual(reverted.commits.map((c) => c.oid), [newCommit.oid, oldCommit.oid]);
  assert.equal(reverted.skippedMergeCount, 1);

  const allMerged = prepareBatchCommits("cherry_pick", [mergeCommit]);
  assert.deepEqual(allMerged.commits.map((c) => c.oid), [mergeCommit.oid]);
  assert.equal(allMerged.skippedMergeCount, 0);
});
