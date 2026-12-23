//! GitReadModule：仓库状态、分页图谱、commit 详情与对比。
//!
//! 只读路径完全基于 gix；cursor 为不透明 continuation token，内部只记录最后一条 OID。
//! 每次返回都携带 generation，前端据此丢弃过期响应。

mod compare;
mod compare_equiv;
mod conflict;
mod detail;
mod export;
mod file_blame;
mod file_history;
mod graph;
mod message;
mod probe;
mod reflog;
mod refs;
mod rename;
mod signature;
mod stash;
mod upstream;
mod worktree_compare;

pub use export::{TreeExport, TreeSink};
pub use reflog::{DEFAULT_REFLOG_LIMIT, MAX_REFLOG_LIMIT};
pub use worktree_compare::{is_worktree_ref, WORKTREE_REF};

use std::collections::HashMap;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use git_core::{
    interruption_dto, ErrorCode, HeadDto, ObjectFormat, Oid, RefDto, RepoStateDto, Result,
    UserVisibleError, WarningDto, MARKERS,
};
use graph_layout::GraphLayoutModule;
use parking_lot::Mutex;
use sha2::{Digest, Sha256};

use crate::index;
use crate::util::{find_commit, gix_oid, lossy, oid_from_gix, oid_from_id};

pub use probe::detect_git_version;

pub(crate) use refs::{commit_summary, read_head, read_refs, RefBadges};

pub const DEFAULT_PAGE_LIMIT: usize = 200;
pub const MAX_PAGE_LIMIT: usize = 500;
pub const MINIMUM_GIT_VERSION: &str = "2.30.0";

pub struct GitReadModule {
    /// 打开时传入的原始路径，供 gix 重新打开仓库使用。
    pub(crate) requested_path: PathBuf,
    pub(crate) repo_root: PathBuf,
    pub(crate) git_dir: PathBuf,
    pub(crate) common_dir: PathBuf,
    pub(crate) object_format: ObjectFormat,
    pub(crate) cache_dir: Option<PathBuf>,
    pub(crate) git_version: Option<String>,
    pub(crate) git_version_supported: bool,
    pub(crate) layout: Mutex<LayoutCache>,
    /// 引用快照缓存（代际 → HEAD/refs/徽章）：同一代际内所有读取共享一次解析，
    /// upstream ahead/behind 的逐分支 merge-base 只算一次。
    pub(crate) refs_cache: Mutex<Option<(u64, Arc<RefsSnapshot>)>>,
    /// 图谱拓扑索引缓存（代际 + view_key）：首页、翻页、搜索与文件历史同代际内零 I/O 复用。
    pub(crate) index_cache: Mutex<Option<Arc<crate::index::GraphIndex>>>,
    /// 文件历史子图索引缓存：与主图谱 `index_cache` 隔离，避免查看非 HEAD 提交文件历史时驱逐主图谱缓存。
    pub(crate) history_index_cache: Mutex<Option<Arc<crate::index::GraphIndex>>>,
    pub(crate) searches: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

/// 外部 diff 工具需要的两侧文件内容；缺失一侧为空字节。
pub struct FileSides {
    pub old: Vec<u8>,
    pub new: Vec<u8>,
}

#[derive(Default)]
pub(crate) struct LayoutCache {
    pub(crate) view_key: Option<String>,
    pub(crate) generation: u64,
    pub(crate) layout: GraphLayoutModule,
}

/// 单代际的引用快照：HEAD、引用列表与提交徽章索引。
pub(crate) struct RefsSnapshot {
    pub(crate) head: HeadDto,
    pub(crate) refs: Vec<RefDto>,
    pub(crate) badges: RefBadges,
}

impl GitReadModule {
    /// 打开仓库（工作区、bare 或 linked worktree）。
    pub fn open(path: &Path, cache_dir: Option<PathBuf>) -> Result<Self> {
        let repo = gix::discover(path).map_err(|e| {
            UserVisibleError::new(ErrorCode::NotARepository, "无法打开 Git 仓库")
                .with_key("errors.readRepositoryOpenFailed")
                .with_detail(e.to_string())
        })?;
        let object_format = match repo.object_hash() {
            gix::hash::Kind::Sha1 => ObjectFormat::Sha1,
            gix::hash::Kind::Sha256 => ObjectFormat::Sha256,
            // Kind 为 non_exhaustive：出现未知哈希类型时不做猜测，直接拒绝。
            other => {
                return Err(UserVisibleError::new(
                    ErrorCode::UnsupportedObjectFormat,
                    "仓库使用了暂不支持的哈希算法",
                )
                .with_key("errors.readUnsupportedHashAlgorithm")
                .with_detail(format!("object hash: {other:?}")));
            }
        };
        let git_dir = repo.git_dir().to_path_buf();
        let common_dir = repo.common_dir().to_path_buf();
        let repo_root = repo
            .workdir()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| git_dir.clone());
        let (git_version, git_version_supported) = detect_git_version();
        Ok(Self {
            requested_path: path.to_path_buf(),
            repo_root,
            git_dir,
            common_dir,
            object_format,
            cache_dir,
            git_version,
            git_version_supported,
            layout: Mutex::new(LayoutCache::default()),
            refs_cache: Mutex::new(None),
            index_cache: Mutex::new(None),
            history_index_cache: Mutex::new(None),
            searches: Mutex::new(HashMap::new()),
        })
    }

