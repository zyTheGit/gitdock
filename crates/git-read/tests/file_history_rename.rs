//! 单文件历史与 Blame 跟随重命名的集成测试（ADR-0042）。

use std::path::{Path, PathBuf};

use git_core::{FileHistoryPageDto, FileStatus};
use git_read::GitReadModule;
use test_support::{commit, git_ok, init_repo, oid_of, read_oid, temp_dir, write};

fn open(path: &Path) -> GitReadModule {
    GitReadModule::open(path, None).expect("打开夹具仓库")
}

fn fresh_repo(prefix: &str) -> PathBuf {
    let dir = temp_dir(prefix);
    init_repo(&dir);
    dir
}

/// 用 `git mv` 提交一次纯重命名，返回提交 OID。
fn rename_commit(dir: &Path, from: &str, to: &str, message: &str) -> String {
    git_ok(dir, &["mv", from, to]);
    git_ok(dir, &["commit", "-q", "-m", message]);
    read_oid(dir, "HEAD")
}

fn rows(page: &FileHistoryPageDto) -> Vec<(String, FileStatus, String, Option<String>)> {
    page.entries
        .iter()
        .map(|entry| {
            (
                entry.commit.oid.as_str().to_owned(),
                entry.status,
                entry.path.clone(),
                entry.old_path.clone(),
            )
        })
        .collect()
}

#[test]
fn history_follows_exact_rename_and_fills_old_path() {
    let dir = fresh_repo("git-graph-history-rename-basic");
    write(&dir.join("a.txt"), "one\n");
    git_ok(&dir, &["add", "-A"]);
    git_ok(&dir, &["commit", "-q", "-m", "root"]);
    let root = read_oid(&dir, "HEAD");
    let change_a = commit(&dir, "a.txt", "one\ntwo\n", "change a");
    let renamed = rename_commit(&dir, "a.txt", "b.txt", "rename a to b");
    let change_b = commit(&dir, "b.txt", "one\ntwo\nthree\n", "change b");

    let read = open(&dir);
    let page = read
        .read_file_history("b.txt", None, None, 50)
        .expect("读取跟随重命名后的单文件历史");
    assert_eq!(
        rows(&page),
        vec![
            (
                change_b.clone(),
                FileStatus::Modified,
                "b.txt".to_owned(),
                None
            ),
            (
                renamed.clone(),
                FileStatus::Renamed,
                "b.txt".to_owned(),
                Some("a.txt".to_owned())
            ),
            (
                change_a.clone(),
                FileStatus::Modified,
                "a.txt".to_owned(),
                None
            ),
            (root.clone(), FileStatus::Added, "a.txt".to_owned(), None),
        ]
    );
    assert_eq!(page.path, "b.txt");
    assert!(!page.has_more);
}

#[test]
fn history_pagination_keeps_old_path_across_pages() {
    let dir = fresh_repo("git-graph-history-rename-paging");
    write(&dir.join("a.txt"), "one\n");
    git_ok(&dir, &["add", "-A"]);
    git_ok(&dir, &["commit", "-q", "-m", "root"]);
    let root = read_oid(&dir, "HEAD");
    let change_a = commit(&dir, "a.txt", "one\ntwo\n", "change a");
    let renamed = rename_commit(&dir, "a.txt", "b.txt", "rename a to b");
    let change_b = commit(&dir, "b.txt", "one\ntwo\nthree\n", "change b");

    let read = open(&dir);
    let mut cursor: Option<String> = None;
    let mut actual = Vec::new();
    loop {
        let page = read
            .read_file_history("b.txt", None, cursor.as_deref(), 1)
            .expect("按页读取跟随重命名的历史");
        actual.extend(rows(&page));
        match page.next_cursor {
            Some(token) => cursor = Some(token),
            None => break,
        }
    }
    assert_eq!(
        actual,
        vec![
            (change_b, FileStatus::Modified, "b.txt".to_owned(), None),
            (
                renamed,
                FileStatus::Renamed,
                "b.txt".to_owned(),
                Some("a.txt".to_owned())
            ),
            (change_a, FileStatus::Modified, "a.txt".to_owned(), None),
            (root, FileStatus::Added, "a.txt".to_owned(), None),
        ]
    );
}

#[test]
fn history_follows_rename_chain_a_to_b_to_c() {
    let dir = fresh_repo("git-graph-history-rename-chain");
    write(&dir.join("a.txt"), "v1\n");
    git_ok(&dir, &["add", "-A"]);
    git_ok(&dir, &["commit", "-q", "-m", "root"]);
    let root = read_oid(&dir, "HEAD");
    let a_to_b = rename_commit(&dir, "a.txt", "b.txt", "rename a to b");
    let b_to_c = rename_commit(&dir, "b.txt", "c.txt", "rename b to c");

    let read = open(&dir);
    let page = read
        .read_file_history("c.txt", None, None, 50)
        .expect("沿重命名链读取历史");
    assert_eq!(
        rows(&page),
        vec![
            (
                b_to_c,
                FileStatus::Renamed,
                "c.txt".to_owned(),
                Some("b.txt".to_owned())
            ),
            (
                a_to_b,
                FileStatus::Renamed,
                "b.txt".to_owned(),
                Some("a.txt".to_owned())
            ),
            (root, FileStatus::Added, "a.txt".to_owned(), None),
        ]
    );
}

