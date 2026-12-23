//! 冲突三方合并结果保存（ADR-0048 §2.3）：Gate、version_token 乐观锁、原子写与标记闭环。

mod common;

use std::path::Path;

use common::*;
use git_core::{
    compute_conflict_version_token, run_git_output, ConflictSaveRequestDto, WriteKind,
    WriteRequest, WriteStatus,
};
use git_write::GitWriteModule;
use test_support::{commit, git_ok, init_temp_repo, write};

const CONFLICT: &str = "conflict.txt";

fn conflicted_merge() -> (tempfile::TempDir, GitWriteModule) {
    let temp = init_temp_repo();
    let dir = temp.path();
    commit(dir, "plain.txt", "plain base\n", "plain base");
    commit(dir, CONFLICT, "a\nb\nc\n", "base");
    git_ok(dir, &["switch", "-c", "feature"]);
    commit(dir, CONFLICT, "a\nfeature\nc\n", "feature 修改同一行");
    git_ok(dir, &["switch", "main"]);
    commit(dir, CONFLICT, "a\nmain\nc\n", "main 修改同一行");
    let module = GitWriteModule::new(dir).expect("打开写模块");
    let merged = module
        .execute(&request(WriteKind::Merge, None, Some("feature"), None))
        .expect("merge");
    assert_eq!(merged.status, WriteStatus::Conflicted, "{merged:?}");
    assert!(module
        .staging_status()
        .expect("暂存区状态")
        .conflicted_files
        .contains(&CONFLICT.to_owned()));
    (temp, module)
}

/// 独立从 `git ls-files -s -z` 解析 `(stage, mode, oid)` 并计算 version_token（不调用被测模块辅助）。
fn current_token(dir: &Path, path: &str) -> String {
    let out = run_git_output(
        Some(dir),
        &["ls-files", "--stage", "-z", "--", path],
        &[("GIT_OPTIONAL_LOCKS", "0"), ("GIT_TERMINAL_PROMPT", "0")],
    )
    .expect("运行 ls-files");
    assert!(out.status.success(), "ls-files 失败: {out:?}");
    let mut stages = Vec::new();
    for record in out
        .stdout
        .split(|byte| *byte == 0)
        .filter(|r| !r.is_empty())
    {
        let text = std::str::from_utf8(record).expect("utf8");
        let (meta, entry_path) = text.split_once('\t').expect("制表符分隔");
        assert_eq!(entry_path, path);
        let fields: Vec<&str> = meta.split(' ').collect();
        assert_eq!(fields.len(), 3, "字段形态: {meta}");
        let mode = u32::from_str_radix(fields[0], 8).expect("八进制 mode");
        let stage: u8 = fields[2].parse().expect("stage 数字");
        stages.push((stage, fields[1].to_owned(), mode));
    }
    let worktree = std::fs::read(dir.join(path)).ok();
    compute_conflict_version_token(&stages, worktree.as_deref())
}

fn save_req(path: &str, content: &str, version_token: &str) -> ConflictSaveRequestDto {
    ConflictSaveRequestDto {
        path: path.to_owned(),
        content: content.to_owned(),
        version_token: version_token.to_owned(),
    }
}

fn path_request(kind: WriteKind, path: &str) -> WriteRequest {
    WriteRequest {
        path: Some(path.to_owned()),
        ..base_request(kind)
    }
}

fn assert_tmp_cleaned(dir: &Path) {
    for entry in std::fs::read_dir(dir).expect("读取目录") {
        let name = entry
            .expect("目录项")
            .file_name()
            .to_string_lossy()
            .into_owned();
        assert!(
            !name.contains(".gitdock-merge-"),
            "不应残留合并临时文件: {name}"
        );
    }
}

