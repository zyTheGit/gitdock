# GitDock UI 重构 v1.0 落地拆分与开发契约

依据：`output/20261217-105906/stage3/GitDock UI重构设计定稿 v1.0.docx`（配套原型 `docs/design/ui-redesign-directions.html`、规范源 `docs/design/ui-redesign-directions.md`）。
分支：`feat/ui-redesign-v1`（基线 `main@ee57885`）。

## 一、落地范围（对应定稿章节）

| 定稿章节 | 落地内容 | 任务包 |
| --- | --- | --- |
| 第七章（一）语义令牌映射、第八章（一）令牌层 | 三套方案 A/B/C × 深/浅语义令牌；旧变量兼容映射；`data-ui-scheme` 切换；对比度校验脚本与门禁 | T1 |
| 第五章 设置页重设计 | 居中浮层（上限 1040×680，窄窗口自适应；用户反馈后由整页 inset 18px 调整）+ 分区栏 + 分区搜索 V1 + 标题区 + 共享行组件 + 操作条三分语义；7 分区控件重做；外观分区主题预览选项卡与界面风格 A/B/C 控件 | T2 |
| 第三章（一）共享骨架、表 15 约定 1/2/3/6/8 | 窗口条 hdr + 上下文条 ctxbar（分支/同步/工作区状态、三态切换、命令面板入口）；状态栏只放环境信息；抽屉尺寸；工作区更改首行入口 | T3a / T3b |
| 第四章 三套方案、第六章（二）（三）（四） | 三套方案在壳层与主视图的令牌化落地；选中态/焦点态/行高/圆角/字体差异；图谱泳道核对；forced-colors 与 reduced-motion 增补 | T3a / T3b / T1 |
| 表 15 约定 3/4 | 命令面板 Ctrl/Cmd+K 主入口 + Ctrl/Cmd+Shift+P 兼容别名；`view.compare` 可改键（Alt+3）；C 方案 1/2/3 模式切换（输入态不触发） | T4（帮助文案 T2） |
| 第七章（二）工程约束 | 只用语义令牌、CSS 行数 ≤600、组件自检、i18n 同步、`npm run check` | 全部 |

## 二、文件所有权（并行期间互斥）

| 任务包 | 独占文件 |
| --- | --- |
| T1 令牌与主题 | `src/styles/uiSchemes.css`、`src/styles/tokens.css`、`src/shared/theme.ts`、`src/main.tsx`、`scripts/check-contrast.mjs`（新增）、`scripts/verify.mjs` |
| T2 设置页 | `src/features/settings/*`（含新增 `SettingsRow.tsx`、`SettingsSwitch.tsx`、`SettingsCard.tsx`、`SettingsFooter.tsx` 等）、`src/styles/settings.css`、`src/i18n/locales/{zh-CN,en}/settings.ts` |
| T3a 壳层 | `src/app/TopBar.tsx`、`src/app/ContextBar.tsx`（新增）、`src/app/AppShell.tsx`、`src/app/StatusBar.tsx`、`src/app/RepoTabBar.tsx`、`src/app/RepositorySidebar.tsx`、`src/app/WorkspaceBadge.tsx`、`src/app/PanelArea.tsx`、`src/styles/shell.css`、`src/styles/layout.css`、`src/styles/tabs.css`、`src/styles/panel.css`、`src/styles/controls.css`、`src/styles/shellRedesign.css`、`src/i18n/locales/{zh-CN,en}/shell.ts` |
| T3b 主视图 | `src/app/MainWorkspace.tsx`、`src/features/graph/GraphPane.tsx`、`GraphList.tsx`、`GraphRow.tsx`、新增工作区更改行组件、`src/styles/graph.css`、`graphOverlays.css`、`detail.css`、`staging.css`、`compare.css`、`diff.css`、`src/styles/viewsRedesign.css`、`src/i18n/locales/{zh-CN,en}/graph.ts` |
| T4 快捷键与命令面板 | `src/shared/keybindings.ts`、`src/shared/keybindings.test.mjs`、`src/app/useGlobalShortcuts.ts`、`src/app/useCommandPaletteShortcut.ts`、`src/features/commands/CommandPalette.tsx`、`src/styles/commands.css`、`src/i18n/locales/{zh-CN,en}/commands.ts` |