#[test]
fn history_does_not_mistake_delete_plus_unrelated_add_for_rename() {
    let dir = fresh_repo("git-graph-history-rename-vs-delete");
    write(&dir.join("a.txt"), "aaa\n");
    git_ok(&dir, &["add", "-A"]);
    git_ok(&dir, &["commit", "-q", "-m", "root"]);
    let root = read_oid(&dir, "HEAD");
    git_ok(&dir, &["rm", "-q", "a.txt"]);
    write(&dir.join("c.txt"), "ccc\n");
    git_ok(&dir, &["add", "-A"]);
    git_ok(&dir, &["commit", "-q", "-m", "delete a and add c"]);
    let replace = read_oid(&dir, "HEAD");

    let read = open(&dir);
    let added = read
        .read_file_history("c.txt", None, None, 10)
        .expect("不同内容的新增不应识别为重命名");
    assert_eq!(
        rows(&added),
        vec![(replace.clone(), FileStatus::Added, "c.txt".to_owned(), None)]
    );
    let deleted = read
        .read_file_history("a.txt", None, None, 10)
        .expect("删除路径仍可读历史");
    assert_eq!(
        rows(&deleted),
        vec![
            (replace, FileStatus::Deleted, "a.txt".to_owned(), None),
            (root, FileStatus::Added, "a.txt".to_owned(), None),
        ]
    );
}

#[test]
fn blame_attributes_lines_across_exact_rename() {
    let dir = fresh_repo("git-graph-blame-rename-exact");
    let first = commit(&dir, "a.rs", "alpha\nbeta\ngamma\n", "init lines");
    let second = commit(&dir, "a.rs", "alpha\nBETA\ngamma\n", "change beta");
    let renamed = rename_commit(&dir, "a.rs", "b.rs", "rename a to b");
    let appended = commit(&dir, "b.rs", "alpha\nBETA\ngamma\ndelta\n", "append delta");

    let read = open(&dir);
    let blame = read
        .read_file_blame(&oid_of(&appended), "b.rs")
        .expect("跨精确重命名读取 blame");
    assert_eq!(blame.path, "b.rs");
    let rows: Vec<(u32, &str, &str)> = blame
        .lines
        .iter()
        .map(|line| (line.line_no, line.oid.as_str(), line.content.as_str()))
        .collect();
    assert_eq!(
        rows,
        vec![
            (1, first.as_str(), "alpha"),
            (2, second.as_str(), "BETA"),
            (3, first.as_str(), "gamma"),
            (4, appended.as_str(), "delta"),
        ]
    );
    assert!(
        blame.lines.iter().all(|line| line.oid.as_str() != renamed),
        "纯重命名提交不应独占任何行"
    );
}

#[test]
fn blame_degrades_safely_when_rename_changes_content() {
    let dir = fresh_repo("git-graph-blame-rename-modified");
    let root = commit(&dir, "a.txt", "alpha\nbeta\n", "root");
    git_ok(&dir, &["mv", "a.txt", "b.txt"]);
    write(&dir.join("b.txt"), "alpha\nBETA\n");
    git_ok(&dir, &["add", "-A"]);
    git_ok(&dir, &["commit", "-q", "-m", "rename and edit"]);
    let rename_edit = read_oid(&dir, "HEAD");
    let appended = commit(&dir, "b.txt", "alpha\nBETA\ngamma\n", "append gamma");

    let read = open(&dir);
    let blame = read
        .read_file_blame(&oid_of(&appended), "b.txt")
        .expect("重命名同时改内容时安全降级");
    let rows: Vec<(u32, &str, &str)> = blame
        .lines
        .iter()
        .map(|line| (line.line_no, line.oid.as_str(), line.content.as_str()))
        .collect();
    // 精确匹配失败：更早的行停在该重命名提交，不再错误归到旧路径的根提交。
    assert_eq!(
        rows,
        vec![
            (1, rename_edit.as_str(), "alpha"),
            (2, rename_edit.as_str(), "BETA"),
            (3, appended.as_str(), "gamma"),
        ]
    );
    assert!(blame.lines.iter().all(|line| line.oid.as_str() != root));
}

#[test]
fn merge_keeps_rename_history_without_false_entries() {
    let dir = fresh_repo("git-graph-history-rename-merge");
    write(&dir.join("a.txt"), "v1\n");
    write(&dir.join("side.txt"), "s1\n");
    git_ok(&dir, &["add", "-A"]);
    git_ok(&dir, &["commit", "-q", "-m", "root"]);
    let root = read_oid(&dir, "HEAD");
    let renamed = rename_commit(&dir, "a.txt", "b.txt", "rename a to b");

    git_ok(&dir, &["checkout", "-q", "-b", "side"]);
    let side = commit(&dir, "side.txt", "s1\ns2\n", "side change");
    git_ok(&dir, &["checkout", "-q", "main"]);
    git_ok(
        &dir,
        &["merge", "-q", "--no-ff", "-m", "merge side", "side"],
    );
    let merge = read_oid(&dir, "HEAD");

    let read = open(&dir);
    let page = read
        .read_file_history("b.txt", None, None, 50)
        .expect("读取合并后的单文件历史");
    let actual = rows(&page);
    assert_eq!(
        actual,
        vec![
            (
                renamed.clone(),
                FileStatus::Renamed,
                "b.txt".to_owned(),
                Some("a.txt".to_owned())
            ),
            (root, FileStatus::Added, "a.txt".to_owned(), None),
        ],
        "合并结果与第一父一致时不应把 merge 本身记为改动"
    );
    assert!(!actual.iter().any(|(oid, ..)| oid == &merge));
    assert!(!actual.iter().any(|(oid, ..)| oid == &side));
}
