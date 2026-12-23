//! 文件冲突三方读取（ADR-0048）：真实 git merge 冲突夹具 + `git ls-files -s` 交叉验证 token。

mod common;

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use common::*;
use git_core::{compute_conflict_version_token, ConflictKind, InterruptionKind};
use test_support::{git_ok, init_repo, temp_dir, write};

fn git_raw(repo: &Path, args: &[&str]) -> Output {
    Command::new("git")
        .current_dir(repo)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .output()
        .expect("执行 git 命令")
}

fn git_conflict(repo: &Path, args: &[&str]) {
    let out = git_raw(repo, args);
    assert!(
        !out.status.success(),
        "预期 git {args:?} 因冲突失败，实际成功: {}",
        String::from_utf8_lossy(&out.stdout)
    );
}

fn commit_all(repo: &Path, msg: &str) {
    git_ok(repo, &["add", "-A"]);
    git_ok(repo, &["commit", "-q", "-m", msg]);
}

fn make_repo(prefix: &str) -> (PathBuf, PathBuf) {
    let root = temp_dir(prefix);
    let repo = root.join("repo");
    std::fs::create_dir_all(&repo).expect("创建仓库目录");
    init_repo(&repo);
    git_ok(&repo, &["config", "merge.conflictStyle", "merge"]);
    (root, repo)
}

fn make_text_conflict(repo: &Path) {
    write(&repo.join("f.txt"), "base-1\nbase-2\n");
    commit_all(repo, "base");
    git_ok(repo, &["checkout", "-q", "-b", "feature"]);
    write(&repo.join("f.txt"), "theirs-1\ntheirs-2\n");
    commit_all(repo, "theirs");
    git_ok(repo, &["checkout", "-q", "main"]);
    write(&repo.join("f.txt"), "ours-1\nours-2\n");
    commit_all(repo, "ours");
    git_conflict(repo, &["merge", "--no-ff", "--no-edit", "feature"]);
}

/// 独立按 `git ls-files -s -z` 计算 version_token，与 git-write 复核口径保持一致。
fn token_from_ls_files(repo: &Path, path: &str, worktree_bytes: Option<&[u8]>) -> String {
    let out = git_raw(repo, &["ls-files", "-s", "-z", "--", path]);
    assert!(out.status.success(), "git ls-files -s 成功");
    let text = String::from_utf8(out.stdout).expect("ls-files UTF-8");
    let mut stages = Vec::new();
    for record in text.split('\0').filter(|r| !r.is_empty()) {
        let (meta, _) = record.split_once('\t').expect("ls-files 记录含制表符");
        let parts: Vec<&str> = meta.split_whitespace().collect();
        assert_eq!(parts.len(), 3, "ls-files 元信息三元组: {meta}");
        stages.push((
            parts[2].parse::<u8>().expect("stage 数字"),
            parts[1].to_owned(),
            u32::from_str_radix(parts[0], 8).expect("八进制 mode"),
        ));
    }
    assert!(!stages.is_empty(), "{path} 应为未合并条目");
    compute_conflict_version_token(&stages, worktree_bytes)
}

fn utf16le_bom(text: &str) -> Vec<u8> {
    let mut bytes = vec![0xFF, 0xFE];
    for unit in text.encode_utf16() {
        bytes.extend_from_slice(&unit.to_le_bytes());
    }
    bytes
}