`src/styles.css` 已预先加入 `uiSchemes.css` / `settings.css` / `shellRedesign.css` / `viewsRedesign.css` 四个入口，任何任务不再修改该文件。共享类型 `src/shared/types.ts`、Rust 侧、`App.tsx` 不改。

## 三、共享契约

### 3.1 语义令牌（T1 定义，所有任务消费）

新语义令牌（三套同名，取值见定稿表 5/6/7 与原型 `.dir-a/.dir-b/.dir-c` 块）：

- 表面：`--canvas`、`--surface`、`--surface-2`、`--overlay`
- 分隔：`--line`、`--line-strong`
- 文本：`--text`、`--text-2`、`--text-3`
- 强调：`--accent`、`--accent-ink`、`--accent-soft`、`--accent-line`
- 语义：`--add`、`--add-bg`、`--del`、`--del-bg`、`--warn`、`--warn-bg`
- 图谱泳道：`--lane-1`..`--lane-8`
- 交互：`--row-hover`、`--sel-bg`、`--backdrop`、`--shadow`、`--focus-ring`
- 字体与密度：`--font-ui`、`--font-mono`、`--row-h`、`--row-fs`、`--ref-h`、`--btn-h`、`--hdr-h`、`--ctx-h`、`--sb-h`、`--drawer-h`、`--pad-x`、`--side-w`、`--insp-w`、`--stg-left-w`、`--cmp-left-w`、`--diff-lh`、`--diff-fs`、`--win-r`、`--brand-r`、`--lane-w`
- 圆角：`--r-sm`、`--r-md`、`--r-lg`

兼容层：旧变量名（`--bg`、`--bg-panel`、`--bg-elevated`、`--border`、`--muted`、`--on-accent`、`--warning`、`--danger`、`--ok`、`--graph-lane-*`、`--diff-*`、`--terminal-*`、`--shadow-sm`、`--shadow-lg` 等）在 `tokens.css` 中映射到新语义令牌，保证未改到的旧样式立即继承三套方案配色；不得出现自引用循环。

主题切换规则（表 15 约定 2）：默认风格 A、主题“跟随系统”；A/C 跟随系统回退深色（深色为基线，`prefers-color-scheme: light` 覆盖为浅色），B 跟随系统回退浅色（浅色为基线，`prefers-color-scheme: dark` 覆盖为深色）；`data-theme="light"|"dark"` 强制覆盖。根节点 `data-ui-scheme="a|b|c"`，缺省等同 `a`。本地存储键：`gitdock.uiScheme`（风格）、`gitdock.theme`（主题，沿用现有）。

### 3.2 `src/shared/theme.ts` 导出（T1 提供，T2 消费）

```ts
export type ResolvedTheme = "light" | "dark";
export type ThemePreference = "system" | "light" | "dark";
export type UiScheme = "a" | "b" | "c";
export function getThemePreference(): ThemePreference;
export function setThemePreference(pref: ThemePreference): void; // 同步 localStorage 与 data-theme
export function getUiScheme(): UiScheme;
export function setUiScheme(scheme: UiScheme): void; // 同步 localStorage 与 data-ui-scheme
export function useUiScheme(): UiScheme;
export function resolveTheme(): ResolvedTheme; // 覆盖优先；跟随系统按 matchMedia；无 matchMedia 时 B→light，A/C→dark
export function useResolvedTheme(): ResolvedTheme; // 同时监听 data-theme 与 data-ui-scheme 变化
```

