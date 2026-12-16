# ADR 0042：文件历史与 Blame 跟随重命名

- 状态：已接受（2026-12-16 实现）
- 日期：2026-12-16
- 影响范围：`git-core`（`cursor` 可选 `path` 载荷、`FileHistoryEntryDto.path`）、`git-read`（`read/file_history.rs`、`read/file_blame.rs`、新增 `read/rename.rs`）、前端契约 `src/shared/types.ts` / `src/shared/historyTypes.ts`、历史对话框列表、`docs/03`、`docs/05`、ADR-0031
- 触发依据：ADR-0031 首版把 `old_path` 预留给后续 follow；本任务补上单文件历史与 Blame 的跨重命名连续追踪

## 1. 背景

ADR-0031 的单文件历史只比较「请求路径」在第一父与提交之间的树条目 OID，Blame 也只沿第一父链用同一路径回溯。文件一旦重命名：

- 新路径历史从重命名提交开始，旧路径历史在旧路径一侧显示为 `Deleted`；
- Blame 在重命名提交处截断，更早的行全部归到重命名提交（或边界提交）；
- `FileHistoryEntryDto.old_path` 恒为 `None`。

`git-read` 仍受只读静态审计约束：不能调用 `git log --follow` / `git blame` 子进程，也不能引入写盘。因此跟随逻辑必须在纯 gix 内实现。

## 2. 决策

### 2.1 重命名识别：同 blob 精确匹配

新增 `crates/git-read/src/read/rename.rs`：

1. 仅当目标路径相对第一父为 **Added**（父无、当前有）时尝试识别；
2. 取当前提交在目标路径的条目，要求是普通 blob（排除子树与 gitlink）；
3. 深度优先扫描父提交树，找**同一 blob OID** 且在当前提交树中已不存在的路径；
4. 命中即视为 `Renamed`，`old_path` 为该旧路径；未命中保持 `Added`。

选择理由：

- blob OID 比较不需要读取 blob 内容，成本与树条目数线性相关，且不受编码/二进制影响；
- 「旧路径在同一次提交中被删除」是重命名的必要条件，因此不会把「保留旧文件的新增副本」误判为重命名（复制不跟随）；
- 纯 gix，无子进程、无写盘，符合 `git-read` 只读审计。

**未实现内容相似度近似**：重命名同时修改内容（blob OID 不同）不会被跟随，按「删除旧路径 + 新增新路径」安全降级。这样做的代价是部分真实重命名仍会断链，但避免了「引入 `similar` 相似度启发式 → 大文件/大仓库排序与阈值误判」的性能与正确性风险；ADR-0031 已把相似度方案列为高成本备选。

**预算**：父树扫描按树条目计数，单次历史请求与单次 Blame 各 50,000 条上限（`MAX_RENAME_SCAN_ENTRIES`）。预算耗尽后不再尝试识别，退回 `Added` / 当前提交归属；不会因为病态历史无限扫描。重命名切换后的继续回溯复用原有的提交扫描预算（历史 `MAX_SCAN = 20_000`、Blame `MAX_BLAME_COMMITS = 4096`）。

**合并提交**：仍只与第一父比较，与 ADR-0031 及 `CommitDetailDto` 的 `MergeFirstParent` 语义一致。合并结果相对第一父表现为重命名时，合并提交本身会作为 `Renamed` 条目出现；侧支上的同一次重命名可能再出现一次，这是第一父视角下的既有重复，不在本次修正。

### 2.2 单文件历史

- `PathLookupCache` 从「固定路径」改为按「树 OID + 子项名」缓存，可在重命名后切换路径继续复用已解析的树；
- 扫描期间维护 `tracked_path`：发出 `Renamed` 条目后立即切换为 `old_path`，更早的提交从旧路径继续判定；
- `FileHistoryEntryDto` 新增 `path`：该条目对应提交中的文件路径。重命名之前（更早）的条目因此可能是旧路径，前端 diff 必须按条目路径读取；
- `old_path` 只在发生重命名的条目上填充，`status = Renamed`；根提交与普通改动保持 `None` / `Added` / `Modified` / `Deleted` / `TypeChanged`。

