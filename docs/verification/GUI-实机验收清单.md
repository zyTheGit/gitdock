# GUI 实机验收清单（当前产品范围）

- **适用版本**：`v0.3.1`（`27198c7`）+ `docs/18` T30–T32（2026-11-27）
- **更新日期**：2026-12-16
- **范围**：原 92 项按风险与验证成本拆分为 **P0 发版阻断核心集（20 项，须人工实机过账）** 与 **P1 体验/布局回归集（72 项，由 CDP 自动化脚本与抽检覆盖）**
- **勾选规则**：以真实实测结果为依据可勾选并更新条目；须在条目中记录证据来源（用户实机、release CDP 自动化或集成测试）、环境、日期与可复核结果，禁止无证据勾选

## 0. 状态词、分级治理与证据索引

### 0.0 分级治理口径（P0 阻断 vs P1 回归）

- **P0 发版阻断核心集（20 项，未全数通过禁止签发正式稳定版）**：
  - 提交与不可逆本地写（4 项）：`1.4`（amend）、`11.4`（丢弃改动）、`11.5`（hunk 暂存/丢弃）、`11.7`（reset `--hard`）。
  - 裸仓远程同步与删除（5 项）：`2.8`（分支远程删除）、`2.9`（标签远程删除）、`4.1`（fetch）、`4.3`（push）、`4.4`（分叉拒绝）及 `11.6`（首推/prune/单标签推送）。
  - 冲突、Stash 与中断收尾（4 项）：`3.5`（stash pop 冲突）、`3.6`（stash drop）、`5.1`（merge 冲突与收尾）、`11.13`（Ours/Theirs/标记已解决）。
  - Worktree、多仓与外部工具（5 项）：`9.7`（目录对比真实启动与临时目录清理）、`11.1`（多仓切换不串仓）、`11.3`（关闭标签回收 PTY）、`11.11`（worktree 实际落盘创建）、`11.12`（worktree 实际移除）。
  - 真实输入法与 Shell 环境（1 项）：`8.12`（真实中文 IME 候选窗与 Shell 切换重启）。
- **P1 体验与布局回归集（其余 72 项）**：优先通过 WebView2 CDP 自动化回归脚本校验，不再阻塞人工手工重复点击，异常项升格阻断。

### 0.1 状态词不得混用

| 状态词 | 判定标准 |
|---|---|
| **代码已实现** | 当前代码与契约已落地；可引用实现提交、ADR 或自动化测试 |
| **CI 通过** | 远端 CI 对明确 commit/run 全绿；本地 `npm run check` 不叫 CI |
| **release 实测通过** | release 模式 exe + WebView2 CDP 完成指定场景；只覆盖记录中的操作，不等于安装包用户验收 |
| **自动化实测通过** | release CDP 脚本或仓库集成测试以真实 Git 仓库执行，并在条目中记录命令、环境与可复核结果；不等同于人工 GUI 实机或安装包验收 |
| **用户实机验收通过** | 用户在目标机器、真实输入/外设与完整流程中确认，并留下可追溯记录 |

本清单基线中，`9b1e371` 只有本地门禁与 2026-11-26 release 模式 exe 证据，**没有绑定的当前 commit 远端 CI run**；`v0.2.8` 发布产物也不能自动覆盖 `9b1e371`。因此下列各项的 CI 状态统一记为「未绑定」，不虚构 CI 通过。

### 0.2 环境准备

- [ ] 0.1 使用 **release 构建**验证；终端/CSP 场景必须直接运行 GUI exe，dev 模式会掩盖差异\
  状态：待执行；证据：无。记录 exe 路径、构建 commit、是否安装包。
- [ ] 0.2 准备可随意改动的测试仓库，勿在主工作仓库执行破坏性用例\
  状态：待执行；证据：无。记录仓库路径的脱敏标识与初始 HEAD。