`main.tsx` 在首帧前把 `gitdock.uiScheme`（缺省 `a`）写入 `document.documentElement.dataset.uiScheme`，并沿用现有 `gitdock.theme` 写入逻辑。

### 3.3 组件接口契约（T3a ↔ T3b）

- `AppShell.tsx`（T3a）向 `MainWorkspace` 传入 `workspace={workspace}` 与 `onOpenStaging={() => applyMode("staging")}`。
- `MainWorkspaceProps`（T3b）新增 `workspace: WorkspaceStatusDto | null` 与 `onOpenStaging: () => void`，并将二者传给 `GraphPane`。
- `GraphPaneProps`（T3b）新增 `workspace?: WorkspaceStatusDto | null` 与 `onOpenStaging?: () => void`；图谱首行“工作区更改”展示文件数（`staged + tracked + untracked + conflicted`，为 0 或 bare 时不渲染），点击进入暂存区。DTO 不含增删行统计，不展示假数据。
- `AppShell.tsx`（T3a）新增渲染 `<ContextBar />`，props 自取：`repo`、`workspace`、`mode`、`onSelectMode={applyMode}`、`commandPaletteShortcut={displaySpec(bindings["app.commandPalette"])}`、`onOpenCommandPalette={() => setCommandPaletteOpen(true)}`。`TopBar` 中与上下文重复的状态（工作区徽标、对比入口重复动作）按定稿表 3 职责收敛。

### 3.4 快捷键契约（T4 定义，T2 展示）

- `BindableAction` 新增 `"view.compare"`，`DEFAULT_BINDINGS["view.compare"] = "Alt+3"`；`DEFAULT_BINDINGS["app.commandPalette"] = "Ctrl+k"`。
- `Ctrl/Cmd+Shift+P` 作为命令面板兼容别名，由 `useCommandPaletteShortcut` 额外匹配（不占用用户可改键位）。
- C 方案：`useGlobalShortcuts` 在 `getUiScheme() === "c"`、无修饰键、非输入控件聚焦、无模态层时，`1/2/3` 分别切到 `graph/staging/compare`。
- T2 在 `KeyBindingsSection.tsx` 的 `ACTION_LABEL_KEYS` 增加 `"view.compare": "settings.actionViewCompare"`，并在 `settings.ts`（zh-CN/en）补齐 `actionViewCompare`、`fixedSchemeModeKeys`；快捷键帮助里命令面板按键说明以实际绑定展示。

### 3.5 i18n 命名空间归属

- T2 只改 `settings.ts`（zh-CN/en）；T3a 只改 `shell.ts`（zh-CN/en）；T3b 只改 `graph.ts`（zh-CN/en）；T4 只改 `commands.ts`（zh-CN/en）。
- 新增 `.with_key("errors.xxx")` 或 error 文案不在本次范围；`check-i18n.mjs` 的硬编码中文扫描对所有新增源码生效，所有界面文案经 `t()`。

## 四、验证门禁

- 聚合验证：`node scripts/check-i18n.mjs`、`node scripts/check-line-limits.mjs`、`node scripts/check-contrast.mjs`（T1 新增并注册进 `scripts/verify.mjs`）、`node --test`、`npm run build`；最终由主线执行完整 `npm run check`。
- 样式：只用语义令牌；组件样式不写死浅/深两套色值；单文件 ≤600 行、新文件 ≤400 行；新增样式优先写进本任务的 `*Redesign.css` / `settings.css`，避免把已逼近 600 行的旧样式文件推过上限。
- 约束：不改 `src/shared/types.ts`、不改 Rust、不改 `App.tsx`、不改 `src/styles.css`；不新增设置字段与 Tauri command；不改 `Modal`/`useEscClose` 公共行为（设置页可传 className 与结构）。

## 五、release 实机走查记录（2026-12-17）

