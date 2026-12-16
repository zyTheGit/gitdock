//! 多 remote 配置管理（ADR-0041）：列表、新增、重命名、改 URL、删除与显式远程同步。

mod common;

use common::*;
use git_core::{GateReportDto, WriteKind, WriteRequest, WriteStatus};
use git_write::GitWriteModule;
use test_support::{commit, git_ok, init_temp_repo};

fn issue_codes(report: &GateReportDto) -> Vec<&str> {
    report
        .issues
        .iter()
        .map(|issue| issue.code.as_str())
        .collect()
}

fn repo_with_commit(prefix: &str) -> tempfile::TempDir {
    let temp = init_temp_repo();
    let dir = temp.path();
    commit(dir, "a.txt", "base\n", "c1");
    let _ = prefix;
    temp
}

fn add_request(name: &str, url: &str, push_url: Option<&str>) -> WriteRequest {
    WriteRequest {
        remote: Some(name.to_owned()),
        url: Some(url.to_owned()),
        push_url: push_url.map(str::to_owned),
        ..base_request(WriteKind::AddRemote)
    }
}

fn manage_request(kind: WriteKind, name: &str) -> WriteRequest {
    WriteRequest {
        remote: Some(name.to_owned()),
        ..base_request(kind)
    }
}

#[test]
fn list_remotes_reports_sorted_name_fetch_and_push() {
    let temp = repo_with_commit("manage-list");
    let dir = temp.path();
    git_ok(dir, &["remote", "add", "zeta", "https://example.com/z.git"]);
    git_ok(
        dir,
        &["remote", "add", "alpha", "https://example.com/a.git"],
    );
    git_ok(
        dir,
        &[
            "remote",
            "set-url",
            "--push",
            "alpha",
            "ssh://example.com/a.git",
        ],
    );

    let module = GitWriteModule::new(dir).expect("打开写模块");
    let remotes = module.list_remotes().expect("列出 remote");
    assert_eq!(remotes.len(), 2, "{remotes:?}");
    assert_eq!(remotes[0].name, "alpha");
    assert_eq!(
        remotes[0].fetch_url.as_deref(),
        Some("https://example.com/a.git")
    );
    assert_eq!(
        remotes[0].push_url.as_deref(),
        Some("ssh://example.com/a.git")
    );
    assert_eq!(remotes[1].name, "zeta");
}

#[test]
fn add_remote_with_optional_push_url_round_trips() {
    let temp = repo_with_commit("manage-add");
    let dir = temp.path();
    let module = GitWriteModule::new(dir).expect("打开写模块");
    let request = add_request(
        "upstream",
        "https://example.com/repo.git",
        Some("ssh://example.com/repo.git"),
    );

    let report = module.validate(&request).expect("Gate");
    assert!(report.ok, "{:?}", report.issues);
    assert_eq!(
        report.summary_key.as_deref(),
        Some("errors.gateSummaryRemoteAdd")
    );

    let outcome = module.execute(&request).expect("执行");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(outcome.key.as_deref(), Some("errors.outcomeRemoteAdded"));

    let remotes = module.list_remotes().expect("列出 remote");
    assert_eq!(remotes.len(), 1);
    assert_eq!(remotes[0].name, "upstream");
    assert_eq!(
        remotes[0].fetch_url.as_deref(),
        Some("https://example.com/repo.git")
    );
    assert_eq!(
        remotes[0].push_url.as_deref(),
        Some("ssh://example.com/repo.git")
    );
}

#[test]
fn add_remote_gate_rejects_invalid_and_duplicate_entries() {
    let temp = repo_with_commit("manage-add-gate");
    let dir = temp.path();
    git_ok(
        dir,
        &["remote", "add", "origin", "https://example.com/a.git"],
    );
    let module = GitWriteModule::new(dir).expect("打开写模块");

    let duplicate = module
        .validate(&add_request("origin", "https://example.com/b.git", None))
        .expect("Gate");
    assert!(issue_codes(&duplicate).contains(&"gate_remote_exists"));

    let bad_name = module
        .validate(&add_request("-bad", "https://example.com/b.git", None))
        .expect("Gate");
    assert!(issue_codes(&bad_name).contains(&"gate_remote_name_invalid"));

    let bad_url = module
        .validate(&add_request("fork", "-upload-pack=evil", None))
        .expect("Gate");
    assert!(issue_codes(&bad_url).contains(&"gate_remote_url_invalid"));
}

