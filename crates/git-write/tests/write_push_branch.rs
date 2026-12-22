//! 指定本地分支推送（push_branch，ADR-0046）：不切换当前分支，无上游时首次推送并建立上游。

mod common;

use std::path::Path;

use common::*;
use git_core::{GateReportDto, WriteKind, WriteRequest, WriteStatus};
use git_write::GitWriteModule;
use test_support::{commit, git_ok, init_temp_repo, temp_dir};

fn push_branch_request(branch: &str, remote: Option<&str>) -> WriteRequest {
    WriteRequest {
        branch: Some(branch.to_owned()),
        remote: remote.map(str::to_owned),
        ..base_request(WriteKind::PushBranch)
    }
}

fn issue_codes(report: &GateReportDto) -> Vec<&str> {
    report
        .issues
        .iter()
        .map(|issue| issue.code.as_str())
        .collect()
}

fn arg<'a>(report: &'a GateReportDto, key: &str) -> Option<&'a str> {
    report
        .summary_args
        .as_ref()
        .and_then(|args| args.get(key))
        .map(String::as_str)
}

fn ref_exists(dir: &Path, reference: &str) -> bool {
    std::process::Command::new("git")
        .current_dir(dir)
        .args(["show-ref", "--verify", "--quiet", reference])
        .status()
        .expect("启动 git show-ref")
        .success()
}

#[test]
fn push_branch_without_upstream_sets_tracking_without_switching() {
    let sandbox = remote_sandbox("write-push-branch-first");
    let (local, remote) = (sandbox.local(), sandbox.remote());
    git_ok(local, &["branch", "feat"]);
    git_ok(local, &["switch", "feat"]);
    let feat_head = commit(local, "feat.txt", "feat\n", "feat 提交");
    git_ok(local, &["switch", "main"]);
    let module = GitWriteModule::new(local).expect("打开写模块");

    let request = push_branch_request("feat", None);
    let gate = module.validate(&request).expect("Gate");
    assert!(gate.ok, "{:?}", gate.issues);
    assert_eq!(
        gate.summary_key.as_deref(),
        Some("errors.gateSummaryPushBranch")
    );
    assert_eq!(arg(&gate, "branch"), Some("feat"));
    assert_eq!(arg(&gate, "remote"), Some("origin"));
    assert_eq!(arg(&gate, "dest"), Some("feat"));

    let outcome = module.execute(&request).expect("执行");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(outcome.key.as_deref(), Some("errors.outcomeBranchPushed"));
    // 当前分支始终停留在 main，远端分支与本地跟踪上游均已建立。
    assert_eq!(git_ok(local, &["symbolic-ref", "--short", "HEAD"]), "main");
    assert_eq!(git_ok(remote, &["rev-parse", "refs/heads/feat"]), feat_head);
    assert_eq!(git_ok(local, &["config", "branch.feat.remote"]), "origin");
    assert_eq!(
        git_ok(local, &["config", "branch.feat.merge"]),
        "refs/heads/feat"
    );
}

#[test]
fn push_branch_with_upstream_uses_upstream_remote_and_merge_target() {
    let sandbox = remote_sandbox("write-push-branch-upstream");
    let (local, remote) = (sandbox.local(), sandbox.remote());
    git_ok(local, &["switch", "-c", "feat"]);
    commit(local, "feat.txt", "one\n", "feat 1");
    // 上游 merge 目标与本地分支同名并非必须：branch.feat.merge 可指向其他 refs/heads/*。
    git_ok(
        local,
        &[
            "push",
            "-u",
            "origin",
            "refs/heads/feat:refs/heads/release-target",
        ],
    );
    let second = commit(local, "feat.txt", "two\n", "feat 2");
    git_ok(local, &["switch", "main"]);
    let module = GitWriteModule::new(local).expect("打开写模块");

    let request = push_branch_request("feat", None);
    let gate = module.validate(&request).expect("Gate");
    assert!(gate.ok, "{:?}", gate.issues);
    assert_eq!(arg(&gate, "remote"), Some("origin"));
    assert_eq!(arg(&gate, "dest"), Some("release-target"));

    let outcome = module.execute(&request).expect("执行");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(git_ok(local, &["symbolic-ref", "--short", "HEAD"]), "main");
    assert_eq!(
        git_ok(remote, &["rev-parse", "refs/heads/release-target"]),
        second
    );
    // 不按本地分支名误建远端同名分支，上游配置保持原目标。
    assert!(!ref_exists(remote, "refs/heads/feat"));
    assert_eq!(
        git_ok(local, &["config", "branch.feat.merge"]),
        "refs/heads/release-target"
    );
}