- **构建**：`feat/ui-redesign-v1` 工作区（基于 `main@ee57885`，T1–T4 全部改动，未提交）；`npm run tauri build -- --no-bundle` 产物 `target/release/gitdock-app.exe`（release、WebView2、1280×800）。
- **环境**：Windows，WebView2 经 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` 开放 CDP；夹具仓库 `target/tmp/ui-redesign-walkthrough/repo`（main 领先 1 提交、分支 feature/demo、tag v0.1.0、origin 为 bare remote，工作区含已暂存/已修改/未跟踪文件与 TS 文件）。
- **走查覆盖与结果**（脚本 `target/tmp/ui-redesign-walkthrough/walk.mjs`，报告 `walk-report.json`，截图 `shots/01–17`）：
  - 窗口壳层：A 深色基线 hdr/ctx/sb = 40/36/24，topbar 0,0,1280×40、ctxbar 0,40,1280×36、statusbar 0,776,1280×24，无横纵溢出；B 浅色（跟随系统，本机 prefersDark=false）46/42/26、行高 36；C 深色 34/32/22、行高 30，`modeKeys` 1/2/3 在 A/B 为 `display:none`、C 为 `display:block`。
  - 三方案切换与持久化：`gitdock.uiScheme` / `gitdock.theme` 写入正确；A/B/C 颜色令牌（canvas/surface/accent/bodyBg）与设置页导航圆角/激活底色随方案变化；设置页 7 分区、分区搜索、快捷键分区（10 项可改键 + 固定键位折叠）正常。
  - 视图与交互：工作区更改行 → 暂存区（4 个文件、hunk 操作、Ctrl+Enter 提交区）；提交详情 diff 由 Shiki 渲染出着色 span（116 span / 12 色）；命令面板 Ctrl+K 打开 18 行并自动聚焦、Ctrl+Shift+P 别名可用、输入态 C 方案数字键不触发；C 方案 `1/2/3` 切视图（对比槽位未齐时 `3` 不切，槽位齐后直达对比）；对比对话框与对比视图正常。
  - 终端：状态栏入口 → 面板 0,287,1280×491；默认 Shell 下拉 `git_bash`（Git Bash），点「启动 Shell」起 PTY/xterm；输入 `echo gitdock-walkthrough-ok` 回显与输出各 1 次；`Ctrl+PageDown/PageUp` 切命令日志/终端且输出保留（日志 54 条）；全屏 0,0,1280×800，`Esc` 还原，`Ctrl+Shift+Enter` 切换全屏；收起/重开保活（running 点保持、输出保留）；`Ctrl+反引号` 收起/展开。
  - 终端键盘捕获修复：xterm 聚焦时原冒泡阶段监听会被 stopPropagation 吞键并把 `;5~` 写入 PTY；改为捕获阶段处理后，`Ctrl+PageDown/PageUp`、`Esc`、`Ctrl+Shift+Enter` 在终端聚焦时均生效且不污染 PTY。另将 `Ctrl+PageUp/PageDown` 监听上移到 `useBottomPanel`（应用层），修复面板尚未挂载（冷启动）时按键无响应：冷启动直接 `Ctrl+PageDown` 可打开面板并进命令日志，`Ctrl+PageUp` 回终端；设置弹窗（`.modal-backdrop`）打开时两键让路，关闭后恢复（`cold.mjs` / `cold-report.json`：cold.panelExists=false → coldPageDown log 选中且 logPaneHidden=false，modalAfterKey 无变化，afterModalKey log 选中，events=0）。
  - CSP：全程控制台事件 0、CSP 违规 0、异常 0；`index.html` 无内联 `<style>/<script>`；运行时 `stylesheets=8`、`inlineStyleTags=4` 为 xterm 等第三方库运行时注入的样式节点，未触发 CSP。
- **门禁**：`npm run check` 全绿（版本号、i18n、对比度、IPC、行数上限、node --test、npm 许可证、npm run build、cargo fmt/clippy/test）；新增 `syntaxTheme.test.mjs`（6 组 Shiki 主题映射）与 `terminalTheme.test.mjs`（方案令牌驱动 ANSI 调色板）随 `node --test` 执行。
- **遗留问题修复（2026-12-17 第二轮）**：
  - B 浅色对比度：`--text-3` `#69707a → #666d77`（canvas 4.43→4.63:1，surface 4.92→5.14:1）、`--lane-2` `#c67a34 → #c07430`（canvas 2.99→3.22:1，surface 3.31→3.57:1）；`check-contrast.mjs` 将 `text-3/canvas` 与全部 `lane/canvas` 从「提示」升为阻断校验，6 组令牌全部达标、零提示。
  - Shiki 高亮按方案 × 深浅 6 组校色（`syntaxTheme.ts`）：A 用 GitHub（`github-light` / `github-dark`），B 晨纸用暖调 `catppuccin-latte` / 蓝灰 `nord`，C 指挥舱用 `vitesse-light` / `vitesse-black`；`FileDiffView`、`FileBlameView` 订阅 `useUiScheme`，切换方案即重新高亮（缓存键含方案主题）。release 实测 6 组合均渲染 ≥12 种着色、无降级提示（`highlight-probe.json`）。
  - xterm ANSI 调色板改由方案令牌生成（`terminalTheme.ts`）：红/绿/黄取 `--del/--add/--warn`，蓝/品红/青取 `--lane-1/4/6`，随 A/B/C 与深浅变化；黑/白保留深/浅基色兜底。`useTerminalSession` 订阅 `useUiScheme`，运行中切换方案即时重绘主题。
  - 重建 release exe 后重跑 `walk.mjs` 与 `cold.mjs`：exit 0、控制台/CSP 违规 0、冷启动 `Ctrl+PageDown` 与弹窗让路均通过（`walk-report.json`、`cold-report2.json`）。
