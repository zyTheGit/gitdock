# GUI 实机验收清单（当前产品范围）

- **适用版本**：`v0.3.1`（`27198c7`）+ `docs/18` T30–T32（2026-11-27）+ `feat/ui-redesign-v1`（基于 `main@ee57885` 的工作区，未提交）
- **更新日期**：2026-12-17
- **范围**：原 92 项按风险与验证成本拆分为 **P0 发版阻断核心集（20 项，须人工实机过账）** 与 **P1 体验/布局回归集（72 项，由 CDP 自动化脚本与抽检覆盖）**；另增第 13 节 UI 重构 v1 走查 20 项（P1 类，release CDP 自动化覆盖 18 项、1 项未覆盖、1 项仅代码与门禁验证）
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
| **E-UI-2026-12-17** | 2026-12-17 UI 重构 v1 release 走查：Windows 11 10.0.26300 / Git 2.53.0.windows.2 / 中文界面 / 1280×800 / 缩放 100%；`target/release/gitdock-app.exe` 由 `feat/ui-redesign-v1` 工作区（基于 `main@ee57885`，含 T1–T4、走查键盘修复、第二/三/四轮修复（设计稿对齐、多仓配置同步、图标统一），均未提交）以 `npm run tauri build -- --no-bundle` 构建（非安装包）；WebView2 CDP 自动化驱动，夹具仓库 `target/tmp/ui-redesign-walkthrough/repo`（main 领先 1 提交、`feature/demo`、tag `v0.1.0`、bare `remote.git`；第四轮补 `copy-a` / `copy-b` 两个目标仓库与源仓库的 4 项 `--local` 配置），环境变量 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`；报告 `walk-report.json`、`cold-report2.json`、`cold-report4.json`、`highlight-probe.json`、`settings-probe.json`、`probe-redesign2.json` 与截图 `shots/01–19.png`（均在 `target/tmp/ui-redesign-walkthrough/`，不入库）；第四轮全量回归 `walk.mjs` / `cold.mjs` / `probe-redesign2.mjs` 均 exit 0、控制台/CSP 违规 0，`npm run check` 全绿（含新增「图标规格一致性」门禁，`scripts/check-icons.mjs` 已接入 `verify.mjs`）；第五轮侧栏平铺改动已完成 release 构建与全量门禁（node --test 74 项），但 GUI 启动被运行环境安全策略拦截，未取得第五轮 release 截图/CDP 报告；仅覆盖各条目记录的操作，不等同安装包/人工 GUI 验收 |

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

- [x] 7.1 日志入口收敛到底部面板；`Ctrl+PageDown` 直接打开日志，再按切回终端\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17（冷启动面板未挂载时 `Ctrl+PageDown` 直接打开面板并激活命令日志、`Ctrl+PageUp` 切回终端且 PTY 输出保留，日志 54 条；弹窗打开时两键让路）、E-LOG。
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
  状态：代码已实现；CI 未绑定；release 部分覆盖（2026-12-17：`Ctrl+PageUp/PageDown` 冷启动直达与标签切换实测，方向键/Home/End 未逐键验证）；用户实机待验收。证据：E-TERM、E-LOG、E-UI-2026-12-17。
- [ ] 8.2 运行中切日志再切回/收起：进程不退出、输出保留、xterm 尺寸正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（2026-12-17：运行中 `Ctrl+PageDown` 切日志再 `Ctrl+PageUp` 切回，回显输出保留；收起重开 running 点保持、输出保留；xterm 尺寸未逐项测量）；用户实机待验收。证据：E-TERM、E-T12、E-UI-2026-12-17。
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
  状态：代码已实现；CI 未绑定；release 部分覆盖（2026-12-17：全屏 0,0,1280×800、`Esc` 还原、`Ctrl+Shift+Enter` 开关、终端聚焦时按键不被 xterm 吞掉且不泄漏转义序列至 PTY；切标签/收起退出未单独复测）；用户实机待验收。证据：E-REG、E-UI-2026-12-17。
- [ ] 8.9 `Ctrl+\``、状态栏与暂存区终端入口行为正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（2026-12-17：状态栏入口与 `Ctrl+\`` 收起/展开实测；暂存区直达终端入口未测）；用户实机待验收。证据：E-TERM、E-UI-2026-12-17。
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
  状态：代码已实现；CI 未绑定；release 部分覆盖（2026-12-17：三方案 × 深浅 6 组令牌对比度门禁全达标且零提示，修复 B 浅色 text-3/lane-2 并将 canvas 组合升为阻断；A/B/C 切换与浅深主题走查；用户实机待验收）。证据：E-REG、E-SEARCH、E-UI-2026-12-17。