#[test]
fn ls_files_parsing_and_token_align_with_write_gate() {
    let (temp, module) = conflicted_merge();
    let dir = temp.path();
    let out = run_git_output(Some(dir), &["ls-files", "-s", "-z", "--", CONFLICT], &[])
        .expect("ls-files");
    let text = String::from_utf8(out.stdout).expect("utf8");
    let records: Vec<&str> = text.split('\0').filter(|s| !s.is_empty()).collect();
    assert_eq!(records.len(), 3, "三方冲突应有 stage 1/2/3: {records:?}");
    for (expected_stage, rec) in (1u8..=3).zip(&records) {
        let (meta, path) = rec.split_once('\t').unwrap();
        let fields: Vec<&str> = meta.split(' ').collect();
        assert_eq!(fields[0], "100644");
        assert_eq!(fields[2], expected_stage.to_string());
        assert_eq!(path, CONFLICT);
    }
    // 用上述 mode=0o100644 / stage 1/2/3 / oid 直接调纯函数得到的 token 必须被写 Gate 接受。
    let token = current_token(dir, CONFLICT);
    assert_eq!(token.len(), 64);
    let outcome = module
        .save_conflict_resolution(&save_req(CONFLICT, "token aligned\n", &token))
        .expect("保存");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
}

#[test]
fn save_succeeds_without_staging_and_expires_old_token() {
    let (temp, module) = conflicted_merge();
    let dir = temp.path();
    let token = current_token(dir, CONFLICT);

    let content = "a\nmerged result\nc\n";
    let outcome = module
        .save_conflict_resolution(&save_req(CONFLICT, content, &token))
        .expect("保存成功");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(
        outcome.key.as_deref(),
        Some("errors.saveConflictResolutionDone")
    );
    assert_eq!(outcome.exit_code, Some(0));
    assert!(outcome.conflict_files.iter().any(|p| p == CONFLICT));
    assert_eq!(
        outcome
            .args
            .as_ref()
            .and_then(|a| a.get("path"))
            .map(String::as_str),
        Some(CONFLICT)
    );
    assert_eq!(
        std::fs::read(dir.join(CONFLICT)).unwrap(),
        content.as_bytes()
    );
    assert_tmp_cleaned(dir);

    // 保存不自动 stage：索引仍 conflicted。
    let status = module.staging_status().expect("暂存区状态");
    assert!(status.conflicted_files.iter().any(|p| p == CONFLICT));

    // 工作区字节已变化，旧 token 失效。
    let stale = module
        .save_conflict_resolution(&save_req(CONFLICT, "again\n", &token))
        .expect("旧 token");
    assert_eq!(stale.status, WriteStatus::Rejected);
    assert_eq!(
        stale.key.as_deref(),
        Some("errors.conflictSaveVersionMismatch")
    );
    assert_eq!(
        std::fs::read(dir.join(CONFLICT)).unwrap(),
        content.as_bytes()
    );

    // 重算新 token 后可再次保存。
    let token2 = current_token(dir, CONFLICT);
    assert_ne!(token, token2);
    let second = module
        .save_conflict_resolution(&save_req(CONFLICT, "second\n", &token2))
        .expect("新 token 再保存");
    assert_eq!(second.status, WriteStatus::Succeeded, "{second:?}");
}

#[test]
fn external_modification_blocks_overwrite() {
    let (temp, module) = conflicted_merge();
    let dir = temp.path();
    let token = current_token(dir, CONFLICT);

    std::fs::write(dir.join(CONFLICT), b"external new content\n").expect("外部改写");
    let outcome = module
        .save_conflict_resolution(&save_req(CONFLICT, "ours merged\n", &token))
        .expect("版本失配应返回 Ok(Rejected)");
    assert_eq!(outcome.status, WriteStatus::Rejected);
    assert_eq!(
        outcome.key.as_deref(),
        Some("errors.conflictSaveVersionMismatch")
    );
    assert_eq!(
        std::fs::read(dir.join(CONFLICT)).unwrap(),
        b"external new content\n"
    );
    assert_tmp_cleaned(dir);

    // 空 token 一律拒绝。
    let empty = module
        .save_conflict_resolution(&save_req(CONFLICT, "x\n", ""))
        .expect("空 token");
    assert_eq!(empty.status, WriteStatus::Rejected);
    assert_eq!(
        empty.key.as_deref(),
        Some("errors.conflictSaveVersionMismatch")
    );
}

