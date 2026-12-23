# ADR-0048：应用内文件冲突三方合并器

- 状态：已接受（实现中）
- 日期：2026-12-23
- 影响范围：`crates/git-core/src/dto/conflict.rs`、`crates/git-read/src/read/conflict.rs`、`crates/git-write/src/conflict/`（新增 `save.rs`）、`src-tauri/src/app/commands/conflict.rs`、`src/features/conflicts/`、`src/features/staging/ConflictFilesSection.tsx`、`src/shared/{conflictTypes,ipc}.ts`、i18n 与样式
- 触发依据：`docs/16-文件冲突解决PRD与技术方案.md` 与 `GitDock文件冲突解决-PRD-20261223.md`（v1.1，含 ADR-0033 的落地衔接）

## 1. 背景与既有基础

仓库已通过 ADR-0033 提供轻量冲突辅助（`resolve_conflict_ours` / `resolve_conflict_theirs` / `mark_conflict_resolved`，走 `validate_write` / `execute_write` + Gate）和暂存区 `InterruptionReadySection` 继续/中止中断操作入口，但未合并索引的 **stage 1/2/3 三方内容读取** 与 **逐块合并结果写回** 尚不存在。

本 ADR 在不改变 crate 依赖方向（`git-core` ← `git-read` / `git-write` ← `src-tauri`）的前提下补齐三方合并闭环，并复用 ADR-0033 的标记已解决与继续操作能力。

## 2. 决策

### 2.1 契约（`git-core`，serde 默认 snake_case）

`crates/git-core/src/dto/conflict.rs`：

- `ConflictKind`：`text` | `binary` | `add_add` | `delete_modify` | `rename` | `type_change` | `other`。**只有 `text` 进入内嵌三方合并器**，其余进入文件级冲突处理视图。
- `ConflictContentDto`：`text` / `encoding`（`utf-8` / `utf-16le` / `utf-16be` / `binary`）/ `line_ending`（`lf` / `crlf` / `mixed`）/ `size_bytes` / `lossless_utf8`。
  - `lossless_utf8 = false`（UTF-16 或混合换行）时**允许编辑**，前端保存前弹二次确认（提示编码/换行将改变），确认后以 UTF-8 + 当前文本换行写回；UTF-8 + 统一换行才为 `true`。
- `ConflictFileSummaryDto`：`path` / `kind` / `stage_base` / `stage_ours` / `stage_theirs` / `size_bytes`（不含文本内容）。
- `ConflictSessionDto`：`generation` / `kinds: Vec<InterruptionKind>` / `ours_ref` / `theirs_ref`（分支名或短 OID，可空）/ `files`（按 `path` 排序）。
- `ConflictFileDto`：`path` / `kind` / `base?` / `ours?` / `theirs?` / `worktree?` / `version_token`。
  - 缺失阶段一律为 `None`（新增/删除冲突不伪造空 blob）。
- `ConflictSaveRequestDto`：`{ path, content, version_token }`。

`version_token` 由 `git_core::compute_conflict_version_token(stages: &[(u8, String, u32)], worktree_bytes: Option<&[u8]>) -> String` 单一纯函数计算（stage 序号排序后拼 `s{stage}:{mode:o}:{oid}\n` + 工作区字节 sha256，整体再 sha256 hex）。`git-read` 生成、`git-write` 复核，禁止各自另拼格式。

### 2.2 Command seam（4 个新 command，IPC 65 → 69；`WriteKind` 保持 50 项不变）

1. `list_conflicts(repo_id: Option<RepoId>) -> ConflictSessionDto`：只读，装配 `GitReadModule` 读取结果并覆写 `generation` 为会话当前代际。
2. `read_conflict_file(path, repo_id: Option<RepoId>) -> ConflictFileDto`：只读，校验 `path` 属于当前冲突列表后返回三方与工作区内容。
3. `save_conflict_resolution(request: ConflictSaveRequestDto, repo_id: Option<RepoId>) -> WriteOutcomeDto`：调用 `GitWriteModule::save_conflict_resolution`。
4. `open_conflict_file(path, repo_id: Option<RepoId>)`：经 `platform::resolve_in_repo` 限制为仓库内已存在相对路径后调 `platform::open_file`（系统默认应用打开；参数数组不经 shell）。文件管理器定位复用既有 `reveal_in_file_manager`。

