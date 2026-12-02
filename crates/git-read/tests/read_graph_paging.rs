//! 图谱分页、cursor 不透明性与索引缓存复用。

mod common;

use std::collections::HashSet;
use std::path::PathBuf;

use common::*;
use git_core::{ErrorCode, GraphScope, Oid};
use git_read::GitReadModule;
use test_support::{copy_dir, fixtures, git_ok, oid_of, read_oid, temp_dir};

#[test]
fn cursor_is_opaque_and_lanes_stable_across_pages() {
    let set = fixtures();
    let read = module(&set.linear());

    let mut seen = Vec::new();
    let mut cursor: Option<String> = None;
    loop {
        let page = read
            .read_graph_page(&GraphScope::Head, cursor.as_deref(), 2)
            .expect("分页读取");
        assert_eq!(page.layout.len(), page.commits.len());
        for (commit, row) in page.commits.iter().zip(&page.layout) {
            assert_eq!(commit.oid, row.oid);
            seen.push((commit.oid.clone(), row.lane));
        }
        match page.next_cursor {
            Some(token) => {
                assert!(!token.contains("offset"), "游标不得暴露 offset: {token}");
                assert!(!token.contains("index"), "游标不得暴露 index: {token}");
                cursor = Some(token);
            }
            None => break,
        }
    }
    assert_eq!(seen.len(), 6);
    let unique: HashSet<&Oid> = seen.iter().map(|(oid, _)| oid).collect();
    assert_eq!(unique.len(), 6, "分页不得重复提交");

    // 重新以整页读取，历史行的 lane 必须与分页时一致。
    let whole = read
        .read_graph_page(&GraphScope::Head, None, 200)
        .expect("整页读取");
    for (oid, lane) in seen {
        let row = whole
            .layout
            .iter()
            .find(|row| row.oid == oid)
            .expect("历史提交仍在布局中");
        assert_eq!(row.lane, lane, "同一 view_key 内 lane 必须稳定: {oid}");
    }
}

#[test]
fn fork_pagination_resolves_cross_page_edge() {
    let set = fixtures();
    let read = module(&set.forked());

    let first = read
        .read_graph_page(&GraphScope::All, None, 2)
        .expect("第一页");
    assert_eq!(first.layout.len(), 2);
    assert_eq!(first.commits.len(), 2);

    let second = read
        .read_graph_page(&GraphScope::All, first.next_cursor.as_deref(), 20)
        .expect("第二页");

    // 第一页的 pending 父边必须在第二页的 resolved 通知中出现。
    for row in &first.layout {
        for edge in row.parents.iter().filter(|edge| edge.pending) {
            assert!(
                second
                    .resolved_edges
                    .iter()
                    .any(|resolved| resolved.parent == edge.parent),
                "缺少跨页解析通知: {}",
                edge.parent
            );
        }
    }

    // 重新读取第一页：内部布局已被 resolved 通知更新。
    let first_again = read
        .read_graph_page(&GraphScope::All, None, 2)
        .expect("重读第一页");
    for row in first_again.layout.iter().chain(&second.layout) {
        for edge in &row.parents {
            assert!(!edge.pending, "父边仍 pending: {}", edge.parent);
        }
    }
    // 第一页已渲染行的 lane 不应被第二页改写。
    for row in &first.layout {
        let again = first_again
            .layout
            .iter()
            .find(|r| r.oid == row.oid)
            .expect("提交存在");
        assert_eq!(again.lane, row.lane);
    }
}

#[test]
fn around_anchor_returns_page_containing_commit() {
    let set = fixtures();
    let read = module(&set.linear());
    let anchor = oid_of(&read_oid(&set.linear(), "HEAD~3"));
    let page = read
        .read_graph_page_around(&GraphScope::Head, &anchor, 2)
        .expect("定位读取");
    assert!(
        page.commits.iter().any(|c| c.oid == anchor),
        "定位页必须包含锚点提交"
    );
}