#[test]
fn merge_text_conflict_reads_git_stages_and_token() {
    let (_root, repo) = make_repo("gitdock-conflict-text");
    make_text_conflict(&repo);

    let read = module(&repo);
    let session = read.list_conflicts().expect("list_conflicts 成功");
    assert_eq!(session.files.len(), 1, "只有一个冲突文件");
    let summary = &session.files[0];
    assert_eq!(summary.path, "f.txt");
    assert_eq!(summary.kind, ConflictKind::Text);
    assert!(summary.stage_base && summary.stage_ours && summary.stage_theirs);
    assert_eq!(
        summary.size_bytes,
        std::fs::metadata(repo.join("f.txt")).unwrap().len()
    );
    assert!(session.kinds.contains(&InterruptionKind::Merge));
    assert!(!session.kinds.contains(&InterruptionKind::IndexLock));
    assert_eq!(session.ours_ref.as_deref(), Some("main"));
    let merge_head = std::fs::read_to_string(repo.join(".git").join("MERGE_HEAD")).unwrap();
    assert_eq!(
        session.theirs_ref.as_deref(),
        Some(&merge_head[..7]),
        "theirs_ref 取 MERGE_HEAD 前 7 位"
    );

    let dto = read.read_conflict_file("f.txt").expect("读取三方冲突文件");
    assert_eq!(dto.path, "f.txt");
    assert_eq!(dto.kind, ConflictKind::Text);
    let base = dto.base.as_ref().expect("base 阶段存在");
    let ours = dto.ours.as_ref().expect("ours 阶段存在");
    let theirs = dto.theirs.as_ref().expect("theirs 阶段存在");
    assert_eq!(base.text, "base-1\nbase-2\n");
    assert_eq!(ours.text, "ours-1\nours-2\n");
    assert_eq!(theirs.text, "theirs-1\ntheirs-2\n");
    assert_eq!(base.encoding, "utf-8");
    assert_eq!(base.line_ending, "lf");
    assert!(base.lossless_utf8);
    let wt = dto.worktree.as_ref().expect("工作区文件存在");
    assert!(wt.text.contains("<<<<<<<") && wt.text.contains(">>>>>>>"));

    let wt_bytes = std::fs::read(repo.join("f.txt")).unwrap();
    assert_eq!(
        dto.version_token,
        token_from_ls_files(&repo, "f.txt", Some(&wt_bytes)),
        "version_token 必须与 git ls-files -s 口径完全一致"
    );
    assert_eq!(dto.version_token.len(), 64);

    std::fs::write(repo.join("f.txt"), b"externally changed\n").unwrap();
    let after = read.read_conflict_file("f.txt").unwrap();
    assert_ne!(
        dto.version_token, after.version_token,
        "外部改写后 token 变化"
    );
    assert_eq!(
        after.version_token,
        token_from_ls_files(&repo, "f.txt", Some(b"externally changed\n"))
    );
}

#[test]
fn file_level_conflict_kinds_and_missing_stages() {
    let (_root, repo) = make_repo("gitdock-conflict-kinds");
    write(&repo.join("delmod.txt"), "base del\n");
    write(&repo.join("moddel.txt"), "base moddel\n");
    std::fs::write(repo.join("bin.dat"), [0u8, 1, 2, 3]).unwrap();
    commit_all(&repo, "base");

    git_ok(&repo, &["checkout", "-q", "-b", "feature"]);
    std::fs::write(repo.join("addadd.txt"), "theirs add\n").unwrap();
    write(&repo.join("delmod.txt"), "theirs modified\n");
    git_ok(&repo, &["rm", "-q", "moddel.txt"]);
    std::fs::write(repo.join("bin.dat"), [0u8, 0x22, 0x23]).unwrap();
    commit_all(&repo, "theirs");

    git_ok(&repo, &["checkout", "-q", "main"]);
    std::fs::write(repo.join("addadd.txt"), "ours add\n").unwrap();
    git_ok(&repo, &["rm", "-q", "delmod.txt"]);
    write(&repo.join("moddel.txt"), "ours modified\n");
    std::fs::write(repo.join("bin.dat"), [0u8, 0x11, 0x12]).unwrap();
    commit_all(&repo, "ours");

    git_conflict(&repo, &["merge", "--no-ff", "--no-edit", "feature"]);

    let read = module(&repo);
    let session = read.list_conflicts().unwrap();
    let by_path = |p: &str| {
        session
            .files
            .iter()
            .find(|f| f.path == p)
            .unwrap_or_else(|| panic!("冲突列表缺少 {p}: {:?}", session.files))
    };
    assert_eq!(by_path("addadd.txt").kind, ConflictKind::AddAdd);
    assert!(!by_path("addadd.txt").stage_base);
    assert_eq!(by_path("delmod.txt").kind, ConflictKind::DeleteModify);
    assert!(!by_path("delmod.txt").stage_ours);
    assert_eq!(by_path("moddel.txt").kind, ConflictKind::DeleteModify);
    assert!(!by_path("moddel.txt").stage_theirs);
    assert_eq!(by_path("bin.dat").kind, ConflictKind::Binary);

    let addadd = read.read_conflict_file("addadd.txt").unwrap();
    assert!(addadd.base.is_none(), "add_add 缺失 base 不伪造空内容");
    assert_eq!(addadd.ours.unwrap().text, "ours add\n");
    assert_eq!(addadd.theirs.unwrap().text, "theirs add\n");

    let delmod = read.read_conflict_file("delmod.txt").unwrap();
    assert!(delmod.base.is_some() && delmod.ours.is_none());
    assert_eq!(delmod.theirs.unwrap().text, "theirs modified\n");

    let moddel = read.read_conflict_file("moddel.txt").unwrap();
    assert!(moddel.base.is_some() && moddel.theirs.is_none());
    assert_eq!(moddel.ours.unwrap().text, "ours modified\n");

    let bin = read.read_conflict_file("bin.dat").unwrap();
    let bin_ours = bin.ours.unwrap();
    assert_eq!(bin_ours.encoding, "binary");
    assert_eq!(bin_ours.text, "");
    assert!(!bin_ours.lossless_utf8);
    assert_eq!(bin_ours.size_bytes, 3);
}