- **用户反馈修复（2026-12-17 第三轮，设置页三处）**：
  - 尺寸：设置页由窗口内 inset 18px 整页浮层改为居中浮层，`.settings-sheet` 上限 1040×680、窄窗口按可用空间收缩；1536×903 视口实测 (248,112,1040×680)，900×600 视口 (24,24,852×552)，四周保留遮罩可点击关闭。
  - 搜索框换行：`.settings-sheet .set-search` 显式 `flex-direction: row`，覆盖 `refinement.css` 中 `.settings-dialog label { flex-direction: column }` 对 `<label>` 搜索框的串扰；实测图标与输入框中心线同高（`stacked=false`），placeholder 保持单行。
  - C 方案字体：`--font-ui` / `--font-mono` 在 Latin 等宽之后补 `"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC"` 中文回退，避免中文回退到系统等宽宋体；设置页 C 方案正文字号上调（标题 16px、行标题 12.5/600、说明 11.5px、输入与按钮 11.5–12px）。`CSS.getPlatformFontsForNode` 实测中文落 `Microsoft YaHei UI`、Latin 落 `Cascadia Mono`。证据：`settings-probe.json`、`shots/18-settings-c-gitconfig.png`、`shots/19-settings-c-small.png`；探测期间控制台事件 0。