- [ ] 9.4 `Esc` 只关闭最上层弹框；忙碌态不误关\
  状态：代码已实现；CI 未绑定；release 部分覆盖（历史回归场景；2026-12-17：设置弹窗 `Esc` 关闭、终端全屏 `Esc` 还原、弹窗打开时全局快捷键让路）；用户实机待验收。证据：E-REG、E-UI-2026-12-17。
- [ ] 9.5 Windows/Linux 顶栏设置与快捷键、macOS 应用菜单、关于/更新/反馈入口正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（Windows 设置整页浮层与快捷键分区 2026-12-17 实测；macOS 未测）；用户实机待验收。证据：E-REG、E-PLATFORM、E-UI-2026-12-17。
- [ ] 9.6 设置七分区图标、主题着色与窄窗口布局正确\
  状态：代码已实现；CI 未绑定；release 部分覆盖（2026-12-17：7 分区导航、分区搜索、导航激活样式随 A/B/C 方案变化实测；逐项图标与窄窗口布局未覆盖）；用户实机待验收。证据：E-REG、E-UI-2026-12-17。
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
| 13 UI 重构 v1 | 0 | 0 | 23 | 19 项通过；1 项未覆盖；3 项仅代码/门禁验证（见第 13 节） |
| **合计** | **0** | **0** | **115** | 不等于用户验收 |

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

## 13. UI 重构 v1 走查（`feat/ui-redesign-v1`，2026-12-17）

- 说明：本节记录 A/B/C 三套界面方案重构（T1–T4 及走查修复）的 release 实测结果；证据均来自 E-UI-2026-12-17，用户实机验收一律待执行。

- [x] 13.1 三方案窗口壳层尺寸、行高、无溢出与键位标签显隐正确\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——A 深色 hdr/ctx/sb = 40/36/24px、行高 34px（CSS `--row-h` 与 SVG 行高一致）、topbar (0,0,1280×40)、ctxbar (0,40,1280×36)、statusbar (0,776,1280×24)，1280×800 无横纵溢出；B 浅色 46/42/26px、行高 36px；C 深色 34/32/22px、行高 30px，`1/2/3` 键位标签 C 为 `display:block`、A/B 为 `display:none`。
- [x] 13.2 三方案 × 深浅主题切换与持久化正确（含 B 跟随系统默认浅色）\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——`localStorage["gitdock.uiScheme"]` 切 A/B/C 写入正确；B 跟随系统（本机 `prefers-color-scheme: dark` 为 false）时 `data-theme` 移除、canvas `#f4f1ea`、surface `#fffdf8`、行高 36px；C 深色 canvas `#0a0c0e`、surface `#0f1215`、accent `#c9f26a`。
- [x] 13.3 设置页居中浮层尺寸、可读字体、7 分区导航、分区搜索与导航激活样式随方案变化\
  状态：release 实测通过（自动化，2026-12-17；含用户反馈后的尺寸/搜索框/字体修复）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——`.settings-sheet` 居中上限 1040×680：1536×903 视口实测 (248,112,1040×680)，900×600 窄视口 (24,24,852×552)；左侧 `.set-rail` 宽 A 226px / B 238px / C 220px、7 分区导航含「对比工具 2」徽标；`.set-search` 为单行横排（`flex-direction: row`、高 30px，图标与输入框中心线同为 y=293，`stacked:false`），输入「外观」后仅「外观」可见、Enter 跳转到外观分区；C 方案中文字体经平台字体查询为 `Microsoft YaHei UI`、Latin 为 `Cascadia Mono`，设置页标题 16px / 行标题 12.5px 600 / 说明 11.5px；导航激活底色/圆角 A 为 `rgba(91,147,255,0.15)`/5px、B 为 `rgb(223,240,241)`/9px、C 为 `rgba(201,242,106,0.11)`/2px（A 的 3px 左边线为 `::before` 伪元素）。