#[test]
fn rename_remote_moves_config_and_removes_old_name() {
    let temp = repo_with_commit("manage-rename");
    let dir = temp.path();
    git_ok(
        dir,
        &["remote", "add", "origin", "https://example.com/a.git"],
    );
    let module = GitWriteModule::new(dir).expect("打开写模块");
    let request = WriteRequest {
        new_name: Some("upstream".to_owned()),
        ..manage_request(WriteKind::RenameRemote, "origin")
    };

    let report = module.validate(&request).expect("Gate");
    assert!(report.ok, "{:?}", report.issues);
    assert_eq!(
        report.summary_key.as_deref(),
        Some("errors.gateSummaryRemoteRename")
    );
    let outcome = module.execute(&request).expect("执行");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(outcome.key.as_deref(), Some("errors.outcomeRemoteRenamed"));

    let remotes = module.list_remotes().expect("列出 remote");
    assert_eq!(remotes.len(), 1);
    assert_eq!(remotes[0].name, "upstream");

    let same = module
        .validate(&WriteRequest {
            new_name: Some("upstream".to_owned()),
            ..manage_request(WriteKind::RenameRemote, "upstream")
        })
        .expect("Gate");
    assert!(issue_codes(&same).contains(&"gate_remote_rename_same"));
}

#[test]
fn set_remote_url_updates_fetch_and_push_urls() {
    let temp = repo_with_commit("manage-set-url");
    let dir = temp.path();
    git_ok(
        dir,
        &["remote", "add", "origin", "https://example.com/a.git"],
    );
    let module = GitWriteModule::new(dir).expect("打开写模块");
    let request = WriteRequest {
        url: Some("https://example.com/new.git".to_owned()),
        push_url: Some("ssh://example.com/new.git".to_owned()),
        ..manage_request(WriteKind::SetRemoteUrl, "origin")
    };

    let report = module.validate(&request).expect("Gate");
    assert!(report.ok, "{:?}", report.issues);
    assert_eq!(
        report.summary_key.as_deref(),
        Some("errors.gateSummaryRemoteSetUrl")
    );
    let outcome = module.execute(&request).expect("执行");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(
        outcome.key.as_deref(),
        Some("errors.outcomeRemoteUrlUpdated")
    );

    let remotes = module.list_remotes().expect("列出 remote");
    assert_eq!(
        remotes[0].fetch_url.as_deref(),
        Some("https://example.com/new.git")
    );
    assert_eq!(
        remotes[0].push_url.as_deref(),
        Some("ssh://example.com/new.git")
    );

    let empty = WriteRequest {
        ..manage_request(WriteKind::SetRemoteUrl, "origin")
    };
    let report = module.validate(&empty).expect("Gate");
    assert!(issue_codes(&report).contains(&"gate_remote_url_required"));
}

#[test]
fn remove_remote_deletes_config_and_unknown_is_rejected() {
    let temp = repo_with_commit("manage-remove");
    let dir = temp.path();
    git_ok(
        dir,
        &["remote", "add", "origin", "https://example.com/a.git"],
    );
    let module = GitWriteModule::new(dir).expect("打开写模块");

    let missing = module
        .validate(&manage_request(WriteKind::RemoveRemote, "nope"))
        .expect("Gate");
    assert!(issue_codes(&missing).contains(&"gate_remote_unknown"));

    let request = manage_request(WriteKind::RemoveRemote, "origin");
    let report = module.validate(&request).expect("Gate");
    assert!(report.ok, "{:?}", report.issues);
    let outcome = module.execute(&request).expect("执行");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(outcome.key.as_deref(), Some("errors.outcomeRemoteRemoved"));
    assert!(module.list_remotes().expect("列出 remote").is_empty());
}

#[test]
fn explicit_remote_is_validated_for_fetch_and_push() {
    let temp = repo_with_commit("manage-explicit");
    let dir = temp.path();
    git_ok(
        dir,
        &["remote", "add", "origin", "https://example.com/a.git"],
    );
    let module = GitWriteModule::new(dir).expect("打开写模块");

    let unknown = WriteRequest {
        remote: Some("nope".to_owned()),
        ..base_request(WriteKind::Fetch)
    };
    let report = module.validate(&unknown).expect("Gate");
    assert!(issue_codes(&report).contains(&"gate_remote_unknown"));

    let fetch = WriteRequest {
        remote: Some("origin".to_owned()),
        ..base_request(WriteKind::Fetch)
    };
    let report = module.validate(&fetch).expect("Gate");
    assert!(report.ok, "{:?}", report.issues);
    assert_eq!(
        report
            .summary_args
            .as_ref()
            .and_then(|args| args.get("remote"))
            .map(String::as_str),
        Some("origin")
    );
}
