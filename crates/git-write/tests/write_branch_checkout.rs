//! 创建并切换分支（create_branch_checkout，ADR-0046）：起点、工作区保护与切换结果。

mod common;

use std::process::Command;

use common::*;
use git_core::{GateReportDto, WriteKind, WriteRequest, WriteStatus};
use git_write::GitWriteModule;
use test_support::{commit, git_ok, init_temp_repo, write};

fn checkout_request(branch: &str, oid: Option<&str>) -> WriteRequest {
    request(WriteKind::CreateBranchCheckout, oid, Some(branch), None)
}

fn issue_codes(report: &GateReportDto) -> Vec<&str> {
    report
        .issues
        .iter()
        .map(|issue| issue.code.as_str())
        .collect()
}

#[test]
fn create_and_checkout_from_branch_switches_head_and_keeps_origin_branch() {
    let temp = init_temp_repo();
    let dir = temp.path();
    let base = commit(dir, "a.txt", "one\n", "c1");
    let module = GitWriteModule::new(dir).expect("打开写模块");

    let request = checkout_request("feature", Some(base.as_str()));
    let gate = module.validate(&request).expect("Gate");
    assert!(gate.ok, "{:?}", gate.issues);
    assert_eq!(
        gate.summary_key.as_deref(),
        Some("errors.gateSummaryBranchCreateCheckout")
    );
    assert!(gate.summary.contains("feature"), "{}", gate.summary);

    let outcome = module.execute(&request).expect("执行");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(
        outcome.key.as_deref(),
        Some("errors.outcomeBranchCreatedCheckout")
    );
    assert_eq!(git_ok(dir, &["symbolic-ref", "--short", "HEAD"]), "feature");
    assert_eq!(git_ok(dir, &["rev-parse", "refs/heads/feature"]), base);
    assert_eq!(git_ok(dir, &["rev-parse", "refs/heads/main"]), base);
}

#[test]
fn create_and_checkout_uses_requested_start_commit() {
    let temp = init_temp_repo();
    let dir = temp.path();
    let first = commit(dir, "a.txt", "one\n", "c1");
    let main_tip = commit(dir, "a.txt", "two\n", "c2");
    let module = GitWriteModule::new(dir).expect("打开写模块");

    let outcome = module
        .execute(&checkout_request("topic", Some(first.as_str())))
        .expect("执行");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(git_ok(dir, &["symbolic-ref", "--short", "HEAD"]), "topic");
    assert_eq!(git_ok(dir, &["rev-parse", "refs/heads/topic"]), first);
    assert_eq!(git_ok(dir, &["rev-parse", "refs/heads/main"]), main_tip);
    // 工作区跟随新分支起点提交。
    assert_eq!(
        std::fs::read_to_string(dir.join("a.txt")).expect("读取文件"),
        "one\n"
    );
}

#[test]
fn create_and_checkout_warns_when_dirty_paths_overlap_start() {
    let temp = init_temp_repo();
    let dir = temp.path();
    commit(dir, "shared.txt", "base\n", "base");
    git_ok(dir, &["switch", "-c", "topic"]);
    let topic_tip = commit(dir, "shared.txt", "topic\n", "topic 修改");
    git_ok(dir, &["switch", "main"]);
    write(&dir.join("shared.txt"), "local\n");

    let module = GitWriteModule::new(dir).expect("打开写模块");
    let request = checkout_request("feature", Some(topic_tip.as_str()));
    let gate = module.validate(&request).expect("Gate");
    assert!(gate.ok, "{:?}", gate.issues);
    assert!(
        gate.warnings
            .iter()
            .any(|warning| warning.code == "worktree_dirty"),
        "{:?}",
        gate.warnings
    );
    assert_eq!(gate.affected_paths, vec!["shared.txt".to_owned()]);
    assert_eq!(gate.affected_total, 1);

    // 覆盖风险由 Git 拒绝切换，当前分支与本地改动均保留。
    let outcome = module.execute(&request).expect("执行");
    assert_eq!(outcome.status, WriteStatus::Failed, "{outcome:?}");
    assert_eq!(git_ok(dir, &["symbolic-ref", "--short", "HEAD"]), "main");
    assert_eq!(
        std::fs::read_to_string(dir.join("shared.txt")).expect("读取文件"),
        "local\n"
    );
}

#[test]
fn create_and_checkout_rejects_conflicted_index() {
    let (temp, _feature) = conflict_repo();
    let dir = temp.path();
    let merge = Command::new("git")
        .current_dir(dir)
        .args(["merge", "feature"])
        .output()
        .expect("启动 git merge");
    assert!(!merge.status.success(), "merge 应产生冲突");
    // 模拟没有操作标记但索引仍未合并的残留状态。
    std::fs::remove_file(dir.join(".git").join("MERGE_HEAD")).expect("删除 MERGE_HEAD");

    let module = GitWriteModule::new(dir).expect("打开写模块");
    let gate = module
        .validate(&checkout_request("new-branch", None))
        .expect("Gate");
    assert!(!gate.ok);
    assert!(
        issue_codes(&gate).contains(&"gate_conflicted_index_switch"),
        "{:?}",
        gate.issues
    );
}

#[test]
fn create_and_checkout_gate_rejects_existing_invalid_and_unborn() {
    let temp = init_temp_repo();
    let dir = temp.path();
    commit(dir, "a.txt", "one\n", "c1");
    git_ok(dir, &["branch", "topic"]);
    let module = GitWriteModule::new(dir).expect("打开写模块");

    let report = module
        .validate(&checkout_request("topic", None))
        .expect("Gate");
    assert!(issue_codes(&report).contains(&"gate_branch_exists"));

    let report = module
        .validate(&checkout_request("bad name", None))
        .expect("Gate");
    assert!(issue_codes(&report).contains(&"gate_invalid_branch_name"));

    let unborn = init_temp_repo();
    let module = GitWriteModule::new(unborn.path()).expect("打开写模块");
    let report = module
        .validate(&checkout_request("topic", None))
        .expect("Gate");
    assert!(issue_codes(&report).contains(&"gate_unborn_head_branch"));
}
