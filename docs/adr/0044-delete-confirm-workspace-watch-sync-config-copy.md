# ADR-0044：删除二次确认、精准切换提示、工作区实时监听、一键同步与项目配置复制

- 状态：已采纳（2026-12-16）
- 关联：ADR-0004（Git 配置）、ADR-0008（分支/标签删除）、ADR-0022（远程删除）、ADR-0032（多仓库标签）、ADR-0041（显式 remote）、`docs/03-技术架构.md`

## 背景

本轮补齐六项高频使用体验：破坏性删除缺少统一二次确认、切换分支对无关 dirty 也提示、当前分支缺少一键同步、外部改文件后工作区脏状态更新滞后、暂存区清空后不自动退出、项目级 Git 配置无法在新建项目间复用。所有确认与提示需尽量精简。

## 决策

### 1. 显式强制删除与二次确认

- `WriteRequest` 新增可选 `force: Option<bool>`（`skip_serializing_if`），仅作用于 `delete_branch`：`true` 时命令用 `git branch -D`，否则仍为 `-d`；Gate 返回 `branch_force_delete` warning 与精简摘要。
- 远程分支右键菜单补齐「仅删除远程分支」，`DeleteRefDialog` 支持 `remoteOnly` / `remoteName` 与 `force`；`destructive = force || remote || remoteOnly` 时按钮先进入待确认态（`armed`），再次点击才执行，避免模态套模态。
- 本地+远程级联删除保持先本地成功再执行远程；远程失败时以部分完成事件与错误区同时告知，不伪装整体成功。

### 2. 切换分支仅在路径相交时提示

- `branch/gate.rs` 计算当前 dirty 路径与 `git diff --name-only -z --no-renames HEAD <target_ref> --` 的交集；无交集或同树时返回空 warning，写确认层按既有 `shouldSkipWriteConfirm` 直接执行。
- 有交集时 warning 只列受影响的少量路径与精简说明，不再无条件阻断式提示。

### 3. 顶栏一键同步/推送

- `useRemoteActions` 增加 `syncInfo`（当前本地分支的 upstream 及 ahead/behind）与 `sync(pullMode?)`；复用校验/执行/通知流程，抽出 `runSteps` 顺序执行。
- `TopBarSync` 在存在 upstream 且 ahead/behind 非零时展示入口：仅落后执行 `pull(ff_only)`；仅领先执行 `push`；分叉时弹确认框由用户选择合并或变基，随后 `pull(mode)` + `push`；多 remote 解析仍交给后端显式 remote 规则。
- 所有确认/按钮文案保持短句。

### 4. 工作区实时监听

- `GitWriteModule::workspace_fingerprint()` 返回只读 porcelain v2 输出（`GIT_OPTIONAL_LOCKS=0`）；`watch.rs` 每约 1s 轮询并与上次指纹比较，仅变化时发出 `repository-changed`，载荷新增 `workspace_only: true`；`.git` 元数据事件仍为 `false`。
- 前端 `useRepositorySession` 收到 `workspace_only` 时只调用 `workspaceStatus()` 刷新脏计数并递增 `changeTick`，不重载图谱；忙态或写操作中跳过，交由写后刷新收尾。首次轮询仅建立基线不触发事件。
- 每秒级指纹轮询经 `git_core::run_git_output_quiet` 执行，不进入命令日志、应用日志与调试终端输出，避免后台 `git status` 冲掉 500 条环形缓冲并刷屏 `tauri dev`；用户触发的 `workspaceStatus` 等仍走正常记录路径。

### 5. 暂存区清空自动关闭

- 提交成功且同仓库路径下 staged / unstaged / conflicted 均为空时自动 `onExit` 返回图谱；`StagingHeader` 增加显式关闭按钮。非空或有冲突时保持打开。

### 6. 项目级 Git 配置复制

- `GitWriteModule::copy_git_config_to_repo(source, target)`：持有写锁，读取源仓库显式 `--local` 白名单键（不混入用户级配置），目标经 `rev-parse --is-inside-work-tree` 校验为仓库后经既有白名单写入。
- 新增 IPC command `copy_git_config_to_repo(target_path, repo_id?)` 返回 `ConfigCopyDto { copied, target_path }`；设置「Git 配置」区提供复制按钮（目录选择经 dialog 插件），空配置与成功均给精简提示。

## 后果

- `WriteKind` 仍为 48 项；IPC command 增至 65 个。
- 新 i18n key 在 zh-CN / en 同步：`errors.configCopyTargetInvalid`、`errors.configRepoRequired`、`settings.gitConfigCopy*`、`shell.sync*` 与删除相关 `repository.*`。
- 测试：`crates/git-write/tests/write_branch_switch.rs`、`write_remote.rs`、`src/branch/tests.rs`、`src/config/tests.rs` 与 `watch.rs` DTO 序列化测试。

## 验证

- `cargo test -p git-write -p git-core`、`npm run build`、`npm run check`（十项门禁）全部通过；触及文件均 ≤ 600 行。
