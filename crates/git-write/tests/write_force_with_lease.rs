//! 显式 force-with-lease 安全强推（ADR-0043）。
//!
//! 全部使用本地 bare 仓库充当 remote：断言只生成带期望 OID 的强推，
//! 跟踪引用缺失 / 期望值过期 / detached 等前置条件由 Gate 拒绝。

mod common;

use std::path::Path;

use common::*;
use git_core::{GateReportDto, Oid, WriteKind, WriteRequest, WriteStatus};
use git_write::GitWriteModule;
use test_support::{commit, git_ok, temp_dir, write};

fn issue_codes(report: &GateReportDto) -> Vec<&str> {
    report
        .issues
        .iter()
        .map(|issue| issue.code.as_str())
        .collect()
}

fn tracking_oid(repo: &Path) -> String {
    git_ok(repo, &["rev-parse", "refs/remotes/origin/main"])
}

fn force_request(expected: Option<&str>) -> WriteRequest {
    WriteRequest {
        branch: Some("main".to_owned()),
        remote: Some("origin".to_owned()),
        expected_oid: expected.map(|oid| Oid::new(oid).expect("oid")),
        ..base_request(WriteKind::PushForceWithLease)
    }
}

/// 改写本地 HEAD（保留原提交内容），返回新的 HEAD OID。
fn amend_local(repo: &Path) -> String {
    write(&repo.join("a.txt"), "amended\n");
    git_ok(repo, &["add", "a.txt"]);
    git_ok(repo, &["commit", "--amend", "--no-edit"]);
    git_ok(repo, &["rev-parse", "HEAD"])
}

#[test]
fn force_with_lease_rewrites_amended_remote_history() {
    let sandbox = remote_sandbox("lease-success");
    let (local, remote) = (sandbox.local(), sandbox.remote());
    let expected = tracking_oid(local);
    let new_head = amend_local(local);
    assert_ne!(new_head, expected, "amend 应产生新的 OID");

    let module = GitWriteModule::new(local).expect("打开写模块");
    let request = force_request(Some(&expected));
    let report = module.validate(&request).expect("Gate");
    assert!(report.ok, "{:?}", report.issues);
    assert_eq!(
        report.summary_key.as_deref(),
        Some("errors.gateSummaryPushForceWithLease")
    );
    assert_eq!(
        report
            .summary_args
            .as_ref()
            .and_then(|args| args.get("expected_oid"))
            .map(String::as_str),
        Some(expected.as_str())
    );

    let outcome = module.execute(&request).expect("执行");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(
        outcome.key.as_deref(),
        Some("errors.outcomePushForceWithLeaseSucceeded")
    );
    // 远端历史被显式 lease 强推改写为本地新提交。
    assert_eq!(git_ok(remote, &["rev-parse", "refs/heads/main"]), new_head);
}

#[test]
fn force_with_lease_rejects_when_remote_advanced_after_fetch() {
    let sandbox = remote_sandbox("lease-stale");
    let (local, source, remote) = (sandbox.local(), sandbox.source(), sandbox.remote());
    // 本地缓存仍是旧提交，期望值取本地跟踪引用。
    let expected = tracking_oid(local);
    amend_local(local);

    // 远端在本地未 fetch 的情况下前进：lease 应拒绝，远端不被覆盖。
    let remote_head = commit(source, "b.txt", "b\n", "远端新提交");
    git_ok(source, &["push", "origin", "main"]);

    let module = GitWriteModule::new(local).expect("打开写模块");
    let request = force_request(Some(&expected));
    // Gate 只看本地跟踪引用，此时仍然放行；由 git 的 lease 在远端实时校验。
    let report = module.validate(&request).expect("Gate");
    assert!(report.ok, "{:?}", report.issues);

    let outcome = module.execute(&request).expect("执行");
    assert_eq!(outcome.status, WriteStatus::Failed, "{outcome:?}");
    assert_eq!(
        outcome.key.as_deref(),
        Some("errors.outcomePushForceWithLeaseRejected")
    );
    assert_eq!(
        git_ok(remote, &["rev-parse", "refs/heads/main"]),
        remote_head,
        "lease 拒绝后远端必须保持他人提交"
    );
}

#[test]
fn gate_requires_expected_oid_and_exposes_tracking_value() {
    let sandbox = remote_sandbox("lease-expected");
    let local = sandbox.local();
    let expected = tracking_oid(local);
    let module = GitWriteModule::new(local).expect("打开写模块");

    let report = module.validate(&force_request(None)).expect("Gate");
    assert!(!report.ok);
    assert!(
        issue_codes(&report).contains(&"gate_force_expected_required"),
        "{report:?}"
    );
    let issue = report
        .issues
        .iter()
        .find(|issue| issue.code == "gate_force_expected_required")
        .expect("缺少期望 OID");
    // 回传实时跟踪值，前端可据此回填期望 OID，无需额外 IPC。
    assert_eq!(
        issue
            .args
            .as_ref()
            .and_then(|args| args.get("expected_oid"))
            .map(String::as_str),
        Some(expected.as_str())
    );
}

#[test]
fn gate_rejects_mismatched_expected_oid() {
    let sandbox = remote_sandbox("lease-mismatch");
    let local = sandbox.local();
    // 本地 HEAD 是合法 OID，但跟踪引用仍指向 amend 之前的提交。
    let new_head = amend_local(local);
    let module = GitWriteModule::new(local).expect("打开写模块");

    let report = module
        .validate(&force_request(Some(&new_head)))
        .expect("Gate");
    assert!(!report.ok);
    assert!(
        issue_codes(&report).contains(&"gate_force_expected_mismatch"),
        "{report:?}"
    );
}

#[test]
fn gate_rejects_missing_tracking_ref() {
    let dir = temp_dir("lease-no-tracking");
    let repo = dir.join("repo");
    std::fs::create_dir_all(&repo).expect("创建仓库");
    git_ok(&repo, &["init", "-q", "-b", "main"]);
    configure_repo(&repo);
    commit(&repo, "a.txt", "base\n", "c1");
    let bare = dir.join("remote.git");
    std::fs::create_dir_all(&bare).expect("创建 bare");
    git_ok(&bare, &["init", "--bare", "-b", "main"]);
    let bare_str = bare.to_string_lossy().into_owned();
    git_ok(&repo, &["remote", "add", "origin", &bare_str]);
    let head = git_ok(&repo, &["rev-parse", "HEAD"]);

    let module = GitWriteModule::new(&repo).expect("打开写模块");
    let report = module.validate(&force_request(Some(&head))).expect("Gate");
    assert!(!report.ok);
    assert!(
        issue_codes(&report).contains(&"gate_force_tracking_missing"),
        "{report:?}"
    );
}

#[test]
fn gate_rejects_detached_head() {
    let sandbox = remote_sandbox("lease-detached");
    let local = sandbox.local();
    let expected = tracking_oid(local);
    git_ok(local, &["checkout", "--detach", "HEAD"]);
    let module = GitWriteModule::new(local).expect("打开写模块");

    let report = module
        .validate(&force_request(Some(&expected)))
        .expect("Gate");
    assert!(
        issue_codes(&report).contains(&"gate_remote_detached"),
        "{report:?}"
    );
}