不新增 `WriteKind` 的原因：保存结果写的是工作区文件而非 git 子命令，若塞进 `WriteRequest` 会污染 10 处既有请求构造器且改变 `WriteKind` 统计基线；改为 `git-write` 模块内的专用入口方法，同样收敛在 `git-write` 白名单 + Gate + 写锁内。前端不通过此接口获得任意文件写入能力。

### 2.3 `git-write::save_conflict_resolution` Gate 规则与执行

进入时先用 `self.write_lock.try_lock()`（与 `execute.rs` 一致，不阻塞在共享互斥锁内做长等待），依次校验：

| 顺序 | 失败 `WriteOutcomeDto.key`（`status = Rejected`） | 条件 |
|---|---|---|
| 1 | `errors.conflictSaveBusy` | 写锁已被占用 |
| 2 | `errors.conflictSavePathInvalid`（args `path`） | bare 仓库、`path` 不安全（`safe_rel_path` 拒绝绝对/盘符/`..`/反斜杠/控制字符/`-` 前缀/`.git` 首段）、或 `path` 不在实时 `status_detail().summary.conflicted_files` 内 |
| 3 | `errors.conflictSaveTooLarge`（args `path`） | `content` 字节长度 > 32 MiB（后端硬上限防内存滥用；前端另有 5000 块降级） |
| 4 | `errors.conflictSaveVersionMismatch`（args `path`） | 重算当前 `(stage, oid, mode)` 与工作区字节的 `compute_conflict_version_token` 与 `request.version_token` 不等（外部改写或阶段变化） |
| 5 | `errors.conflictSaveWriteFailed`（args `path`） | 磁盘写入失败 |

写入方式：同目录临时文件（`format!(".{name}.gitdock-merge-{}.tmp", process::id())`）写全字节并 flush 后 `std::fs::rename` 覆盖目标（Rust std 在 Windows 使用 `MoveFileExW(REPLACE_EXISTING)`），目标文件原本不存在（删除/修改冲突一方被删）时直接创建；写失败尽力清理临时文件，绝不留下半截目标文件。

成功后 `WriteOutcomeDto`：`status = Succeeded`、`key = "errors.saveConflictResolutionDone"`、`args.path`、从最新状态填入 `conflict_files`（该路径仍在其中，因为**保存不自动 stage**），返回 `generation` 由 `src-tauri` command 覆写记录刷新。绝不自动 `git add`、绝不自动 `continue`。

### 2.4 标记已解决与「已解决」判定（衔接 ADR-0033）

「标记为已解决」**不新增接口**，前端直接复用：

1. `ipc.validateWrite({ kind: "mark_conflict_resolved", path })` → `report.warnings` 中 `conflict_markers_present` 需用户二次确认（与 `ConflictResolveDialog` 同一规则）；`!report.ok` 展示 `issues`。
2. `ipc.executeWrite({ kind: "mark_conflict_resolved", path })` → `status === "succeeded"` 后，**以最新 `ipc.listConflicts()` / `ipc.stagingStatus()` 中该 `path` 已不再为 conflicted 作为「已解决」唯一判据**。

文件五态（前端纯派生，对应 PRD）：
- `resolved` 已解决：外部 `git add` 或应用内标记复核后，路径从最新冲突列表消失（保留在列表的「已解决」分组或从待解决计数剔除并提示）。
- `unresolved` 未解决：未处理块 > 0 且未保存改动为初始状态。
- `dirty` 已编辑未保存：结果区被修改（块操作或手输）且未保存。
- `saved` 已保存，待标记解决：保存接口成功且当前结果文本与磁盘一致（`resultText === savedResultText`），此后 Git 索引仍冲突。
- `external` 不可内嵌处理：`kind !== "text"` 的摘要项，走文件级冲突视图。

### 2.5 `git-read` 三方读取与分类（只读审计约束）

- 严禁在 `crates/git-read/src/` 新增 `std::fs::write` / `remove` 或 `Command::new`（受 `v2_readonly_static_audit` 审计）；索引与 blob 一律经 `gix`（`repo.index_or_empty()?` / `open_index()`、`entry.stage()`、`entry.id`、`repo.find_object(oid)?.into_blob()`），工作区用只读 `std::fs::read`，`git_dir` 用 `self.git_dir()`（per-worktree 目录，兼容 linked worktree）。
- `kind` 判定优先级：gitlink 模式 / symlink 模式 → `type_change` 或 `other`；任一阶段含 NUL 或解码非文本 → `binary`；缺 `base` 且两侧存在 → `add_add`；缺 `ours` 或 `theirs`（且 `base` 存在）→ `delete_modify`；其余三方齐全文本 → `text`；无法归类的非标准模式 → `other`。
- `version_token` 使用 `git_core::compute_conflict_version_token`。
- 单阶段读取上限：> 8 MiB 返回 `errors.conflictFileTooLarge`（`args.path`），含 NUL 直接判 `binary` 不转 UTF-8。