- **设计稿对齐、多仓配置同步与图标统一（2026-12-17 第四轮）**：
  - 窗口条收敛：`TopBar.tsx` 按定稿改为「仓库切换 + 分支/同步 chip + 搜索（带键位） + 终端 + 设置」；chip 展示当前分支与 `↑上传 / ↓更新` 提交数（title 复用既有同步文案），刷新改由 F5 / 命令面板，引用侧栏仅窄窗口保留图标入口；`shellRedesign.css` 增加 `.hdr-branch-sync` 与 icon-only 样式。
  - 引用侧栏对齐：`RepositorySidebar.tsx` 过滤框补搜索图标与 `Ctrl F` 键位，并实现 `Ctrl/Cmd+F` 捕获阶段聚焦（模态层让路）；`RefTreeSection.tsx` 按引用种类渲染 `ref-ico` 圆点/菱形/折角；新增 `.side-foot` 三条事实（路径 / 对象格式 / Git 版本，数据来自 `RepoStateDto` 与 `AppInfoDto`）；`shellRedesign.css` 增加对应布局与形状样式，新增 3 个 i18n key（zh/en 同步）。**注：该事实区已在 v1.4 按用户反馈移除**（环境信息统一由底部状态栏承载，`RepositorySidebar.tsx` / `AppShell.tsx` / `shellRedesign.css` 与 3 个 i18n key 均已清理）。
  - 弹框顶部位置：`.search-backdrop` 去掉 `padding-bottom: 10vh`，与命令面板统一 `align-items: flex-start; padding-top: clamp(16px, 11.5vh, 92px)`；`.command-palette` 的 `max-height` 改为按视口扣减，避免小窗溢出。release 实测两者顶部同为 92px。
  - 多仓库 Git 配置同步：`GitConfigSection.tsx` 目录选择改为 `multiple: true`，抽出 `copyToMany` 顺序调用既有 `copy_git_config_to_repo` 并汇总成功/失败；新增 `GitConfigTargetPicker.tsx`（候选取自 `open_repositories` + `recent_repositories`，排除源仓库去重，多选/全选/清空）+ 设置页「批量选择最近仓库…」入口 + 12 个 i18n key + `.git-config-targets-dialog` 样式。以源仓库 4 项 `--local` 配置实测一次同步到 `copy-a` / `copy-b`，提示「已复制 8 项到 2 个仓库」，两目标 `.git/config` 落盘核对一致。
  - 图标统一：注册表 45 个 SVG 图标统一为 `viewBox 0 0 24 24` / `strokeWidth 1.7`（原 16 个 16×16 图标坐标等比 ×1.5，弧命令标志位保持 0/1；14 个非标准描边归一）；新增 `close` / `plus` / `swap` / `dock` 图标替换 `×` / `⇄` / `+` / `⎇` / `▾` 等字符字形按钮；`scripts/check-icons.mjs` 校验规格、注册表、弧标志位与残留字符图标并接入 `verify.mjs`（`npm run check` 新增「图标规格一致性」步骤）。
  - 复验：`npm run tauri build -- --no-bundle` 重建 release 后，`walk.mjs` / `cold.mjs` / `probe-redesign2.mjs` 全部 exit 0，控制台事件 0、CSP 违规 0、异常 0；`probe-redesign2.json` 记录 chip、按钮、侧栏事实、弹框 `topDiff=0`、多选弹层与复制结果；`npm run check` 全绿（254.2s，含图标门禁、node --test 72 项、cargo test）。环境已还原（settings.json MD5 一致、localStorage 快照恢复、调试环境变量清除、进程退出）。
- **用户反馈修复（2026-12-17 第五轮，严格对齐侧栏 UI 稿）**：
  - 引用平铺：`RefTreeSection.tsx` 移除按 `/` 构建目录组的渲染，直接按输入顺序把 `ref.short_name` 渲染为单行；`feature/compare-3dot`、`origin/release/0.4` 等名称完整保留，不再显示前缀目录节点或最后一段。描述仅保留在 `title`，不占第二行；当前分支徽标改为设计稿的 `HEAD`。
  - 清理旧树逻辑：`refTree.ts` 仅保留完整名称过滤；删除 `buildRefTree` / 目录折叠 / 叶子计数等不再使用的代码与 `.ref-group-label` 样式；新增 `refTree.test.mjs` 2 项回归测试，覆盖斜线名称完整性、顺序保留与完整路径过滤。
  - 分区标题对齐：本地分支、远程分支、Worktree 的「新建 / 管理远程 / 新建」动作移入 24px 标题行；引用行统一使用 `--ref-h`（A 28 / B 32 / C 25px）与 8px 左右内边距，Worktree 不再自动折叠，刷新动作改用统一 SVG 图标。
  - 壳层对齐：窗口条增加独立 `GitDock` 品牌文字，仓库切换与品牌分隔；分支/同步 chip 去掉胶囊底与边框，保持设计稿的紧凑文本形态。
  - 验证：`npm run tauri build -- --no-bundle` 成功；`npm run check` 全绿（254.0s，node --test 74 项全通过，含新增 2 项；cargo fmt/clippy/test 全通过）。本轮 GUI 启动被运行环境安全策略拦截，未取得新的 release 截图或 CDP 报告，因此不把本轮标记为 release 实测通过；调试环境变量已清除。
