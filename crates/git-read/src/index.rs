//! 拓扑索引：一次性加载某视图可达提交，再按子先于父的顺序稳定分页。
//!
//! gix 自带的遍历排序不提供严格的 topo-order；这里用 Kahn 算法在已加载 DAG 上排序，
//! 保证父提交不会早于其子提交出现。内存采用紧凑 CSR 结构存放父子关系，
//! 磁盘以 `.idx` 二进制格式持久化（key = 仓库路径 + view_key + generation）。

#[path = "index_codec.rs"]
mod codec;

use std::cmp::Ordering;
use std::collections::{BinaryHeap, HashMap};
use std::path::{Path, PathBuf};

use git_core::{ErrorCode, Oid, Result, UserVisibleError};
use sha2::{Digest, Sha256};

use codec::{decode_cache, encode_cache, hex_encode};

/// 磁盘索引缓存保留的文件数上限；超出按写入时间淘汰最早的（ADR-0036）。
const CACHE_KEEP_FILES: usize = 64;
/// CSR 中表示父节点位于可达集之外（如 shallow 边界）的哨兵下标。
const EXTERNAL_PARENT: u32 = u32::MAX;

#[derive(Debug, Clone)]
pub struct GraphIndex {
    pub view_key: String,
    pub generation: u64,
    pub order: Vec<Oid>,
    parent_offsets: Vec<u32>,
    parent_indices: Vec<u32>,
    external_parents: HashMap<(u32, u32), Oid>,
    positions: HashMap<Oid, usize>,
}

#[derive(PartialEq, Eq)]
struct HeapItem {
    time: i64,
    raw_idx: usize,
    oid: gix::ObjectId,
}

impl Ord for HeapItem {
    fn cmp(&self, other: &Self) -> Ordering {
        self.time
            .cmp(&other.time)
            .then_with(|| other.oid.cmp(&self.oid))
    }
}

impl PartialOrd for HeapItem {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl GraphIndex {
    pub fn position(&self, oid: &Oid) -> Option<usize> {
        self.positions.get(oid).copied()
    }

    pub fn order_slice(&self, start: usize, len: usize) -> &[Oid] {
        let end = (start + len).min(self.order.len());
        if start >= end {
            &[]
        } else {
            &self.order[start..end]
        }
    }

    /// 返回第 `index` 行提交按原始顺序排列的父提交 OID。
    pub fn parents_at(&self, index: usize) -> Vec<Oid> {
        let (Some(&start), Some(&end)) = (
            self.parent_offsets.get(index),
            self.parent_offsets.get(index + 1),
        ) else {
            return Vec::new();
        };
        let start = start as usize;
        let end = end as usize;
        let mut out = Vec::with_capacity(end.saturating_sub(start));
        for (slot, &parent_idx) in self.parent_indices[start..end].iter().enumerate() {
            if parent_idx == EXTERNAL_PARENT {
                if let Some(ext) = self.external_parents.get(&(index as u32, slot as u32)) {
                    out.push(ext.clone());
                }
            } else if let Some(oid) = self.order.get(parent_idx as usize) {
                out.push(oid.clone());
            }
        }
        out
    }

    /// 返回第 `index` 行提交的第一父 OID（`file_history` 按第一父比较时避免重读 commit 的父列表）。
    pub fn first_parent_at(&self, index: usize) -> Option<&Oid> {
        let (&start, &end) = (
            self.parent_offsets.get(index)?,
            self.parent_offsets.get(index + 1)?,
        );
        if start >= end {
            return None;
        }
        let &parent_idx = self.parent_indices.get(start as usize)?;
        if parent_idx == EXTERNAL_PARENT {
            self.external_parents.get(&(index as u32, 0))
        } else {
            self.order.get(parent_idx as usize)
        }
    }