#[test]
fn rejects_non_conflicted_unsafe_paths_and_already_resolved() {
    let (temp, module) = conflicted_merge();
    let dir = temp.path();
    let outside_path = dir
        .parent()
        .unwrap()
        .join(format!("gitdock-outside-{}.txt", std::process::id()));
    write(&outside_path, "outside original\n");
    let git_config_before = std::fs::read(dir.join(".git/config")).unwrap();

    let abs_path = dir.join(CONFLICT).to_string_lossy().into_owned();
    let outside_rel = format!("../{}", outside_path.file_name().unwrap().to_string_lossy());
    for bad in [
        "plain.txt",
        "missing.txt",
        outside_rel.as_str(),
        ".git/config",
        ".GIT/config",
        "sub\\conflict.txt",
        "-rf",
        abs_path.as_str(),
        "",
    ] {
        // 故意传 dummy token：证明路径 Gate 在 token 校验之前就拒绝。
        let outcome = module
            .save_conflict_resolution(&save_req(bad, "HACKED\n", "dummy-token"))
            .expect("路径拒绝应返回 Ok");
        assert_eq!(outcome.status, WriteStatus::Rejected, "{bad}: {outcome:?}");
        assert_eq!(
            outcome.key.as_deref(),
            Some("errors.conflictSavePathInvalid"),
            "{bad}: {outcome:?}"
        );
        assert_eq!(
            outcome
                .args
                .as_ref()
                .and_then(|a| a.get("path"))
                .map(String::as_str),
            Some(bad)
        );
    }
    assert_eq!(std::fs::read(&outside_path).unwrap(), b"outside original\n");
    assert_eq!(
        std::fs::read(dir.join("plain.txt")).unwrap(),
        b"plain base\n"
    );
    assert_eq!(
        std::fs::read(dir.join(".git/config")).unwrap(),
        git_config_before
    );
    std::fs::remove_file(&outside_path).ok();

    // 已标记解决后：即使 token 匹配也不再允许写入非冲突路径。
    let token = current_token(dir, CONFLICT);
    let saved = module
        .save_conflict_resolution(&save_req(CONFLICT, "resolved without markers\n", &token))
        .expect("先保存");
    assert_eq!(saved.status, WriteStatus::Succeeded);
    let token_after = current_token(dir, CONFLICT);

    let mark_req = path_request(WriteKind::MarkConflictResolved, CONFLICT);
    let gate = module.validate(&mark_req).expect("validate");
    assert!(gate.ok, "{gate:?}");
    let marked = module.execute(&mark_req).expect("execute mark");
    assert_eq!(marked.status, WriteStatus::Succeeded, "{marked:?}");
    assert!(!module
        .staging_status()
        .expect("暂存区状态")
        .conflicted_files
        .contains(&CONFLICT.to_owned()));

    let after = module
        .save_conflict_resolution(&save_req(CONFLICT, "should not write\n", &token_after))
        .expect("已解决后保存");
    assert_eq!(after.status, WriteStatus::Rejected);
    assert_eq!(after.key.as_deref(), Some("errors.conflictSavePathInvalid"));
    assert_eq!(
        std::fs::read(dir.join(CONFLICT)).unwrap(),
        b"resolved without markers\n"
    );
}

#[test]
fn rejects_oversize_content() {
    let (temp, module) = conflicted_merge();
    let dir = temp.path();
    let before = std::fs::read(dir.join(CONFLICT)).unwrap();
    let token = current_token(dir, CONFLICT);
    let huge = "x".repeat(32 * 1024 * 1024 + 1);
    let outcome = module
        .save_conflict_resolution(&save_req(CONFLICT, &huge, &token))
        .expect("超大内容拒绝");
    assert_eq!(outcome.status, WriteStatus::Rejected);
    assert_eq!(outcome.key.as_deref(), Some("errors.conflictSaveTooLarge"));
    assert_eq!(std::fs::read(dir.join(CONFLICT)).unwrap(), before);
}