- [x] 13.4 主题与风格单选预览卡 3 项且切换立即生效\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——主题 radiogroup 3 项（深/浅/跟随系统）与风格 radiogroup 3 项（A/B/C）选中态随当前值变化；外观分区显示「修改后立即生效，无需点击保存」，草稿类分区显示底部「取消 / 保存」与草稿提示。
- [x] 13.5 快捷键分区可改键与固定键位展示正确\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——可改键 10 项（含「切换到对比视图 Alt+3」「打开命令面板 Ctrl+K」）、固定键位折叠区 1 个含 13 项、底部「全部恢复默认 / 完成」按钮可见。
- [x] 13.6 图谱首行工作区更改入口进入暂存区并展示文件统计与 hunk 操作\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——首行「工作区更改 4 个文件 已暂存 1 未暂存 1 未跟踪 2 进入暂存区 →」，点击后模式切到「暂存区 4」，暂存区含「暂存此块 / 丢弃此块」与「Ctrl+Enter」提交区；返回图谱正常。
- [x] 13.7 提交详情 diff 高亮按 A/B/C 方案 × 深浅独立校色\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——`.detail-pane` (613,134,657×634) 贴右、`src/demo.ts` diff 渲染 116–134 个 span、6 组方案/主题各有 12–15 种着色且组合间颜色不同（A 用 GitHub、B 浅色 Catppuccin Latte、B 深色 Nord、C 用 Vitesse），均无 `.diff-note` 降级提示与 danger banner；`highlight-probe.json` 控制台事件 0。
- [x] 13.8 命令面板 `Ctrl+K`、`Ctrl+Shift+P` 别名与输入态保护正确\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——`Ctrl+K` 打开 `.pal-row` 18 行并自动聚焦输入框、底部提示「↑↓ 选择 · Enter 执行 · Esc 关闭」；`Ctrl+Shift+P` 同样可打开；输入「2」后仍留在图谱、过滤 0 行、C 方案数字键不触发；`Esc` 关闭。
- [x] 13.9 C 方案 1/2/3 按槽位切视图与对比直达\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——按 `2` 切「2 暂存区 4」且暂存区可见、按 `1` 回「1 图谱」、无对比槽位时按 `3` 不切视图；打开分支对比对话框（Base main / Compare feature/demo）确认后生成对比视图且槽位齐全，再按 `1`、`3` 直接回到「3 对比」且无对话框。
- [x] 13.10 终端 PTY 启动、标签切换保活、全屏与入口快捷键正确\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——状态栏入口打开面板 (0,287,1280×491)，Shell 下拉默认 `git_bash`（Git Bash），点「启动 Shell」起 xterm/PTY，输入 `echo gitdock-walkthrough-ok` 回显与输出出现 2 次；`Ctrl+PageDown/PageUp` 切命令日志/终端（日志 54 条、终端输出保留）；全屏 (0,0,1280×800)、`Esc` 还原、`Ctrl+Shift+Enter` 开关；收起/重开 running 点与输出保留；`Ctrl+\`` 收起/展开；终端聚焦时快捷键在捕获阶段处理，不泄漏 `;5~` 至 PTY。
- [x] 13.11 冷启动 `Ctrl+PageUp/PageDown` 直达与模态层让路\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——页面重载后面板未挂载（`panelExists=false`），直接按 `Ctrl+PageDown` 打开面板并激活命令日志、`Ctrl+PageUp` 切到终端；打开设置弹窗（`.modal-backdrop`）后按 `Ctrl+PageDown` 激活标签保持不变，关闭弹窗后恢复可切；`cold-report2.json` 控制台事件 0。
- [x] 13.12 release 模式 CSP 零违规、`index.html` 无内联样式/脚本\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——全流程 `consoleEvents=[]`、`cspViolations=[]`、`errors=[]`；`stylesheets=8`；运行时 4 个 `<style>` 节点为 xterm/Shiki 等第三方库注入（非 `index.html` 内联），未触发 CSP；Shiki 运行时样式表 `style[data-shiki-diff]` 正常挂载。
- [x] 13.13 设计令牌对比度覆盖画布实际绘制场景\
  状态：自动化实测通过（门禁，2026-12-17）。证据：修复 B 浅色 `--text-3` `#69707a→#666d77`（canvas 4.43→4.63:1、surface 4.92→5.14:1）与 `--lane-2` `#c67a34→#c07430`（canvas 2.99→3.22:1、surface 3.31→3.57:1）；`scripts/check-contrast.mjs` 将 `text-3/canvas` 与 8 条 `lane/canvas` 从「提示」改为阻断校验，6 组令牌全部达标、零提示；`node --test` 新增 `syntaxTheme.test.mjs`、`terminalTheme.test.mjs` 5 项通过。