    /// 工作区根目录；bare 仓库没有工作区时回退到 git 目录。
    pub fn path(&self) -> &Path {
        &self.repo_root
    }

    /// per-worktree Git 目录（linked worktree 下独立于共享目录）。
    pub fn git_dir(&self) -> &Path {
        &self.git_dir
    }

    /// 共享 Git 目录：主 worktree 的 `.git`，linked worktree 共享 refs/objects。
    pub fn common_dir(&self) -> &Path {
        &self.common_dir
    }

    pub fn object_format(&self) -> ObjectFormat {
        self.object_format
    }

    pub(crate) fn repo(&self) -> Result<gix::Repository> {
        gix::open(&self.requested_path).map_err(|e| {
            UserVisibleError::new(ErrorCode::RepositoryNotFound, "仓库已不可用")
                .with_key("errors.readRepositoryUnavailable")
                .with_detail(e.to_string())
        })
    }

    /// 读取仓库状态：HEAD、refs、对象格式、中断态与提示。
    pub fn state(&self) -> Result<RepoStateDto> {
        let repo = self.repo()?;
        let generation = self.fingerprint(&repo)?;
        // 顺带填充引用快照缓存：打开/切换仓库后的首页图谱无需再解析一遍 refs。
        let snapshot = self.refs_snapshot(&repo, generation)?;
        let warnings = self.warnings(&repo);
        Ok(RepoStateDto {
            path: self.repo_root.to_string_lossy().into_owned(),
            object_format: self.object_format,
            head: snapshot.head.clone(),
            refs: snapshot.refs.clone(),
            generation,
            is_bare: repo.is_bare(),
            is_linked_worktree: self.git_dir != self.common_dir,
            is_shallow: self.git_dir.join("shallow").exists(),
            interruption: interruption_dto(&self.git_dir, Vec::new()),
            git_version: self.git_version.clone(),
            git_version_supported: self.git_version_supported,
            minimum_git_version: MINIMUM_GIT_VERSION.to_owned(),
            warnings,
        })
    }

    /// 某代际的引用快照：按代际缓存，代际变化后自然失效。
    pub(crate) fn refs_snapshot(
        &self,
        repo: &gix::Repository,
        generation: u64,
    ) -> Result<Arc<RefsSnapshot>> {
        let mut cache = self.refs_cache.lock();
        if let Some((cached, snapshot)) = cache.as_ref() {
            if *cached == generation {
                return Ok(Arc::clone(snapshot));
            }
        }
        let head = read_head(repo)?;
        let (refs, badges) = read_refs(repo, &head)?;
        let snapshot = Arc::new(RefsSnapshot { head, refs, badges });
        *cache = Some((generation, Arc::clone(&snapshot)));
        Ok(snapshot)
    }

    /// 当前仓库的 generation 指纹。refs、HEAD、对象格式、分支上游配置或中断态变化都会递增语义。
    pub fn current_generation(&self) -> Result<u64> {
        let repo = self.repo()?;
        self.fingerprint(&repo)
    }