#[test]
fn stale_cursor_is_rejected_after_ref_change() {
    let set = fixtures();
    let dir = temp_dir("git-graph-read-stale");
    let repo = dir.join("linear");
    copy_dir(&set.linear(), &repo);

    let read = module(&repo);
    let page = read
        .read_graph_page(&GraphScope::Head, None, 2)
        .expect("第一页");
    let cursor = page.next_cursor.expect("还有下一页");
    let generation = page.generation;

    git_ok(&repo, &["update-ref", "refs/heads/extra", "HEAD"]);
    assert_ne!(
        read.current_generation().expect("新 generation"),
        generation,
        "refs 变化必须产生新 generation"
    );

    let err = read
        .read_graph_page(&GraphScope::Head, Some(&cursor), 2)
        .expect_err("旧游标必须失效");
    assert_eq!(err.code, ErrorCode::CursorStale);
}

#[test]
fn index_cache_is_reused_between_reads() {
    let set = fixtures();
    let cache = temp_dir("git-graph-read-cache");
    let read = GitReadModule::open(&set.linear(), Some(cache.clone())).expect("带缓存目录打开仓库");

    let first = read
        .read_graph_page(&GraphScope::Head, None, 3)
        .expect("首次读取");
    let cached: Vec<PathBuf> = std::fs::read_dir(&cache)
        .expect("读取缓存目录")
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| path.extension().and_then(|e| e.to_str()) == Some("idx"))
        .collect();
    assert!(!cached.is_empty(), "拓扑索引应写入二进制缓存");

    let second = read
        .read_graph_page(&GraphScope::Head, None, 3)
        .expect("同实例二次读取");
    let third = GitReadModule::open(&set.linear(), Some(cache))
        .expect("重启实例打开仓库")
        .read_graph_page(&GraphScope::Head, None, 3)
        .expect("新实例命中磁盘缓存读取");
    assert_eq!(first.generation, second.generation);
    assert_eq!(first.generation, third.generation);
    let lanes = |page: &git_core::GraphPageDto| -> Vec<(Oid, usize)> {
        page.layout
            .iter()
            .map(|row| (row.oid.clone(), row.lane))
            .collect()
    };
    assert_eq!(lanes(&first), lanes(&second));
    assert_eq!(lanes(&first), lanes(&third));
}

fn commit_file(repo: &std::path::Path, file: &str, content: &str, message: &str) -> Oid {
    std::fs::write(repo.join(file), content).expect("写入测试文件");
    git_ok(repo, &["add", file]);
    git_ok(
        repo,
        &[
            "-c",
            "user.name=GitDock Test",
            "-c",
            "user.email=test@gitdock.local",
            "commit",
            "-m",
            message,
        ],
    );
    oid_of(&read_oid(repo, "HEAD"))
}

#[test]
fn local_branches_and_multi_branches_scopes_filter_correctly() {
    let set = fixtures();
    let dir = temp_dir("git-graph-read-multi-scope");
    let repo = dir.join("linear");
    copy_dir(&set.linear(), &repo);

    git_ok(&repo, &["checkout", "-b", "local-extra"]);
    let local_extra_oid = commit_file(&repo, "local.txt", "local", "local extra commit");
    git_ok(&repo, &["checkout", "-"]);

    git_ok(&repo, &["checkout", "--detach", "HEAD~1"]);
    let remote_only_oid = commit_file(&repo, "remote.txt", "remote", "remote only commit");
    git_ok(
        &repo,
        &["update-ref", "refs/remotes/origin/remote-only", "HEAD"],
    );
    git_ok(&repo, &["checkout", "-"]);

    let read = module(&repo);
    let local_page = read
        .read_graph_page(&GraphScope::LocalBranches, None, 200)
        .expect("仅本地分支读取");
    assert_eq!(local_page.view_key, "local_branches");
    assert!(local_page.commits.iter().any(|c| c.oid == local_extra_oid));
    assert!(!local_page.commits.iter().any(|c| c.oid == remote_only_oid));

    let all_page = read
        .read_graph_page(&GraphScope::All, None, 200)
        .expect("全量读取");
    assert!(all_page.commits.iter().any(|c| c.oid == remote_only_oid));

    let a_first = read
        .read_graph_page(
            &GraphScope::Branches(vec!["local-extra".into(), "origin/remote-only".into()]),
            None,
            200,
        )
        .expect("多分支正序读取");
    let b_first = read
        .read_graph_page(
            &GraphScope::Branches(vec![
                "origin/remote-only".into(),
                "local-extra".into(),
                "local-extra".into(),
            ]),
            None,
            200,
        )
        .expect("多分支逆序去重读取");
    assert_eq!(a_first.view_key, b_first.view_key);
    assert_eq!(
        a_first.commits.iter().map(|c| &c.oid).collect::<Vec<_>>(),
        b_first.commits.iter().map(|c| &c.oid).collect::<Vec<_>>()
    );
    assert!(a_first.commits.iter().any(|c| c.oid == local_extra_oid));
    assert!(a_first.commits.iter().any(|c| c.oid == remote_only_oid));

    let err = read
        .read_graph_page(&GraphScope::Branches(vec!["missing-ref".into()]), None, 50)
        .expect_err("不存在的引用必须报错");
    assert_eq!(err.code, ErrorCode::RefNotFound);
}