- [ ] 13.14 真实中文 IME 在 xterm 输入、原生目录选择器、多仓多标签切换与关闭标签回收 PTY、macOS/Linux 实机、安装包安装/升级与应用内更新\
  状态：未覆盖。本次仅 Windows 单仓夹具的 release exe（`--no-bundle`）CDP 走查；上述场景待后续专项验收，用户实机待验收。证据：E-UI-2026-12-17（未覆盖边界）。
- [x] 13.15 窗口条收敛为设计定稿布局并展示当前分支与上传/更新提交数\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——`.hdr-branch-sync` 显示「main ↑1 ↓0」、title「推送 1 个提交到 origin/main」；右侧常驻按钮收敛为搜索（带 `Ctrl K` kbd）、终端、设置三个（后两个 icon-only），刷新改由 F5 / 命令面板、引用侧栏窄窗口保留图标入口；`probe-redesign2.json` 中 `chip`、`kbd`、`hdrButtons` 与预期一致。
- [x] 13.16 左侧引用栏补齐设计定稿的过滤框、形状标记与底部事实区\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——`.ref-filter` 含搜索图标与 `Ctrl F` 键位，按 `Ctrl+F` 后焦点落在过滤输入框（`inFilter:true`，捕获阶段接管且模态层让路）；`.branch-item .ref-ico` 按本地/远程/标签渲染圆点/菱形/折角；`.side-foot` 三条事实（路径 / 对象格式 SHA1 / Git 2.53.0.windows.2）贴底；`probe-redesign2.json` 控制台事件 0。
- [x] 13.17 提交搜索弹框与命令面板弹框顶部位置一致\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——`.modal-backdrop:has(> .command-palette)` 与 `.search-backdrop` 统一 `align-items: flex-start; padding-top: clamp(16px, 11.5vh, 92px)`；1280×800 下命令面板 `.command-palette` 顶部 92px、搜索弹框 `.search-dialog` 顶部 92px，`topDiff=0`（各自截图与 `probe-redesign2.json`）；命令面板 `max-height` 同步按视口收缩，避免小窗溢出。
- [x] 13.18 产品图标规格统一且无字符字形图标混排\
  状态：自动化门禁 + release 实测通过（2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——45 个 SVG 图标统一 `viewBox 0 0 24 24` / `strokeWidth 1.7`（原 16 个 16×16 图标等比映射，14 个非标准描边归一）；新增 `close` / `plus` / `swap` / `dock` 图标替换命令面板与对比栏关闭 `×`、交换 `⇄`、工具添加 `+`、品牌标 `⎇`、下拉 `▾` 等字符字形；`scripts/check-icons.mjs` 校验规格、注册表、弧命令标志位与字符图标残留并接入 `verify.mjs`；release 页面 svg 规格分布为 `0 0 24 24/1.7`（另 1 个 `0 0 30 34` 为图谱行内装饰 SVG），控制台事件 0。