### 2.3 分页游标携带跟踪路径

`CursorData` 增加可选 `path`（`#[serde(default, skip_serializing_if = "Option::is_none")]`），新增 `encode_cursor_with_path`：

- 历史游标编码时，若当前跟踪路径已不同于请求路径，写入 `path`；
- 翻页校验 generation / view_key / after 后，把游标路径归一化并作为下一页的起始跟踪路径；
- 路径未因重命名变化时不写该字段，旧游标（无 `path`）仍按请求路径继续，保持向后兼容；
- offset 仍不出现在游标中，路径不改变 cursor 的不透明性。

这样 `limit=1` 或跨多页时，重命名条目之后的页仍从正确的旧路径回溯，不会只在第一页生效。

### 2.4 Blame 跨重命名

`read_file_blame` 的回溯循环增加一条分支：当第一父中不存在当前跟踪路径时，调用同一 `detect_rename_source`：

- 精确命中（同 blob OID）→ 把跟踪路径切换为旧路径、当前提交上移到父提交，**待定行号保持不变**（内容相同，无需 diff），继续回溯；
- 未命中或预算耗尽 → 剩余待定行归到当前提交并结束，与原先「父提交没有该路径」的安全降级一致。

纯重命名提交因此不会独占任何行；旧路径上的早期提交仍能正确获得归属。Blame DTO 不需要新增字段：`path` 仍是请求路径，`lines[].oid` 的展示契约不变。

## 3. 备选方案（未采纳）

| 方案 | 不采纳原因 |
|---|---|
| `git log --follow` / `git blame -M -C` 子进程 | `git-read` 只读静态审计禁止子进程，且违反「Git 知识各归一处」 |
| 内容相似度启发式（`similar` + 阈值） | 需要读两侧 blob、处理大文件与多候选排序，误判与性能边界都更复杂；先交付可验证的精确跟随 |
| 全树 diff 后再匹配 rename | 每次 Added 都遍历整棵父树与当前树，成本高于「按目标 blob 找候选」 |
| 前端自行按 `old_path` 推导各条目路径 | 把 Git 语义复制到 UI，且翻页/跳过无关提交时容易错位；由 DTO 直接给出 `path` 更稳 |
| 把跟踪路径塞进 `view_key` | 会污染图谱视图键并影响缓存命中；cursor 增加独立字段更清晰 |

## 4. 后果

- 纯 gix、无新依赖；`git-read/src` 未新增 `fs::write` / `remove` 或 `Command::new`。
- 新增一次父树扫描只发生在「目标路径 Added」时，正常单文件历史中次数很少；预算兜底避免最坏情况失控。
- 前端历史列表在重命名条目显示本地化「由 … 重命名」，并按条目自身 `path` 读取 diff；旧条目不再因请求路径不存在而报错。
- 已知限制：只跟随内容完全相同的精确重命名；重命名同时改内容、复制、跨合并侧支（非第一父）的重命名不跟随；合并提交可能重复出现重命名条目；预算耗尽后退回新增语义。

## 5. 验收

1. 单文件重命名后，新路径历史连续，重命名条目 `status = renamed`、`old_path` 正确，更早条目的 `path` 切为旧路径。
2. `limit = 1` 连续翻页时重命名前后结果与一次读全一致，游标不暴露 offset。
3. 重命名链 A→B→C 逐级给出 `old_path`。
4. 删除路径 + 无关新增不会被识别为重命名；删除本身仍显示 `Deleted`。
5. Blame 跨精确重命名保持逐行归属，纯重命名提交不占行；重命名同时改内容时安全降级。
6. 合并不引入伪改动；`cargo fmt --check`、`cargo clippy -D warnings`、`v2_readonly` 静态审计通过。