- [ ] 0.3 准备本地 bare 远端，用于 fetch/pull/push 与远程分支/标签核对\
  状态：待执行；证据：无。记录 bare 远端初始化步骤。
- [ ] 0.4 记录 OS 版本、Git 版本、分辨率/缩放、DPI、主题与语言\
  状态：待执行；证据：无。macOS/Linux 另按各平台清单执行。

### 0.3 可追溯证据索引

| 编号 | 证据与覆盖边界 |
|---|---|
| **E-BASE** | `9b1e371`；`docs/05-交接文档.md` §8.1–§8.2：2026-11-26 本地 `npm run check` 372 passed / 1 ignored、release exe 构建成功。不是远端 CI，也不是安装包验收 |
| **E-COMMIT** | `e607131`、ADR-0007：提交/amend 代码与自动化；无对应 release 全流程记录 |
| **E-BRANCH** | `91e810e`、ADR-0008/0022/0024、`docs/05` §1.1（2026-11-04、11-13）：分支/标签代码与自动化；无对应用户实机记录 |
| **E-STASH** | `4a372c6` / `b5cc7e4`、ADR-0009、`docs/11` §5：stash 写操作代码与自动化；release 只覆盖列表预览 |
| **E-REMOTE** | `8325ac2`、ADR-0010/0011/0028、`docs/03` 写操作白名单：远程代码与自动化；push/tag 未复测 |
| **E-HISTORY** | `664ed52`、`7e0d163`、ADR-0011、`docs/03`：merge/rebase/批量序列与四类中断收尾代码及自动化；无完整 release 记录 |
| **E-CONFLICT** | `docs/05` §8.2（2026-11-20，release exe + WebView2 CDP）：真实 merge 冲突仓库三个按钮可用，实际执行 Theirs 与标记已解决；未执行 Ours，也未覆盖 rebase 与 continue/abort |
| **E-LOG** | `492dc03`、`6503a3c`、`742c8c8`、ADR-0023、`docs/05` §1.1：命令日志代码与自动化；交互项未逐项 release 验收 |
| **E-TERM** | `fcdbc4c`、`docs/05` §8.2（2026-10-30，release + CDP）：面板开合、Shell 输出、LazyGit、切仓库回收、提交后刷新、退出回收 |
| **E-T12** | `docs/05` §8.2（2026-11-20，`npx tauri build --no-bundle` + WebView2 CDP）：多标签、监听池、stash 预览、Reflog、文件历史/Blame、hunk 暂存、diff 搜索、签名/模板、跨标签 PTY、worktree 列表/打开 |
| **E-SEARCH** | `9b1e371`、ADR-0037、`docs/05` §8.2（2026-11-26，release exe + CDP）：作者日期过滤、无效区间、草稿、关闭重开、清空与浅色布局 |
| **E-DIR** | `docs/05` §1.1（2026-11-13）与 §8.2：目录对比按钮、command 注册与错误返回；文件级外部工具曾实际启动；目录级真实启动/清理未验收 |
| **E-REG** | `docs/05` §8.2（2026-10-30 至 11-20）：主题、缩放、设置、Esc、暂存、部分刷新回归；每项覆盖范围以该节原文为准 |
| **E-USER-G1** | `docs/05` §1.1（2026-11-03）：用户确认英文长文本/窄窗口/缩放布局。只覆盖当时 G1 界面，不能扩展到当前全部界面 |
| **E-PLATFORM** | `docs/verification/Linux-安装验收.md`、`docs/verification/macOS-实机验收清单.md`：CI/构建与待实机边界 |
| **E-AUTO-2026-12-16** | 2026-12-16 自动化实测：Windows 11 10.0.26300 / Git 2.53.0.windows.2 / 中文界面；release exe 由 `main` `3e5dea3` 构建（`target/release/gitdock-app.exe`，隔离 APPDATA）+ WebView2 CDP 驱动，配合 `cargo test --workspace` 集成测试（真实临时 Git 仓库）；3.6 与新增 ADR-0041/0043 功能 UI 冒烟使用合并后工作树构建的 release exe（含 2026-12-16 修复）。仅覆盖各条目记录的操作，不等同人工 GUI/安装包验收 |