- [x] 13.19 项目级 Git 配置支持多仓库选择并一次同步\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——目录选择框改 `multiple: true`，`copyToMany` 顺序复用 `copy_git_config_to_repo` 并汇总成功/失败；新增「批量选择最近仓库…」入口与 `GitConfigTargetPicker`（候选来自 `open_repositories` + `recent_repositories`，排除源仓库去重）；实测弹层列出 `copy-a` / `copy-b` 两个候选、全选后「已选 2 个」、确认后提示「已复制 8 项到 2 个仓库」，两目标 `.git/config` 均含 `user.name` / `user.email` / `core.autocrlf` / `pull.rebase` 四项源仓库 `--local` 配置；`probe-redesign2.json` 控制台/CSP 事件 0。
- [ ] 13.20 引用侧栏严格按 UI 稿平铺：分支/远程引用完整单行展示，不按前缀拆分，分区动作与标题同行\
  状态：代码已实现 + 自动化门禁通过（2026-12-17）；release 构建通过，但本轮 GUI 启动被运行环境安全策略拦截，未取得 release 截图/CDP 证据；用户实机待验收。证据：`RefTreeSection.tsx` 直接渲染完整 `ref.short_name`，删除目录组构建与折叠逻辑；`refTree.test.mjs` 2 项验证斜线名称、顺序与过滤；分区标题行 24px、引用行高 A/B/C = 28/32/25px，当前分支显示 `HEAD`，Worktree 默认按分区折叠状态展示；`npm run check` 全绿（node --test 74 项）。E-UI-2026-12-17（第五轮边界）。
- [ ] 13.21 引用侧栏顶部分支名与短 OID 摘要按最新要求移除，过滤框上移\
  状态：代码已实现 + 前端构建通过（2026-12-17）；未取得本轮 release GUI 截图/CDP 证据；用户实机待验收。证据：`RepositorySidebar.tsx` 删除 `.repo-summary` 整块（当前分支徽标、裸仓库/链接工作树/浅克隆标签、短 OID 复制按钮），移除不再使用的 `headLabel` / `onCopyOid` 属性及 App 接线；清理 `refinement.css` 与 `shellRedesign.css` 对应样式。`npm run build` 与 `git diff --check` 通过。
- [ ] 13.22 左侧引用过滤框聚焦时不出现额外阴影\
  状态：代码已实现 + 前端构建通过（2026-12-17）；未取得本轮 release GUI 截图/CDP 证据；用户实机待验收。证据：`shellRedesign.css` 为 `.sidebar .ref-filter input:focus-visible` 设置 `outline: none; box-shadow: none`，聚焦反馈仅保留外层 `.ref-filter:focus-within` 的强调色边框，避免全局焦点光晕叠加；`npm run build` 与 `git diff --check` 通过。
- [x] 13.23 分支同步状态移至左下角，远程操作收进 Zed 风格下拉菜单，顶栏与图谱工具栏重复入口移除\
  状态：release 实测通过（自动化，2026-12-17）；CI 未绑定；用户实机待验收。证据：E-UI-2026-12-17——新增 `StatusBarSync.tsx`，状态栏左侧显示当前分支与 `↑领先 / ↓落后`，菜单包含 Fetch、Fetch & prune、Pull（ff-only / merge / rebase）、Push，多远程选择内置于菜单；顶栏分支 chip、上下文条一键同步和图谱工具栏 `RemoteActions` 均删除，Fetch prune / Push upstream 弹窗与远程错误统一上移到应用壳层。夹具仓库 main 领先 origin/main 1 提交时，实测 `topbarBranchChip=false`、`graphRemoteActions=0`、状态栏 `main ↑1`、菜单 6 项且矩形 (14,500.6,264×271.9) 完全位于 1280×800 视口内；方向键与 Esc 焦点回收正常；菜单执行 Fetch 成功并提示「已 fetch 远程更新，图谱已刷新」；`probe-status-sync.json` 控制台/CSP 事件 0，截图 `status-sync-menu.png`。`npm run check` 全绿（74 项 Node 测试、前端构建、cargo fmt/clippy/test）；环境已还原。