    pub(crate) fn fingerprint(&self, repo: &gix::Repository) -> Result<u64> {
        let mut parts: Vec<String> = Vec::new();
        parts.push(format!("path:{}", self.repo_root.to_string_lossy()));
        parts.push(format!("format:{}", self.object_format.as_str()));
        let head = repo.head().map_err(gix_error)?;
        if head.is_unborn() {
            parts.push("head:unborn".to_owned());
        } else if let Some(name) = head.referent_name() {
            parts.push(format!("head:{}", lossy(name.as_bstr())));
        } else {
            parts.push("head:detached".to_owned());
        }
        if let Ok(id) = repo.head_id() {
            parts.push(format!("head_oid:{}", id.detach()));
        }
        for reference in repo
            .references()
            .map_err(gix_error)?
            .all()
            .map_err(gix_error)?
        {
            let reference = reference.map_err(gix_error)?;
            let name = lossy(reference.name().as_bstr());
            let target = match reference.target() {
                gix::refs::TargetRef::Object(id) => id.to_string(),
                gix::refs::TargetRef::Symbolic(name) => lossy(name.as_bstr()),
            };
            parts.push(format!("ref:{name}={target}"));
        }
        for (marker, _) in MARKERS {
            if self.git_dir.join(marker).exists() {
                parts.push(format!("marker:{marker}"));
            }
        }
        parts.extend(upstream::config_fingerprint_parts(repo));
        parts.sort();
        let mut hasher = Sha256::new();
        for part in parts {
            hasher.update(part.as_bytes());
            hasher.update(b"\n");
        }
        let digest = hasher.finalize();
        let mut bytes = [0u8; 8];
        bytes.copy_from_slice(&digest[..8]);
        Ok(u64::from_le_bytes(bytes))
    }

    pub(crate) fn build_index(
        &self,
        repo: &gix::Repository,
        scope: &git_core::GraphScope,
        view_key: &str,
        generation: u64,
    ) -> Result<Arc<crate::index::GraphIndex>> {
        self.build_index_with_mode(repo, scope, view_key, generation, false)
    }

    pub(crate) fn build_index_with_mode(
        &self,
        repo: &gix::Repository,
        scope: &git_core::GraphScope,
        view_key: &str,
        generation: u64,
        first_parent: bool,
    ) -> Result<Arc<crate::index::GraphIndex>> {
        {
            let cache = self.index_cache.lock();
            if let Some(cached) = cache.as_ref() {
                if cached.generation == generation && cached.view_key == view_key {
                    return Ok(Arc::clone(cached));
                }
            }
        }
        let snapshot = self.refs_snapshot(repo, generation)?;
        let tips = graph::scope_tips(repo, scope, &snapshot)?;
        let cache_dir = self.cache_dir.as_deref();
        let built = Arc::new(if first_parent {
            index::build_first_parent(repo, &tips, view_key, generation, cache_dir)?
        } else {
            index::build(repo, &tips, view_key, generation, cache_dir)?
        });
        *self.index_cache.lock() = Some(Arc::clone(&built));
        Ok(built)
    }

    fn warnings(&self, repo: &gix::Repository) -> Vec<WarningDto> {
        let mut warnings = Vec::new();
        if self.object_format == ObjectFormat::Sha256 {
            warnings.push(WarningDto::new(
                "sha256_repository",
                "该仓库使用 SHA-256 对象格式；请确认所有 Git 工具版本支持",
            ));
        }
        if self.git_dir.join("shallow").exists() {
            warnings.push(WarningDto::new(
                "shallow_repository",
                "浅克隆仓库：仅显示已经取回的提交历史",
            ));
        }
        if self.git_version.is_none() {
            warnings.push(WarningDto::new(
                "git_missing",
                "未检测到系统 Git，写操作不可用；只读功能不受影响",
            ));
        } else if !self.git_version_supported {
            warnings.push(
                WarningDto::new(
                    "git_version_too_old",
                    format!("系统 Git 版本低于 {MINIMUM_GIT_VERSION}，写操作已禁用，请升级 Git"),
                )
                .with_arg("minimum", MINIMUM_GIT_VERSION),
            );
        }
        if repo.is_bare() {
            warnings.push(WarningDto::new(
                "bare_repository",
                "裸仓库：工作区相关写操作不可用",
            ));
        }
        warnings
    }
}

fn gix_error(err: impl std::fmt::Display) -> UserVisibleError {
    UserVisibleError::new(ErrorCode::Internal, "读取 Git 数据失败")
        .with_key("errors.readGitDataFailed")
        .with_detail(err.to_string())
}

pub(crate) fn tree_oid_of_commit(repo: &gix::Repository, oid: &Oid) -> Result<Oid> {
    let commit = find_commit(repo, oid)?;
    tree_oid_of_object(&commit)
}

pub(crate) fn tree_oid_of_object(commit: &gix::Commit<'_>) -> Result<Oid> {
    let id = commit.tree_id().map_err(gix_error)?;
    Ok(oid_from_id(&id))
}

pub(crate) fn reachable_set(repo: &gix::Repository, oid: &Oid) -> Result<HashSet<Oid>> {
    let mut set = HashSet::new();
    let walk = repo
        .rev_walk([gix_oid(oid)?])
        .sorting(gix::revision::walk::Sorting::BreadthFirst)
        .all()
        .map_err(gix_error)?;
    for info in walk {
        let info = info.map_err(gix_error)?;
        set.insert(oid_from_gix(&info.id));
    }
    Ok(set)
}