## 1. 批次 1：提交创建与 amend（ADR-0007）

- [ ] 1.1 新仓库（unborn HEAD）：暂存文件 + 多行消息 → 提交成功；独立核对 `git log --oneline -1` 与 `git show HEAD`\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-COMMIT。
- [ ] 1.2 空暂存区点提交 → 拒绝并展示 `gate_nothing_to_commit`\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-COMMIT。
- [ ] 1.3 空消息/仅空白 → 拒绝并展示 `gate_empty_message`\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-COMMIT。
- [x] 1.4 amend 仅改消息：确认框展示原 HEAD 与 reflog 恢复说明；执行后树不变、committer 更新\
  状态：release 实测通过（自动化，2026-12-16）。证据：release CDP 勾选 amend 仅改消息：确认框展示原 HEAD `415d621` / `initial` 与 reflog 恢复说明；确认后 HEAD `9ed08949`，tree `5e8b042` 不变，committer `1797389088`→`1797389108`，`git reflog` 保留 `HEAD@{1}`；`cargo test` 的 `amend_message_only_keeps_tree_updates_committer_and_reflog`、`amend_gate_summary_shows_replaced_head` 通过。E-AUTO-2026-12-16。
- [ ] 1.5 amend 带暂存变更：`git show HEAD` 核对内容与消息\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-COMMIT。
- [ ] 1.6 pre-commit hook 返回 exit 1 + stderr → 提交失败、HEAD 未变、stderr 可见\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-COMMIT。
- [ ] 1.7 提交/amend 后临时消息文件不残留（检查系统临时目录）\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-COMMIT。

## 2. 批次 2：分支与标签（ADR-0008 / 0022 / 0024）

- [ ] 2.1 从当前 HEAD 新建分支：`refs/heads/<name>` 指向原 HEAD，当前分支不变\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-BRANCH。
- [ ] 2.2 从指定 commit 新建分支：新 ref 指向该 commit\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-BRANCH。
- [ ] 2.3 删除已合并分支成功；删除当前/未合并分支被拒绝且 ref 保留\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-BRANCH。
- [ ] 2.4 重命名分支：旧 ref 消失、新 ref 指向原提交；当前分支 HEAD 跟随\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-BRANCH。
- [ ] 2.5 创建轻量标签与附注标签，多行消息保真\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-BRANCH。
- [ ] 2.6 删除本地标签后引用不存在；非法/重复名称被 Gate 拒绝\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-BRANCH。
- [ ] 2.7 标签删除入口统一为右键菜单，侧栏不再出现独立「删除」链接\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-BRANCH。
- [ ] 2.8 删除本地和远程分支：远程跟踪引用存在时可用；两段均成功或失败时诊断与 ref 状态正确\
  状态：release 部分通过（成功路径，2026-12-16）+ 集成测试。证据：release CDP 右键 `topic` 分支执行「删除本地和远程分支」并确认：本地分支与 bare remote 同名分支均删除，界面提示两段成功；`cargo test` 的 `delete_merged_branch_succeeds`、`delete_unmerged_branch_is_refused_and_kept`、`remote_delete_succeeds_when_remote_ref_already_gone` 通过。远程删除失败阶段的强制故障注入未执行，保留待验收项。E-AUTO-2026-12-16。
- [x] 2.9 删除本地和远程标签：仅存在远程引用时可用；远端已不存在按成功收尾，失败保留诊断\
  状态：自动化实测通过（集成测试，2026-12-16）。证据：`cargo test` 的 `tag_remote_delete_gate_passes_with_remote_only`、`tag_remote_delete_removes_local_and_remote_tag`、`tag_remote_delete_succeeds_when_remote_tag_already_gone`、`tag_remote_delete_gate_rejects_missing_remote`（拒绝无远程）、`delete_local_tag_succeeds` 全部通过；未做人工 GUI 复测。E-AUTO-2026-12-16。