#[test]
fn path_safety_encoding_and_line_ending_edges() {
    let (root, repo) = make_repo("gitdock-conflict-safety");
    make_text_conflict(&repo);
    std::fs::write(root.join("secret.txt"), "outside secret").unwrap();

    let read = module(&repo);
    let abs = repo.join("f.txt").to_string_lossy().into_owned();
    for bad in [
        "nonexistent.txt",
        "../evil",
        "../secret.txt",
        abs.as_str(),
        ".git/config",
        ".GIT/HEAD",
        "dir\\f.txt",
        "./f.txt",
        "C:/Windows/win.ini",
        "",
    ] {
        assert!(
            read.read_conflict_file(bad).is_err(),
            "不安全或非冲突路径必须拒绝: {bad:?}"
        );
    }
    assert!(read.read_conflict_file("f.txt").is_ok());

    // 工作区混合换行、纯 CRLF 与 UTF-8 BOM 转换规则。
    std::fs::write(repo.join("f.txt"), b"one\r\ntwo\nthree\r\n").unwrap();
    let mixed = read.read_conflict_file("f.txt").unwrap().worktree.unwrap();
    assert_eq!(mixed.line_ending, "mixed");
    assert!(!mixed.lossless_utf8);
    assert_eq!(mixed.text, "one\r\ntwo\nthree\r\n");

    std::fs::write(repo.join("f.txt"), b"one\r\ntwo\r\n").unwrap();
    let crlf = read.read_conflict_file("f.txt").unwrap().worktree.unwrap();
    assert_eq!(crlf.line_ending, "crlf");
    assert!(crlf.lossless_utf8);

    std::fs::write(repo.join("f.txt"), b"\xEF\xBB\xBFhello\n").unwrap();
    let bom = read.read_conflict_file("f.txt").unwrap().worktree.unwrap();
    assert_eq!(bom.text, "hello\n");
    assert_eq!(bom.encoding, "utf-8");
    assert_eq!(bom.line_ending, "lf");

    // UTF-16LE BOM 阶段含 NUL 字节仍按 UTF-16LE 解码，不判二进制。
    let repo2 = root.join("repo-utf16");
    std::fs::create_dir_all(&repo2).unwrap();
    init_repo(&repo2);
    std::fs::write(repo2.join("u.txt"), utf16le_bom("hello base")).unwrap();
    commit_all(&repo2, "base");
    git_ok(&repo2, &["checkout", "-q", "-b", "feature"]);
    std::fs::write(repo2.join("u.txt"), utf16le_bom("hello theirs")).unwrap();
    commit_all(&repo2, "theirs");
    git_ok(&repo2, &["checkout", "-q", "main"]);
    std::fs::write(repo2.join("u.txt"), utf16le_bom("hello ours")).unwrap();
    commit_all(&repo2, "ours");
    git_conflict(&repo2, &["merge", "--no-ff", "--no-edit", "feature"]);

    let read2 = module(&repo2);
    let u = read2.read_conflict_file("u.txt").unwrap();
    let ours = u.ours.unwrap();
    assert_eq!(ours.encoding, "utf-16le");
    assert_eq!(ours.text, "hello ours");
    assert!(!ours.lossless_utf8);
}

#[test]
fn non_interrupted_repo_returns_empty_files() {
    let (_root, repo) = make_repo("gitdock-conflict-clean");
    write(&repo.join("ok.txt"), "fine\n");
    commit_all(&repo, "init");

    let read = module(&repo);
    let session = read.list_conflicts().unwrap();
    assert!(session.files.is_empty());
    assert!(
        session.kinds.is_empty(),
        "普通仓库无中断标记: {:?}",
        session.kinds
    );
    assert_eq!(session.ours_ref.as_deref(), Some("main"));
}