#[test]
fn push_branch_gate_rejections() {
    let sandbox = remote_sandbox("write-push-branch-reject");
    let local = sandbox.local();
    git_ok(local, &["branch", "topic"]);
    let module = GitWriteModule::new(local).expect("打开写模块");

    let missing = module
        .validate(&push_branch_request("nope", None))
        .expect("Gate");
    assert!(
        issue_codes(&missing).contains(&"gate_branch_missing"),
        "{missing:?}"
    );

    let invalid = module
        .validate(&push_branch_request("-bad", None))
        .expect("Gate");
    assert!(
        issue_codes(&invalid).contains(&"gate_invalid_branch_name"),
        "{invalid:?}"
    );

    let unknown = module
        .validate(&push_branch_request("topic", Some("nope")))
        .expect("Gate");
    assert!(
        issue_codes(&unknown).contains(&"gate_remote_unknown"),
        "{unknown:?}"
    );

    // 已有上游的分支改推其他 remote：拒绝，避免 `-u` 顺带改写上游。
    git_ok(local, &["remote", "add", "other", "../other.git"]);
    let mismatch = module
        .validate(&push_branch_request("main", Some("other")))
        .expect("Gate");
    assert!(
        issue_codes(&mismatch).contains(&"gate_push_branch_remote_mismatch"),
        "{mismatch:?}"
    );

    // 上游指向的 remote 已被删除：拒绝并提示未配置。
    git_ok(local, &["config", "branch.topic.remote", "ghost"]);
    git_ok(local, &["config", "branch.topic.merge", "refs/heads/topic"]);
    let ghost = module
        .validate(&push_branch_request("topic", None))
        .expect("Gate");
    assert!(
        issue_codes(&ghost).contains(&"gate_remote_unknown"),
        "{ghost:?}"
    );
}

#[test]
fn push_branch_gate_requires_unambiguous_or_explicit_remote() {
    // 无 remote。
    let plain = init_temp_repo();
    commit(plain.path(), "a.txt", "base\n", "c1");
    git_ok(plain.path(), &["branch", "topic"]);
    let module = GitWriteModule::new(plain.path()).expect("打开写模块");
    let report = module
        .validate(&push_branch_request("topic", None))
        .expect("Gate");
    assert!(
        issue_codes(&report).contains(&"gate_remote_missing"),
        "{report:?}"
    );

    // 多个 remote 且无 origin。
    let dir = temp_dir("write-push-branch-ambiguous");
    let repo = dir.join("repo");
    std::fs::create_dir_all(&repo).expect("创建仓库");
    git_ok(&repo, &["init", "-q", "-b", "main"]);
    configure_repo(&repo);
    commit(&repo, "a.txt", "base\n", "c1");
    git_ok(&repo, &["branch", "topic"]);
    for name in ["alpha", "beta"] {
        let bare = dir.join(format!("{name}.git"));
        std::fs::create_dir_all(&bare).expect("创建 bare");
        git_ok(&bare, &["init", "--bare", "-b", "main"]);
        let bare_str = bare.to_string_lossy().into_owned();
        git_ok(&repo, &["remote", "add", name, &bare_str]);
    }
    let module = GitWriteModule::new(&repo).expect("打开写模块");
    let report = module
        .validate(&push_branch_request("topic", None))
        .expect("Gate");
    assert!(
        issue_codes(&report).contains(&"gate_remote_ambiguous"),
        "{report:?}"
    );

    // 显式指定后放行并推到选定 remote，当前分支不变。
    let outcome = module
        .execute(&push_branch_request("topic", Some("beta")))
        .expect("执行");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert!(ref_exists(&dir.join("beta.git"), "refs/heads/topic"));
    assert!(!ref_exists(&dir.join("alpha.git"), "refs/heads/topic"));
    assert_eq!(git_ok(&repo, &["symbolic-ref", "--short", "HEAD"]), "main");
}

#[test]
fn push_branch_rejects_non_fast_forward_without_switching() {
    let sandbox = remote_sandbox("write-push-branch-nff");
    let (source, local, remote) = (sandbox.source(), sandbox.local(), sandbox.remote());
    git_ok(local, &["branch", "feat"]);
    git_ok(local, &["switch", "feat"]);
    commit(local, "local.txt", "local\n", "local 提交");
    git_ok(local, &["switch", "main"]);

    // 远端已有分叉历史。
    git_ok(source, &["switch", "-c", "feat"]);
    commit(source, "remote.txt", "remote\n", "remote 提交");
    git_ok(source, &["push", "origin", "feat"]);
    let remote_head = git_ok(remote, &["rev-parse", "refs/heads/feat"]);

    let module = GitWriteModule::new(local).expect("打开写模块");
    let outcome = module
        .execute(&push_branch_request("feat", None))
        .expect("执行");
    assert_eq!(outcome.status, WriteStatus::Failed, "{outcome:?}");
    assert_eq!(outcome.key.as_deref(), Some("errors.outcomePushRejected"));
    assert_eq!(git_ok(local, &["symbolic-ref", "--short", "HEAD"]), "main");
    assert_eq!(
        git_ok(remote, &["rev-parse", "refs/heads/feat"]),
        remote_head
    );
}