## 3. 批次 3：stash（ADR-0009 / 0030）

- [ ] 3.1 tracked 改动 save：工作区干净，新增条目消息与时间正确\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-STASH。
- [ ] 3.2 仅未跟踪文件时 include_untracked 的拒绝/成功路径正确\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-STASH。
- [ ] 3.3 工作区无改动 → `gate_stash_nothing`\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-STASH。
- [ ] 3.4 apply 后条目保留，`git diff` 核对内容恢复\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-STASH。
- [x] 3.5 pop 成功移除条目；冲突保留条目并进入冲突流\
  状态：release 实测通过 + 集成测试（2026-12-16）。证据：release CDP 在 Stash 管理保存 `p0 stash one` 后点击「弹出」，`git stash list` 变空且 `a.txt` 内容恢复；`cargo test` 的 `pop_conflict_is_reported_and_entry_is_kept` 验证冲突返回 `Conflicted`、有冲突文件且 stash 条目保留。E-AUTO-2026-12-16。
- [x] 3.6 drop 只移除指定条目，selector 越界拒绝，确认框展示 oid 与恢复说明\
  状态：release 实测通过（自动化，2026-12-16）+ 集成测试。证据：release CDP 打开 Stash 管理点击「删除」：确认框展示 `stash@{0}`、消息、完整 oid `f109ad2057dc66a513ef21b3bef48c5ec7ff818b` 与 `git fsck --unreachable` 恢复说明；确认后条目移除、`git stash list` 为空；`cargo test` 的 `drop_removes_only_selected_entry`、`selector_gate_rejects_invalid_and_out_of_range` 通过。E-AUTO-2026-12-16。
- [ ] 3.7 `stash_list` 与 `git stash list` 条目数、顺序、消息一致\
  状态：代码已实现；CI 未绑定；release 部分覆盖（列表与预览可见，未独立核对 CLI）；用户实机待验收。证据：E-STASH、E-T12。
- [ ] 3.8 dirty 切换确认框的「先 stash」入口可用，保存后可继续切换\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-STASH、E-REG。

## 4. 批次 4：fetch / pull / push（ADR-0010 / 0028）

- [x] 4.1 Fetch 后 `refs/remotes/origin/main` 与 bare remote 一致\
  状态：release 实测通过（自动化，2026-12-16）。证据：release CDP 点击「获取」菜单首项：`git rev-parse refs/remotes/origin/main` 更新为 bare remote HEAD `4feb035b...`，界面显示 `↓1` 与 Fetch 成功；`cargo test` 的 `fetch_updates_remote_tracking_ref` 通过。E-AUTO-2026-12-16。
- [ ] 4.2 本地落后：Pull 快进，HEAD 与工作区文件更新\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-REMOTE。
- [x] 4.3 本地 ahead：Push 后 bare remote main 指向本地提交\
  状态：release 实测通过（自动化，2026-12-16）。证据：release CDP 在本地快进提交后点击「推送」：bare remote `refs/heads/main` = 本地 HEAD `a0fd77e...`，界面提示推送成功；`cargo test` 的 `push_updates_remote_branch` 通过。E-AUTO-2026-12-16。
- [x] 4.4 远端 ahead 且本地分叉：Push 拒绝、远端不变、诊断与 stderr 正确\
  状态：release 实测通过（自动化，2026-12-16）。证据：release CDP 在远端前进、本地分叉时点击「推送」：提示远端拒绝并带「查看 stderr 详情」入口，bare remote `refs/heads/main` 保持 `4feb035b...` 不变；`cargo test` 的 `push_rejects_non_fast_forward` 通过。E-AUTO-2026-12-16。