#[test]
fn first_parent_folds_merged_side_branches_and_keeps_selected_merges() {
    let set = fixtures();
    let dir = temp_dir("git-graph-read-first-parent");
    let repo = dir.join("linear");
    copy_dir(&set.linear(), &repo);

    git_ok(&repo, &["checkout", "-b", "prod"]);
    git_ok(&repo, &["checkout", "-b", "test"]);

    git_ok(&repo, &["checkout", "prod"]);
    git_ok(&repo, &["checkout", "-b", "side-prod"]);
    let side_prod_oid = commit_file(&repo, "side_prod.txt", "p", "side prod commit");
    git_ok(&repo, &["checkout", "prod"]);
    commit_file(&repo, "prod_main.txt", "pm", "prod mainline commit");
    git_ok(
        &repo,
        &[
            "-c",
            "user.name=GitDock Test",
            "-c",
            "user.email=test@gitdock.local",
            "merge",
            "--no-ff",
            "side-prod",
            "-m",
            "merge side-prod",
        ],
    );
    let prod_tip_oid = oid_of(&read_oid(&repo, "prod"));

    git_ok(&repo, &["checkout", "test"]);
    git_ok(&repo, &["checkout", "-b", "side-test"]);
    let side_test_oid = commit_file(&repo, "side_test.txt", "t", "side test commit");
    git_ok(&repo, &["checkout", "test"]);
    commit_file(&repo, "test_main.txt", "tm", "test mainline commit");
    git_ok(
        &repo,
        &[
            "-c",
            "user.name=GitDock Test",
            "-c",
            "user.email=test@gitdock.local",
            "merge",
            "--no-ff",
            "side-test",
            "-m",
            "merge side-test",
        ],
    );
    git_ok(
        &repo,
        &[
            "-c",
            "user.name=GitDock Test",
            "-c",
            "user.email=test@gitdock.local",
            "merge",
            "--no-ff",
            "prod",
            "-m",
            "merge prod into test",
        ],
    );
    let cross_merge_oid = oid_of(&read_oid(&repo, "test"));

    let scope = GraphScope::Branches(vec!["prod".into(), "test".into()]);
    let read = module(&repo);

    let full_page = read
        .read_graph_page_with_options(&scope, None, 200, false)
        .expect("完整分支并集读取");
    assert!(full_page.commits.iter().any(|c| c.oid == side_prod_oid));
    assert!(full_page.commits.iter().any(|c| c.oid == side_test_oid));

    let fp_page = read
        .read_graph_page_with_options(&scope, None, 200, true)
        .expect("仅主线读取");
    assert!(fp_page.view_key.ends_with(":first_parent"));
    assert!(!fp_page.commits.iter().any(|c| c.oid == side_prod_oid));
    assert!(!fp_page.commits.iter().any(|c| c.oid == side_test_oid));
    assert!(fp_page.commits.iter().any(|c| c.oid == prod_tip_oid));

    let cross_row = fp_page
        .layout
        .iter()
        .find(|row| row.oid == cross_merge_oid)
        .expect("合并提交仍在仅主线视图中");
    assert_eq!(cross_row.parents.len(), 2, "所选主线之间的合并边必须保留");
    assert!(
        cross_row.parents.iter().any(|p| p.parent == prod_tip_oid),
        "跨主线合并父节点必须指向 prod"
    );
    assert!(
        fp_page
            .layout
            .iter()
            .flat_map(|row| row.parents.iter())
            .all(|edge| !edge.pending),
        "折叠支线后不得留下未解决的 pending 边"
    );
}