- **用户反馈修复（2026-12-17 第六轮，分支同步入口下沉）**：
  - 顶栏收敛：删除 `TopBar.tsx` 的分支/同步 chip 与 `syncInfo` 属性，顶栏只保留仓库切换、搜索、终端、设置；`ContextBar.tsx` 删除一键同步按钮，分支名与工作区状态保留。
  - 左下角同步菜单：新增 `StatusBarSync.tsx`，状态栏左侧以 Zed 风格分支按钮常驻当前分支与 `↑领先 / ↓落后`，点击向上弹出菜单；菜单包含 Fetch、Fetch & prune、Pull（ff-only / merge / rebase）、Push，多远程选择内置于菜单头部。支持方向键、Home/End、Enter、Esc、外部点击关闭与焦点回收；忙碌/写禁用/上游确认框打开时禁用入口。
  - 移除重复入口：删除图谱工具栏 `RemoteActions.tsx`、旧 `TopBarSync.tsx` 与 `remoteActionsMenu.ts`；`GraphPane.tsx` 不再持有远程错误、Fetch prune 与 Push upstream 弹窗，统一上移到 `AppShell`，远程错误并入主区 `Banners`，保证暂存区/对比视图下同样可见。
  - 样式：`shellRedesign.css` 增加状态栏触发器与向上弹出菜单样式，保留 A/B/C 语义令牌；C 方案状态栏分支按钮继续使用强调色底。删除旧顶栏 chip、上下文条同步 chip 的失效样式。
  - release 实测：重建 `target/release/gitdock-app.exe`；`probe-status-sync.mjs` 在夹具仓库（main 领先 origin/main 1 提交）验证 `topbarBranchChip=false`、`graphRemoteActions=0`、状态栏显示 `main ↑1`、菜单 6 项且位于视口内（14,500.6,264×271.9）、方向键移动与 Esc 焦点回收正常；从菜单执行 Fetch 成功，提示「已 fetch 远程更新，图谱已刷新」，控制台/CSP 事件均为 0。证据：`probe-status-sync.json`、`status-sync-menu.png`。
  - 门禁与环境：`npm run check` 全绿（node --test 74 项、前端构建、cargo fmt/clippy/test）；首次因 safe-delete 阻止 Vite 清理旧 `dist` 失败，移开旧产物后重跑通过。临时最近仓库条目已移除，settings.json 恢复为备份 MD5 `97ECEB2C6012B4D4948C33E6C15BFC16`，调试环境变量清除，应用进程退出。
- **用户反馈修复（2026-12-22，状态栏刷新按钮同步语义）**：
  - `StatusBarSync.tsx` 的 `.sb-fetch-button` 由固定 `remote.run("fetch")` 改为按同步状态分派：新增 `syncRefresh.ts` 的 `refreshAction`，当前分支仅落后上游（`behind > 0 && ahead === 0`）时执行 `remote.run("pull", "ff_only")`，把远程提交快进到本地，按钮 title / aria-label 复用 `shell.syncPullTitle`；领先、分叉、已同步或无上游时仍执行 `remote.run("fetch")`，不在刷新入口触发 push 或合并 / 变基；忙碌旋转覆盖 pull。
  - 新增 `syncRefresh.test.mjs` 4 项回归测试；`npm run build` 与 `npm run check -- --skip-build` 全部通过。