- [ ] 4.5 脏工作区 Pull 返回 `gate_remote_dirty_pull`，不执行命令\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-REMOTE。
- [ ] 4.6 无 remote / 无 upstream / detached HEAD 的 Fetch/Pull/Push Gate 正确\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-REMOTE。
- [ ] 4.7 认证失败分类与终端授权提示正确，应用日志不含凭据\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-REMOTE。

## 5. 批次 5：merge / rebase / 完整 pull（ADR-0011）

- [x] 5.1 非快进 merge 生成 2 父提交；冲突时 `Conflicted` 且 `MERGE_HEAD` 存在\
  状态：自动化实测通过（集成测试，2026-12-16）。证据：`cargo test` 的 `merge_non_fast_forward_creates_merge_commit`（`rev-list --parents` 3 段即 2 父）与 `merge_conflict_is_reported`（`Conflicted`、冲突文件非空、`.git/MERGE_HEAD` 存在）通过。E-AUTO-2026-12-16。
- [ ] 5.2 rebase 后当前分支提交重放到目标之上，`HEAD~1` 为目标 HEAD\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-HISTORY。
- [ ] 5.3 merge/rebase Gate 拒绝自身、脏工作区、detached/unborn 与不存在目标\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-HISTORY。
- [ ] 5.4 pull ff-only 非快进提示；pull merge 成功与冲突路径正确\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-HISTORY、E-REMOTE。
- [ ] 5.5 冲突后继续/中止：对应标记消失才算成功，不自动 skip/abort\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-HISTORY。
- [ ] 5.6 批量 cherry-pick / revert 按选择顺序执行；中途冲突可继续或中止\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-HISTORY。

## 6. 冲突分组真实仓库实测

- [ ] 6.1 真实 `MERGE_HEAD` 冲突仓库：暂存区冲突分组渲染正确\
  状态：代码已实现；CI 未绑定；release 实测通过（merge 场景）；用户实机待验收。证据：E-CONFLICT。
- [ ] 6.2 解决并标记后刷新，分组消失且可继续 merge\
  状态：代码已实现；CI 未绑定；release 部分覆盖（分组消失与 status 已核对，未点继续）；用户实机待验收。证据：E-CONFLICT。
- [ ] 6.3 rebase 冲突（`rebase-merge`）：分组与解决路径正确\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-HISTORY、E-CONFLICT。
- [ ] 6.4 继续/中止横幅与 Gate 一致，无残留标记\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-HISTORY。

## 7. 命令日志（ADR-0023）

- [ ] 7.1 日志入口收敛到底部面板；`Ctrl+PageDown` 直接打开日志，再按切回终端\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 7.2 最新在前；搜索匹配命令/目录/stderr；清除按钮可用\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 7.3「只看失败」与统计行随筛选更新\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 7.4 行展开显示 cwd、启动时间与 stderr；空 cwd 显示 `—`\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 7.5 Windows 写操作目录不出现 `\\?\` 前缀\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 7.6 复制命令/路径反馈与清空危险确认正确\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 7.7 刷新中旋转/禁用，完成后显示「已刷新」\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 7.8 终端/日志切回保留搜索、筛选、展开并重拉快照\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 7.9 未打开仓库时日志可用，终端禁用并提示\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 7.10 窄窗口 header/filter 换行，按钮不拆行，只有一条列表滚动区\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 7.11 日志激活时实时更新；非激活或收起不产生请求\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。

## 8. 终端与 Shell（ADR-0023）

- [ ] 8.1 底部终端/日志标签与 `Ctrl+PageUp/PageDown`、方向键/Home/End 正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（终端面板存在，未逐键验证标签导航）；用户实机待验收。证据：E-TERM、E-LOG。
- [ ] 8.2 运行中切日志再切回/收起：进程不退出、输出保留、xterm 尺寸正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（跨标签 PTY 保活与面板收起，未逐项验证日志切换/xterm 尺寸）；用户实机待验收。证据：E-TERM、E-T12。
- [ ] 8.3 Windows 新配置默认 Git Bash；显式 `default` 老配置仍 PowerShell\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG、E-TERM。
- [ ] 8.4 Shell 下拉：未启动只保存；运行中两段确认后重启并持久化\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 8.5 LazyGit 运行中禁用 Shell 下拉；切标签不杀进程\
  状态：代码已实现；CI 未绑定；release 部分覆盖（LazyGit 与跨标签保活分别验证）；用户实机待验收。证据：E-LOG、E-T12。
- [ ] 8.6 未装 Git for Windows 时选项禁用/提示，默认回退 PowerShell\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 8.7 设置终端分区无 Shell Profile 入口\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-LOG。
- [ ] 8.8 终端全屏仅终端可用；切标签/收起退出；Esc 还原\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-REG。
- [ ] 8.9 `Ctrl+\``、状态栏与暂存区终端入口行为正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（状态栏与快捷键，未测暂存区直达）；用户实机待验收。证据：E-TERM。
- [ ] 8.10 面板高度拖拽/持久化与上次活动标签跨会话恢复\
  状态：代码已实现；CI 未绑定；release 部分覆盖（高度与开合，未测跨会话标签恢复）；用户实机待验收。证据：E-TERM、E-LOG。