    /// 从已缓存的同代际父索引中纯内存派生指定提交的可达子图索引，保持既有严格拓扑序。
    /// 若提交不在当前索引或沿途遇到外部父节点（如 shallow 边界或分叉分支超出 HEAD），
    /// 返回 `None` 交由调用方回退到完整遍历。
    pub fn derive_commit_subgraph(&self, root_oid: &Oid, view_key: &str) -> Option<GraphIndex> {
        let root_idx = self.position(root_oid)?;
        let n = self.order.len();
        let mut reachable = vec![false; n];
        let mut stack = vec![root_idx];
        reachable[root_idx] = true;
        while let Some(idx) = stack.pop() {
            let start = *self.parent_offsets.get(idx)? as usize;
            let end = *self.parent_offsets.get(idx + 1)? as usize;
            for &parent_idx in &self.parent_indices[start..end] {
                if parent_idx == EXTERNAL_PARENT {
                    return None;
                }
                let parent = parent_idx as usize;
                if !reachable[parent] {
                    reachable[parent] = true;
                    stack.push(parent);
                }
            }
        }

        let count = reachable.iter().filter(|&&keep| keep).count();
        let mut old_to_new = vec![0u32; n];
        let mut order = Vec::with_capacity(count);
        let mut positions = HashMap::with_capacity(count);
        for (old_idx, &keep) in reachable.iter().enumerate() {
            if keep {
                let new_idx = order.len();
                old_to_new[old_idx] = new_idx as u32;
                let oid = self.order[old_idx].clone();
                positions.insert(oid.clone(), new_idx);
                order.push(oid);
            }
        }

        let mut parent_offsets = Vec::with_capacity(count + 1);
        let mut parent_indices = Vec::with_capacity(count);
        parent_offsets.push(0);
        for (old_idx, &keep) in reachable.iter().enumerate() {
            if !keep {
                continue;
            }
            let start = self.parent_offsets[old_idx] as usize;
            let end = self.parent_offsets[old_idx + 1] as usize;
            for &parent_idx in &self.parent_indices[start..end] {
                parent_indices.push(old_to_new[parent_idx as usize]);
            }
            parent_offsets.push(parent_indices.len() as u32);
        }

        Some(GraphIndex {
            view_key: view_key.to_owned(),
            generation: self.generation,
            order,
            parent_offsets,
            parent_indices,
            external_parents: HashMap::new(),
            positions,
        })
    }
}

struct RawGraph {
    oids: Vec<gix::ObjectId>,
    times: Vec<i64>,
    parents: Vec<Vec<gix::ObjectId>>,
    id_to_raw: HashMap<gix::ObjectId, usize>,
}

/// 使用 gix 读取所有可达提交，随后做严格拓扑排序。
pub fn build(
    repo: &gix::Repository,
    tips: &[Oid],
    view_key: &str,
    generation: u64,
    cache_dir: Option<&Path>,
) -> Result<GraphIndex> {
    build_with_collector(repo, tips, view_key, generation, cache_dir, |gix_tips| {
        let walk = repo
            .rev_walk(gix_tips.iter().copied())
            .sorting(gix::revision::walk::Sorting::ByCommitTime(
                gix::traverse::commit::simple::CommitTimeOrder::NewestFirst,
            ))
            .all()
            .map_err(|e| internal("遍历提交失败", e).with_key("errors.readCommitWalkFailed"))?;

        let mut raw = RawGraph {
            oids: Vec::new(),
            times: Vec::new(),
            parents: Vec::new(),
            id_to_raw: HashMap::new(),
        };
        for info in walk {
            let info = info.map_err(|e| {
                internal("读取提交遍历结果失败", e).with_key("errors.readWalkResultFailed")
            })?;
            let raw_idx = raw.oids.len();
            raw.id_to_raw.insert(info.id, raw_idx);
            raw.oids.push(info.id);
            raw.times.push(info.commit_time.unwrap_or(0));
            raw.parents.push(info.parent_ids.into_iter().collect());
        }
        Ok(raw)
    })
}

/// 仅沿每个起点的第一父链遍历，折叠无关的被合并支线，但保留所选主线节点之间的真实合并连线。
pub fn build_first_parent(
    repo: &gix::Repository,
    tips: &[Oid],
    view_key: &str,
    generation: u64,
    cache_dir: Option<&Path>,
) -> Result<GraphIndex> {
    build_with_collector(repo, tips, view_key, generation, cache_dir, |gix_tips| {
        let mut raw = RawGraph {
            oids: Vec::new(),
            times: Vec::new(),
            parents: Vec::new(),
            id_to_raw: HashMap::new(),
        };
        let mut full_parents: Vec<Vec<gix::ObjectId>> = Vec::new();
        let mut stack: Vec<(gix::ObjectId, bool)> =
            gix_tips.iter().copied().map(|id| (id, true)).collect();
        while let Some((id, is_tip)) = stack.pop() {
            if raw.id_to_raw.contains_key(&id) {
                continue;
            }
            let commit = match repo.find_commit(id) {
                Ok(commit) => commit,
                Err(err) => {
                    if is_tip {
                        return Err(
                            internal("读取提交失败", err).with_key("errors.readCommitWalkFailed")
                        );
                    }
                    // 浅克隆边界的外部父节点不在本地对象库时保留为 external parent 即可。
                    continue;
                }
            };
            let time = commit.time().map(|t| t.seconds).unwrap_or(0);
            let parents: Vec<gix::ObjectId> = commit.parent_ids().map(|p| p.detach()).collect();
            if let Some(&first_parent) = parents.first() {
                if !raw.id_to_raw.contains_key(&first_parent) {
                    stack.push((first_parent, false));
                }
            }
            let raw_idx = raw.oids.len();
            raw.id_to_raw.insert(id, raw_idx);
            raw.oids.push(id);
            raw.times.push(time);
            raw.parents.push(Vec::new());
            full_parents.push(parents);
        }
        // 第一父始终保留；第 2+ 父仅当也在主线集合内时保留其合并边，折叠外部支线。
        for (raw_idx, parents) in full_parents.into_iter().enumerate() {
            raw.parents[raw_idx] = parents
                .into_iter()
                .enumerate()
                .filter(|(slot, parent_id)| *slot == 0 || raw.id_to_raw.contains_key(parent_id))
                .map(|(_, parent_id)| parent_id)
                .collect();
        }
        Ok(raw)
    })
}

fn build_with_collector(
    repo: &gix::Repository,
    tips: &[Oid],
    view_key: &str,
    generation: u64,
    cache_dir: Option<&Path>,
    collect: impl FnOnce(&[gix::hash::ObjectId]) -> Result<RawGraph>,
) -> Result<GraphIndex> {
    let cache_path = cache_dir.map(|dir| cache_file_path(dir, repo, view_key, generation));
    if let Some(path) = &cache_path {
        if let Some(index) = load_cache(path, view_key, generation) {
            return Ok(index);
        }
    }

    let gix_tips: Vec<gix::hash::ObjectId> =
        tips.iter().map(to_gix_oid).collect::<Result<Vec<_>>>()?;
    if gix_tips.is_empty() {
        return Ok(build_empty(view_key, generation));
    }
    let raw = collect(&gix_tips)?;

    let sorted_raw = topo_order(&raw);
    let index = assemble_index(&raw, &sorted_raw, view_key, generation);
    if let Some(path) = cache_path.as_deref() {
        if write_cache(path, &index).is_ok() {
            if let Some(dir) = path.parent() {
                prune_cache(dir);
            }
        }
    }
    Ok(index)
}

fn build_empty(view_key: &str, generation: u64) -> GraphIndex {
    GraphIndex {
        view_key: view_key.to_owned(),
        generation,
        order: Vec::new(),
        parent_offsets: vec![0],
        parent_indices: Vec::new(),
        external_parents: HashMap::new(),
        positions: HashMap::new(),
    }
}

/// Kahn 拓扑排序：只有所有已知子提交都输出后，父提交才入堆。
/// 同一时刻可输出的提交按提交时间从新到旧排列，OID 升序兜底，保证结果稳定。
fn topo_order(raw: &RawGraph) -> Vec<usize> {
    let n = raw.oids.len();
    let mut child_counts = vec![0usize; n];
    for parents in &raw.parents {
        for parent_id in parents {
            if let Some(&p_idx) = raw.id_to_raw.get(parent_id) {
                child_counts[p_idx] += 1;
            }
        }
    }

    let mut heap = BinaryHeap::new();
    for (raw_idx, &count) in child_counts.iter().enumerate() {
        if count == 0 {
            heap.push(HeapItem {
                time: raw.times[raw_idx],
                raw_idx,
                oid: raw.oids[raw_idx],
            });
        }
    }

    let mut sorted = Vec::with_capacity(n);
    let mut visited = vec![false; n];
    while let Some(item) = heap.pop() {
        let idx = item.raw_idx;
        if visited[idx] {
            continue;
        }
        visited[idx] = true;
        for parent_id in &raw.parents[idx] {
            if let Some(&p_idx) = raw.id_to_raw.get(parent_id) {
                if child_counts[p_idx] > 0 {
                    child_counts[p_idx] -= 1;
                }
                if child_counts[p_idx] == 0 && !visited[p_idx] {
                    heap.push(HeapItem {
                        time: raw.times[p_idx],
                        raw_idx: p_idx,
                        oid: raw.oids[p_idx],
                    });
                }
            }
        }
        sorted.push(idx);
    }

    // 防御：图不应有环；若有异常数据，剩余节点按时间追加，避免静默丢失。
    if sorted.len() != n {
        let mut rest: Vec<usize> = (0..n).filter(|&idx| !visited[idx]).collect();
        rest.sort_by(|&a, &b| {
            raw.times[b]
                .cmp(&raw.times[a])
                .then_with(|| raw.oids[a].cmp(&raw.oids[b]))
        });
        sorted.extend(rest);
    }
    sorted
}

fn assemble_index(
    raw: &RawGraph,
    sorted_raw: &[usize],
    view_key: &str,
    generation: u64,
) -> GraphIndex {
    let n = sorted_raw.len();
    let mut raw_to_order = vec![0u32; raw.oids.len()];
    for (order_idx, &raw_idx) in sorted_raw.iter().enumerate() {
        raw_to_order[raw_idx] = order_idx as u32;
    }

    let mut order = Vec::with_capacity(n);
    let mut positions = HashMap::with_capacity(n);
    let mut parent_offsets = Vec::with_capacity(n + 1);
    let mut parent_indices = Vec::with_capacity(n);
    let mut external_parents = HashMap::new();

    parent_offsets.push(0);
    for (order_idx, &raw_idx) in sorted_raw.iter().enumerate() {
        let oid = crate::util::oid_from_gix(&raw.oids[raw_idx]);
        positions.insert(oid.clone(), order_idx);
        order.push(oid);
        for (slot, parent_id) in raw.parents[raw_idx].iter().enumerate() {
            if let Some(&p_raw) = raw.id_to_raw.get(parent_id) {
                parent_indices.push(raw_to_order[p_raw]);
            } else {
                parent_indices.push(EXTERNAL_PARENT);
                external_parents.insert(
                    (order_idx as u32, slot as u32),
                    crate::util::oid_from_gix(parent_id),
                );
            }
        }
        parent_offsets.push(parent_indices.len() as u32);
    }

    GraphIndex {
        view_key: view_key.to_owned(),
        generation,
        order,
        parent_offsets,
        parent_indices,
        external_parents,
        positions,
    }
}

pub fn to_gix_oid(oid: &Oid) -> Result<gix::hash::ObjectId> {
    gix::hash::ObjectId::from_hex(oid.as_str().as_bytes()).map_err(|e| {
        UserVisibleError::new(ErrorCode::Internal, "OID 无法转换为 gix 对象 ID")
            .with_key("errors.readOidConvertFailed")
            .with_detail(e.to_string())
    })
}

fn cache_file_path(dir: &Path, repo: &gix::Repository, view_key: &str, generation: u64) -> PathBuf {
    let mut hasher = Sha256::new();
    hasher.update(repo.git_dir().to_string_lossy().as_bytes());
    hasher.update(b"|");
    hasher.update(view_key.as_bytes());
    hasher.update(b"|");
    hasher.update(generation.to_le_bytes());
    let digest = hasher.finalize();
    dir.join(format!("{}.idx", hex_encode(&digest)))
}

fn load_cache(path: &Path, view_key: &str, generation: u64) -> Option<GraphIndex> {
    let bytes = std::fs::read(path).ok()?;
    decode_cache(&bytes, view_key, generation)
}

fn write_cache(path: &Path, index: &GraphIndex) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let bytes = encode_cache(index);
    let tmp = path.with_extension("idx.tmp");
    std::fs::write(&tmp, &bytes)?;
    std::fs::rename(tmp, path)?;
    Ok(())
}

/// 缓存目录按「每仓 × 每视图 × 每代际」一文件，仓库与提交历史增长后必须淘汰，
/// 否则会无限堆积。只在新文件落盘后执行，失败静默（缓存可再生成）。
fn prune_cache(dir: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut files: Vec<(std::time::SystemTime, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        match path.extension().and_then(|ext| ext.to_str()) {
            Some("idx") => {
                if let Ok(modified) = entry.metadata().and_then(|meta| meta.modified()) {
                    files.push((modified, path));
                }
            }
            // 升级到二进制缓存后清理旧版 JSON 缓存文件。
            Some("json") => {
                let _ = std::fs::remove_file(path);
            }
            _ => {}
        }
    }
    if files.len() <= CACHE_KEEP_FILES {
        return;
    }
    files.sort_by_key(|a| std::cmp::Reverse(a.0));
    for (_, path) in files.into_iter().skip(CACHE_KEEP_FILES) {
        let _ = std::fs::remove_file(path);
    }
}

fn internal(message: &str, err: impl std::fmt::Display) -> UserVisibleError {
    UserVisibleError::new(ErrorCode::Internal, message).with_detail(err.to_string())
}