#[test]
fn save_recompute_then_mark_resolved_closed_loop() {
    let (temp, module) = conflicted_merge();
    let dir = temp.path();

    let t1 = current_token(dir, CONFLICT);
    let first = module
        .save_conflict_resolution(&save_req(CONFLICT, "a\nstep one\nc\n", &t1))
        .expect("第一次保存");
    assert_eq!(first.status, WriteStatus::Succeeded);

    let t2 = current_token(dir, CONFLICT);
    let second = module
        .save_conflict_resolution(&save_req(CONFLICT, "a\nfinal result\nc\n", &t2))
        .expect("第二次保存");
    assert_eq!(second.status, WriteStatus::Succeeded, "{second:?}");
    assert_eq!(
        std::fs::read_to_string(dir.join(CONFLICT)).unwrap(),
        "a\nfinal result\nc\n"
    );

    let mark_req = path_request(WriteKind::MarkConflictResolved, CONFLICT);
    let gate = module.validate(&mark_req).expect("validate mark");
    assert!(gate.ok, "{gate:?}");
    assert!(gate
        .warnings
        .iter()
        .all(|w| w.code != "conflict_markers_present"));
    let marked = module.execute(&mark_req).expect("execute mark");
    assert_eq!(marked.status, WriteStatus::Succeeded, "{marked:?}");
    let status = module.staging_status().expect("暂存区状态");
    assert!(!status.conflicted_files.contains(&CONFLICT.to_owned()));
    assert_eq!(
        git_ok(dir, &["show", ":conflict.txt"]),
        "a\nfinal result\nc"
    );
}

#[test]
fn preserves_crlf_and_recreates_missing_worktree_dirs() {
    let temp = init_temp_repo();
    let dir = temp.path();
    std::fs::create_dir_all(dir.join("sub")).unwrap();
    commit(dir, "sub/nested.txt", "base\n", "base nested");
    git_ok(dir, &["switch", "-c", "feature"]);
    commit(dir, "sub/nested.txt", "feature\n", "feature nested");
    git_ok(dir, &["switch", "main"]);
    commit(dir, "sub/nested.txt", "main\n", "main nested");
    let module = GitWriteModule::new(dir).expect("打开写模块");
    let merged = module
        .execute(&request(WriteKind::Merge, None, Some("feature"), None))
        .expect("merge");
    assert_eq!(merged.status, WriteStatus::Conflicted, "{merged:?}");

    // 外部删掉工作区文件与父目录：worktree_bytes = None 的 token 仍可原子重建目录与文件。
    std::fs::remove_dir_all(dir.join("sub")).unwrap();
    let token = current_token(dir, "sub/nested.txt");
    let crlf_content = "line1\r\n中文\r\nline3\r\n";
    let outcome = module
        .save_conflict_resolution(&save_req("sub/nested.txt", crlf_content, &token))
        .expect("保存 CRLF");
    assert_eq!(outcome.status, WriteStatus::Succeeded, "{outcome:?}");
    assert_eq!(
        std::fs::read(dir.join("sub/nested.txt")).unwrap(),
        crlf_content.as_bytes()
    );
    assert!(module
        .staging_status()
        .expect("暂存区状态")
        .conflicted_files
        .contains(&"sub/nested.txt".to_owned()));
    assert_tmp_cleaned(&dir.join("sub"));

    // bare 仓库一律按路径 Gate 拒绝。
    let bare_dir = temp.path().join("bare.git");
    git_ok(dir, &["init", "--bare", bare_dir.to_str().unwrap()]);
    let bare_module = GitWriteModule::new(&bare_dir).expect("打开 bare 写模块");
    let bare_outcome = bare_module
        .save_conflict_resolution(&save_req("sub/nested.txt", "x", "tok"))
        .expect("bare 拒绝");
    assert_eq!(bare_outcome.status, WriteStatus::Rejected);
    assert_eq!(
        bare_outcome.key.as_deref(),
        Some("errors.conflictSavePathInvalid")
    );
}