- [ ] 8.11 LazyGit 可启动；macOS 全屏键为 ⌘\
  状态：代码已实现；CI 未绑定；release 部分覆盖（Windows LazyGit，macOS 未测）；用户实机待验收。证据：E-TERM、E-PLATFORM。
- [ ] 8.12 中文输入法组合输入不丢字、候选窗跟随光标\
  状态：代码已实现；CI 未绑定；release 仅合成 composition 证据；真实 IME 待验收。证据：`docs/05` §8.2（2026-11-02）。
- [ ] 8.13 关闭应用/切换仓库后无孤儿 shell 进程（Unix 实机）\
  状态：代码已实现；CI 未绑定；release 仅 Windows 回收证据；Unix 待验收。证据：E-TERM、E-PLATFORM。

## 9. 跨批次回归

- [ ] 9.1 每个写操作后图谱/暂存区/refs/stash 刷新正确，无旧 generation 覆盖\
  状态：代码已实现；CI 未绑定；release 部分覆盖（hunk 与终端提交刷新）；用户实机待验收。证据：E-REG、E-T12。
- [ ] 9.2 中英文切换后当前界面文案完整、无硬编码中文、按钮不拆行\
  状态：代码已实现；CI 未绑定；release 无完整覆盖；用户实机待验收。证据：E-USER-G1（仅 2026-11-03 G1 布局）。
- [ ] 9.3 浅色/深色下新增按钮、危险色与徽标对比度正常\
  状态：代码已实现；CI 未绑定；release 部分覆盖（主题与部分新增界面）；用户实机待验收。证据：E-REG、E-SEARCH。
- [ ] 9.4 `Esc` 只关闭最上层弹框；忙碌态不误关\
  状态：代码已实现；CI 未绑定；release 部分覆盖（历史回归场景）；用户实机待验收。证据：E-REG。
- [ ] 9.5 Windows/Linux 顶栏设置与快捷键、macOS 应用菜单、关于/更新/反馈入口正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（Windows 设置，macOS 未测）；用户实机待验收。证据：E-REG、E-PLATFORM。
- [ ] 9.6 设置七分区图标、主题着色与窄窗口布局正确\
  状态：代码已实现；CI 未绑定；release 未覆盖逐项图标；用户实机待验收。证据：E-REG。
- [ ] 9.7 目录对比真实启动两侧完整目录，退出后清理容器；未配置工具时禁用\
  状态：相关 UI 入口已在 v0.3.11（`88c77f0`）移除，本项不再有用户入口；未执行实机验收。证据：E-DIR。

## 10. 结果汇总

「通过/失败」仅统计用户实机验收；release 状态单独列，不合并计数。

