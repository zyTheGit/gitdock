# ADR-0046：分支右键新建即切换与指定分支推送

- 状态：已采纳（2026-12-22）
- 关联：ADR-0002（dirty 切换）、ADR-0008（分支管理）、ADR-0028（首推与远程选择）、ADR-0043（安全强推）、ADR-0045（低摩擦分支操作）、`docs/03-技术架构.md`

## 背景

分支右键菜单此前存在两处体验与能力缺口：

- 「基于此分支新建分支…」只执行 `git branch <name> [<start>]`，创建后停留在原分支，用户还需再点一次「切换到此分支」；
- 推送入口只针对当前检出分支（`push` / `push_set_upstream` 均要求当前分支及其上游），右键选中其他本地分支时无法直接推送，更无法在不切换分支的情况下完成首次推送并建立上游。

## 决策

### 1. 新写操作 `create_branch_checkout`

- `WriteKind` 新增 `CreateBranchCheckout`，复用 `WriteRequest`（`branch` / `oid`），不新增请求字段；`snake_case` 契约名为 `create_branch_checkout`。
- 命令构造（`git-write/src/branch.rs`）：`git switch --no-guess -c <name> [<start-point>]`；`--no-guess` 禁止 Git 按远程同名分支猜测起点，起点只能来自请求 `oid` 或当前 HEAD。
- Gate（`branch/gate.rs`）复用 `create_branch` 的分支名、已存在、起点提交、unborn 校验，并叠加切换语义：
  - 索引存在未解决冲突 → `gate_conflicted_index_switch`；
  - 工作区 dirty 时经 `dirty_switch_context` 只在新分支起点改动路径与本地改动相交时返回 `worktree_dirty` warning 与受影响路径，由 Git 判定覆盖风险，应用不自动 stash / reset / clean；
  - 摘要 key：`errors.gateSummaryBranchCreateCheckout`（args `branch`、`oid`，无显式起点时为 `HEAD`）。
- 成功文案 key：`errors.outcomeBranchCreatedCheckout`（args `branch`）。
- 前端 `CreateBranchDialog` 增加「创建后切换到新分支」复选框：分支右键入口传入 `checkout: true` 默认勾选；提交/侧栏等其他入口默认不勾选，保持原有创建后不切换的行为，用户仍可手动勾选。

### 2. 新写操作 `push_branch`

- `WriteKind` 新增 `PushBranch`，复用 `WriteRequest`（`branch` 必填、`remote` 可选），契约名为 `push_branch`。
- 目标解析（`remote/push_branch.rs`）：
  - 校验分支名安全且本地分支存在，不要求是当前分支、也不要求 HEAD 非 detached；
  - 分支配置了上游（读取 `branch.<name>.remote` 与 `branch.<name>.merge`，仅接受 `refs/heads/*`，忽略 `.` 本地上游）时，按上游 remote 与 merge 目标推送；上游 remote 已不在配置中 → `gate_remote_unknown`；显式 `remote` 与上游不一致 → `gate_push_branch_remote_mismatch`，避免 `-u` 顺带改写上游；
  - 无上游时按 ADR-0028 的 `select_remote` 解析（显式 → `origin` → 唯一 remote），缺失/歧义/未知分别 `gate_remote_missing` / `gate_remote_ambiguous` / `gate_remote_unknown`。
- 命令构造（`remote.rs`）：`git push -u <remote> refs/heads/<branch>:refs/heads/<dest>`；显式 refspec 保证远端目标与解析结果一致，不生成 `--force`、`--force-with-lease` 或 `+refspec`。执行前经 `command_target` 重新解析并复核目标，不信任调用方状态。
- 不切换当前分支，也不触碰工作区与索引；`-u` 对无上游分支建立 `branch.<name>.remote/merge`，对已有上游的同远程同目标保持原上游。
- 成功文案 key：`errors.outcomeBranchPushed`（args `branch`、`remote`、`dest`）；非快进拒绝经 `remote/failure.rs` 归类为 `errors.outcomePushRejected`。

### 3. 前端入口

- 本地分支右键菜单（`branchMenus.ts`）对所有本地分支（含当前分支与其他分支）显示「推送分支」：
  - 有上游 → 直接执行 `push_branch`；
  - 无上游 → `autoPushRemote(remotes)` 可唯一确定（或仅 0 个 remote 交 Gate 报错）时直接执行（可携带选定的唯一 remote）；多远程无法确定时打开 `PushUpstreamDialog`（`kind="push_branch"`）选择 remote 后确认；
  - 结果统一走操作通知（成功提示与失败恢复动作包含切源/拉取入口），全程不调用 `switch_branch`。
- 「安全强推（force-with-lease）…」仍仅对当前分支且存在上游或任意远程跟踪引用时显示，保持 ADR-0043 约束。
- 移除不再使用的 `repository.branchMenuPushUpstream`；新增 `repository.branchMenuPush`、`repository.branchCheckoutAfterCreate`、`write.labelPushBranch`、`write.labelCreateBranchCheckout` 及对应 errors 文案，zh-CN 与 en 同步。

## 后果

- `WriteKind` 48 → 50 项；`docs/03-技术架构.md`、`docs/05-交接文档.md` 同步计数与白名单表。
- 新增 `crates/git-write/src/remote/push_branch.rs`、`crates/git-write/tests/write_branch_checkout.rs`、`crates/git-write/tests/write_push_branch.rs`；`git-core` DTO round-trip、`remote/tests.rs` 参数与失败分类、`branch/tests.rs` 参数单元测试同步补齐。
- 已知边界：`push_branch` 不提供强推与 `--all`/tags；`create_branch_checkout` 不改变建分支时的既有分支名与起点校验规则。

## 验证

- `cargo test -p git-core -p git-write`（含两个新增集成测试文件）、`cargo clippy --workspace --all-targets -- -D warnings`、`cargo fmt --all --check`；
- `node --test`、`npm run build`、`node scripts/check-i18n.mjs`、`node scripts/check-line-limits.mjs` 全绿；触及文件均 ≤ 600 行。
