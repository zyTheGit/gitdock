# ADR-0045：低风险分支操作去确认框（直执优先）

- 状态：已采纳（2026-12-22）
- 关联：ADR-0002（dirty 切换）、ADR-0008（分支/标签管理）、ADR-0028（首推与标签推送）、ADR-0041（多远程显式选择）、ADR-0044（删除二次确认与精简提示）

## 背景

用户反馈删除、新建、切换分支与推送在「没有实际影响」时仍频繁弹出确认框，希望由应用内部直接处理、只保留必要提示。ADR-0044 已将干净/无路径相交的分支切换改为直执，但以下入口仍固定弹框：

- 本地分支安全删除（`git branch -d`）无论是否已合并都先弹 `DeleteRefDialog`；
- 首次推送（无上游）与标签推送即使仓库只有唯一远程，也必须先弹 `PushUpstreamDialog` / `PushTagDialog` 再点确认。

## 决策

### 1. 本地分支安全删除直执

- 分支右键「删除分支」改为先 `validate_write(delete_branch)`：Gate 通过即直接 `execute_write`（仍是 `git branch -d`，只允许已合并分支），成功只发操作通知并刷新；Gate 拒绝（当前分支、被其他 worktree 占用、不存在）以非模态操作通知说明原因，不弹框。
- 仅当执行阶段因分支未完全合并被 Git 拒绝时，打开 `DeleteRefDialog` 展示该错误并保留「强制删除」勾选；强制删除属于破坏性操作，仍走 `force` 二次确认。
- 「删除本地和远程分支」、远程分支/标签删除继续走 `DeleteRefDialog` 与 armed 二次确认，不在此范围。

### 2. 首次推送与标签推送去框

- 远程唯一（`autoPushRemote(remotes).auto`，含 0 个远程交给 Gate 报错）时：
  - 分支右键「推送分支」与状态栏/同步的首次 `push` 直接执行（右键任意本地分支走 `push_branch`，状态栏/同步当前分支走 `push_set_upstream`，ADR-0046）；
  - 标签右键「推送标签到远程…」直接执行 `push_tag`。
- 状态栏已显式选定 remote 时（多远程场景）优先使用该 remote 直执首次推送，不再重复询问。
- 多远程且无法确定目标时保留 `PushUpstreamDialog` / `PushTagDialog` 选择确认框（ADR-0041）；失败统一以操作通知展示。
- 直执条件抽取为纯函数 `autoPushRemote`，与统一直执通道 `useDirectWrite` 复用。

### 3. 切换分支、新建分支与单提交 cherry-pick 维持既有精简

- 切换分支继续按 `shouldSkipWriteConfirm`：Gate 通过且无路径相交 warning 时直执，只在改动路径相交时弹确认框（ADR-0002 / ADR-0044）。
- 单个非 merge 提交的 cherry-pick 与单提交 revert 对齐：只在当前分支新建提交、不改写历史，Gate 通过且无 warning / 受影响路径时直执，结果走操作通知与刷新；merge 提交（需选基线父）、批量 cherry-pick（需展示列表/剔除 Merge/反序）以及 dirty / Gate 拒绝（需 stash 后重试或说明原因）仍弹确认框。revert 同理。
- 新建分支保留 `CreateBranchDialog` 仅用于输入分支名，提交后直执创建，无二次确认。

### 4. 检出远程分支与 Fetch 并清理去框

- 远程分支右键「检出为本地分支…」：预填本地名（`suggestedLocalBranch`）未被占用、且 Gate 通过且无 warning / 受影响路径时，直接执行 `checkout_remote_branch` 并发出操作通知；本地同名分支已存在（需要用户改名）或工作区 dirty 与目标路径重叠时，仍打开 `CheckoutRemoteBranchDialog` 展示受影响路径；Gate 拒绝以非模态通知说明。
- 状态栏同步菜单的「Fetch 并清理」不再打开 `FetchPruneDialog`，由 `useRemoteActions.run("fetch_prune")` 直执 `git fetch --prune`，成功/失败均走操作通知；`RemoteSyncKind` 扩展包含 `fetch_prune`，多远程仍沿用菜单内显式选择的 remote。原 `FetchPruneDialog` 及专属 i18n key 一并移除。

### 5. 明确保留确认框的高影响操作

- 强制删除（`force`）、远程删除、force-with-lease 安全强推、merge/rebase/reset、丢弃改动、中止/跳过序列等仍必须确认。

## 后果

- 新增 `src/app/useDirectWrite.ts`（validate → execute → 通知/刷新，失败交给调用方；支持 `confirmOnWarnings` 在存在 warning/受影响路径时交还调用方弹框）与 `src/app/quickActionPolicy.ts`（`autoPushRemote`、`gateHasImpact`）；`DeleteRefDialog` 新增 `initialIssues` / `initialError` 以承载未合并回退场景。
- 前端新增 `RemoteSyncKind` 含 `fetch_prune`；删除不再使用的 `FetchPruneDialog` 与 `graph.fetchPruneTarget/Hint/Confirm/Pruning` i18n key，无新增 `WriteKind`，后端 Gate 语义不变。
- 测试：`src/app/quickActionPolicy.test.mjs`（唯一远程直执、多远程保留选择）与既有 `node --test` / `npm run build` 门禁。

## 验证

- `node --test`、`npm run build`、`scripts/check-i18n.mjs`、`scripts/check-line-limits.mjs` 全绿；触及文件均 ≤ 600 行。