| 分组 | 用户通过 | 用户失败 | 用户待验收 | release 证据 |
|---|---:|---:|---:|---|
| 1 提交/amend | 0 | 0 | 7 | 无 |
| 2 分支/标签 | 0 | 0 | 9 | 无 |
| 3 stash | 0 | 0 | 8 | 部分：列表/预览 |
| 4 远程 | 0 | 0 | 7 | 无 |
| 5 merge/rebase | 0 | 0 | 6 | 无 |
| 冲突分组 | 0 | 0 | 4 | 6.1 通过；6.2 部分 |
| 命令日志 | 0 | 0 | 11 | 无逐项证据 |
| 终端/Shell | 0 | 0 | 13 | 8.1/8.2/8.5/8.9–8.11 部分；8.12 仅合成事件 |
| 回归 | 0 | 0 | 7 | 部分 |
| 11 当前产品范围 | 0 | 0 | 15 | 4 项通过；7 项部分；4 项无 |
| 12 作者日期搜索 | 0 | 0 | 5 | 2 项通过；1 项部分；2 项无 |
| **合计** | **0** | **0** | **92** | 不等于用户验收 |

> 失败时先停止 amend/rebase/drop/push 等破坏性后续用例。记录操作步骤、预期、实际、截图/stderr、构建 commit 与验收人/日期；不得仅写「测试通过」。

## 11. 当前 `v0.2.8` 产品范围补充

- [ ] 11.1 打开至少 3 个仓库，切换后活动高亮、暂存区与原选择按标签保留\
  状态：代码已实现；CI 未绑定；release 实测通过；用户实机待验收。证据：E-T12。
- [ ] 11.2 打开超过 8 个标签无上限错误；监听最多 8 个，池外标签切换后重读正确\
  状态：代码已实现；CI 未绑定；release 实测通过；用户实机待验收。证据：E-T12。
- [ ] 11.3 关闭标签回收该仓库 PTY，其余仓库会话不受影响；关闭最后标签回欢迎页\
  状态：代码已实现；CI 未绑定；release 部分覆盖（跨标签保活，未验证关闭回收）；用户实机待验收。证据：E-T12、E-TERM。
- [x] 11.4 丢弃 tracked 未暂存改动与 untracked 文件：index/ignored/目录/`.git` 不受影响\
  状态：release 实测通过（自动化，2026-12-16）。证据：release CDP 右键 `a.txt` 与 `untracked.txt` 执行「丢弃改动…」并确认：`a.txt` 回到 index 内容，`untracked.txt` 删除；`.git/info/exclude` 中的 `ignored.log`、未跟踪目录 `subdir/`、暂存区与 `.git` 保持完好；`cargo test` 的 `discard_*` 6 项（含目录/冲突/traversal 拒绝）通过。E-AUTO-2026-12-16。
- [x] 11.5 hunk stage/unstage/discard 只改目标块，漂移/越界/二进制等拒绝\
  状态：自动化实测通过（集成测试，2026-12-16）。证据：`cargo test` 的 `write_hunk` 9 项通过：stage/unstage/discard 只改目标块、无尾换行往返、漂移/越界拒绝、untracked/binary/unknown 拒绝、冲突索引与中断拒绝；未做本次人工 GUI 复测。E-AUTO-2026-12-16。
- [x] 11.6 上游计数、远程跟踪检出、首推、prune、单标签推送与 remote 歧义拒绝\
  状态：自动化实测通过（集成测试，2026-12-16）。证据：`cargo test` 的 `read_upstream` 3 项与 `write_remote` 10 项通过：ahead/behind 计数、远程跟踪检出（含 dirty/自定义名/Gate 拒绝）、首推建立上游、`fetch --prune` 清理、单标签推送、多 remote 歧义拒绝；未做本次人工 GUI 复测。E-AUTO-2026-12-16。