### 2.6 前端差异块与交互边界

- 纯函数算法放 `src/features/conflicts/mergeBlocks.ts`（`node --test` 可直接 `import` 的纯类型语法，禁止 TS `enum` 与参数属性）：以共同基线 `base` 分别做行级 LCS diff（`base→ours`、`base→theirs`），把互不重叠变更各自作为单边修改块保留，重叠/相邻交叠区合并为冲突块。块模型 `{ id, base, ours, theirs, kind, unresolved }`；未处理块在结果文本中保留标准 `<<<<<<< / ==== / >>>>>>>` 段（避免静默丢侧，并自然触发既有 `conflict_markers_present` Gate 提示），处理后写入所选侧文本。
- 视图：全屏工作区覆盖层（`position: fixed; inset: 0`），内部含左侧冲突文件栏（五态/过滤/上一·下一未解决）+ 右侧主区（文本合并器或文件级冲突页）+ 顶部操作语境（复用 `conflictSideLabels` 的 rebase 反转语义）+ 底部返回继续操作栏（关闭覆盖层回暂存区既有 `InterruptionReadySection` 手动继续，未解决数实时展示）。
- 文本合并器含：双栏 ours/theirs + 44px 图标操作轨（接受左/右/保留两边/接受 base/手编）、块内折叠 base、上下文行数（0/3/8/全部，默认 3 行）、字符级差异高亮（纯函数 `charDiffSegments`）、聚焦块/连续对齐切换、结果区编辑 + 撤销/重做、整体接受左/右二次确认、工具栏双按钮「保存」「保存并标记为已解决」+「标记后打开下一个」自动接力、外部修改 `version_token` 失配时停止覆盖并提示重新载入、差异块 > 5000 降级为仅手工编辑完整内容。
- 键盘：Alt+↑/↓ 块导航、Alt+←/→ 接受左/右（必须 `preventDefault` 防 WebView2 后退/前进）、Ctrl+S 保存、Ctrl+Z / Ctrl+Shift+Z（或 Ctrl+Y）撤销重做、Alt+, / Alt+. 切上/下一文件、Alt+Enter 保存并标记已解决；输入框聚焦时不触发块级快捷键。
- 集成点：只在 `src/features/staging/ConflictFilesSection.tsx` 增加「打开三方合并器」按钮与行级「内嵌处理」入口，渲染覆盖层 `ConflictWorkspace`；**不改** `StagingView.tsx` / `StagingBody.tsx` / `staging.css` / `viewsRedesign.css` / `src/assets/icons/index.tsx`（保护主工作区未提交改动）。样式放 `src/styles/conflicts.css` 并由组件内 `import "../../styles/conflicts.css"` 引入，**只消费 `uiSchemes.css` 语义令牌**（`--canvas` / `--surface` / `--surface-2` / `--overlay` / `--line` / `--line-strong` / `--text` / `--text-2` / `--text-3` / `--accent` / `--accent-ink` / `--accent-soft` / `--accent-line` / `--add` / `--add-bg` / `--del` / `--del-bg` / `--warn` / `--warn-bg` / `--lane-2` 橙 / `--lane-1` 蓝 等），图标用组件内 24×24 stroke 1.7 的 SVG 小组件（不在 `src/assets/icons/` 加文件）。ours 用蓝（`--lane-1`）系、theirs 用橙（`--lane-2`）系，均配文字标签，不以红绿 `--add`/`--del` 表达左右归属。

### 2.7 i18n 与验证

- `errors` 域新增 key 集中在基线 `locales/{zh-CN,en}/errors.ts`（已在基线就绪），新增前端文案放 `staging` 命名空间（平铺 camelCase key），保证 zh/en 同构。
- 验收：`npm run check` 全绿（含 i18n、IPC 契约、图标、行数 ≤ 600 行/新文件规划 ≤ 400、`node --test`、`cargo fmt --check`、clippy `-D warnings`、全 workspace 测试），并构建 release 后由主智能体在真实 merge / rebase 冲突仓库真机验收。