- [ ] 11.7 reset soft/mixed/hard 与强破坏性确认；Reflog 只读且不自动恢复\
  状态：自动化后端实测通过（2026-12-16）+ 旧 release 部分覆盖（Reflog 视图）。证据：`write_reset` 7 项通过（soft/mixed/hard、hard warning 与受影响路径、非 commit 拒绝、目标落后上游警告）；UI 强破坏性确认与 Reflog 只读未在本次自动化中复测。E-AUTO-2026-12-16、E-T12、ADR-0029。
- [ ] 11.8 stash 预览、与工作区比较、忽略空白与图片 diff 正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（仅文本 patch 预览）；用户实机待验收。证据：E-T12、ADR-0030。
- [ ] 11.9 文件右键打开单文件历史与 Blame，提交/作者/行号正确\
  状态：代码已实现；CI 未绑定；release 实测通过；用户实机待验收。证据：E-T12。
- [ ] 11.10 Worktree 列表与「在标签页中打开」正确，路径与分支对应\
  状态：代码已实现；CI 未绑定；release 实测通过；用户实机待验收。证据：E-T12。
- [ ] 11.11 通过原生目录选择实际创建 Worktree，磁盘与 `git worktree list` 一致\
  状态：后端集成测试通过（`create_worktree_executes_and_is_listed` 等 6 项，2026-12-16）+ 旧 release 仅覆盖对话框；**原生目录选择器 UI 未自动化验证**，用户实机待验收。证据：E-T12、ADR-0034。
- [ ] 11.12 实际移除非主、未锁定、干净 Worktree，磁盘与列表一致；拒绝路径不删除\
  状态：后端集成测试通过（`remove_gate_rejects_main_locked_and_dirty_then_removes_clean_entry`，2026-12-16）+ 旧 release 仅覆盖取消；UI 列表移除未在本次自动化中复测，用户实机待验收。证据：E-T12、ADR-0034。
- [ ] 11.13 merge 冲突 Ours/Theirs/标记已解决：工作区、index 与分组状态正确\
  状态：自动化后端实测通过（`write_conflict` 4 项：Ours/Theirs/标记已解决覆盖工作区与 index、残留标记 warning、路径拒绝，2026-12-16）+ 旧 release 部分覆盖（三按钮、Theirs、标记）；分组渲染未在本次自动化中复测，用户实机待验收。证据：E-CONFLICT、E-AUTO-2026-12-16。
- [ ] 11.14 签名徽标与提交模板预填正确，模板内容不写日志\
  状态：代码已实现；CI 未绑定；release 部分覆盖（签名徽标与模板预填，未核对模板内容不入日志）；用户实机待验收。证据：E-T12。
- [ ] 11.15 diff 内搜索计数/跳转与文件树视图切换正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（仅 diff 搜索）；用户实机待验收。证据：E-T12、`docs/13` T04/T05。

## 12. 发布后作者日期搜索（ADR-0037）

- [ ] 12.1 作者日期 `from` 包含、`to` 不包含；单边区间与分页结果正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（年度区间单结果，未测边界秒/单边/分页）；用户实机待验收。证据：E-SEARCH。
- [ ] 12.2 起止倒置时标红、按钮禁用；改正后可搜索\
  状态：代码已实现；CI 未绑定；release 实测通过；用户实机待验收。证据：E-SEARCH。
- [ ] 12.3 草稿提示不改变旧结果；关闭重开保留已生效查询；清空/清除日期语义正确\
  状态：代码已实现；CI 未绑定；release 实测通过；用户实机待验收。证据：E-SEARCH。
- [ ] 12.4 日期过滤与 cursor 分页不重复/不漏项；路径扫描预算只统计范围内提交\
  状态：代码已实现；CI 未绑定；release 未覆盖；用户实机待验收。证据：E-SEARCH、ADR-0037。
- [ ] 12.5 切换仓库或搜索 scope 才重置；普通关闭不重置\
  状态：代码已实现；CI 未绑定；release 未覆盖 scope 切换；用户实机待验收。证据：E-SEARCH、ADR-0037。
