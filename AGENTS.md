# GitDock 桌面端

Tauri 2 + React 18 + Rust workspace 的 Git 桌面客户端。前端在 `src/`，Tauri 主进程在 `src-tauri/`，Git 能力在 `crates/`（git-core / git-read / git-write / graph-layout）。

## 架构边界（硬规则）

模块职责与不变量的完整定义见 [docs/03-技术架构.md](docs/03-技术架构.md)，本节只列写代码时最容易越界的约束。改动与架构文档冲突时先对齐文档再动手；架构级决策（新模块、新依赖方向、契约变更）在 `docs/adr/` 新增一篇 ADR，不只写在提交信息里。

- **依赖方向**：`git-core` 是底座（OID / DTO / 错误码 / cursor），不依赖任何内部 crate；`graph-layout`、`git-read`、`git-write`、`refresh` 只向下依赖 `git-core`；只有 `src-tauri` 装配各 crate。新增依赖沿此方向，完成时能说清"新代码依赖谁、谁依赖它"。
- **graph-layout 保持纯函数**：输入 `GraphPage`、输出可渲染增量，不访问文件系统、不执行 Git、不读时钟。
- **Git 知识各归一处**：对象格式 / 遍历 / diff 只在 `git-read`；写操作只在 `git-write` 的白名单 + Gate 内扩展；前端 feature 和 `graph-layout` 中不出现 Git 命令、`.git` 路径、对象解析。
- **跨进程只走 Tauri command seam**：新能力 = 受限 DTO + command，返回 `Result<Dto, UserVisibleError>`；不给前端开通用命令执行或任意路径通道。
- **契约集中在 git-core**：改 DTO、错误码、cursor 属于全链路变更，同步更新 Rust 端、前端 `src/shared/types.ts` 与架构文档。
- **UI 数据只接受最新 generation**：刷新经 RefreshCoordinator 标脏后重读，不绕过 generation 直接改 UI 数据。
- **主题只用 CSS 语义令牌**：组件内不写死浅/深两套颜色。

## 文件行数（硬规则）

按物理行（`wc -l`）计算，对所有源码与测试文件生效：

- 单文件上限 **600 行**，新文件按 **400 行以内**规划。
- 动手前先估算规模：预计超 400 行的实现，先设计拆分再写，而不是写完后补救。
- 完成判据：每次改动结束后自查所有触及文件的行数。超过 600 行必须当场拆分，拆分完成才算任务完成；不接受"先提交、后续再优化"。
- 全仓源码现已全部满足 ≤ 600 行，并由 `npm run check`（`scripts/check-line-limits.mjs`）自动拦截超限；逼近 600 行的文件在改动前优先拆出一块，避免新增逻辑后触线。

### 拆分方向

- **React**：一个文件一个主组件；子组件拆到同目录独立文件，状态逻辑提炼为 hooks（`.ts`），纯函数进工具模块，类型归 `src/shared/types.ts`。
- **Rust**：按职责拆 `mod`，一个文件一个关注点；测试按场景分文件，不堆在单一 integration 测试里。
- **CSS**：按视图/区块分文件，沿用 `src/styles/` 现有划分。

拆分保持行为不变：纯移动代码，不顺手重构逻辑。

## 验证

- **增量检查原则**：日常改完代码后**不要全量执行** `npm run check` 或全仓测试，只针对本次修改的文件做格式、语法与静态检查：
  - 前端 `.ts`/`.tsx`：TypeScript 类型/语法检查（`tsc --noEmit`），必要时只运行与改动直接相关的测试文件，不跑 `vite build` 全量打包。
  - Rust `.rs`：对改动文件跑 `rustfmt --check`，并按所属 crate 定向执行 `cargo check -p <crate>`（必要时只跑相关测试目标）。
  - 通用项：自查改动文件行数 ≤ 600 行；仅当改动了 i18n key / 文案或 `errors.ts` 时才额外跑 `node scripts/check-i18n.mjs`。
  - 例外：用户明确要求「发版」、要求完整 `npm run check` 或明确要求全量验证时，才执行全量门禁。
- 涉及窗口、终端、CSP 的改动，必须构建 release 并直接运行 GUI exe 验证；dev 模式与测试会掩盖 Windows 终端接管和 CSP 差异。

## 发布与跨平台防错（硬规则）

- **发版与版本**：版本号只能由 `npm run bump -- <ver>` 统一修改；发版前必须执行完整 `npm run check` 且全绿；提交、打 tag、推送仅在用户明确要求后执行，tag 须与声明版本严格一致（`vX.Y.Z`）。
- **跨平台 `#[cfg(...)]` 一致性**：改动 `src-tauri/src/app/platform/` 或平台条件分支时，检查所有 `pub use`、辅助函数与测试的 `cfg` 属性，避免在 Windows 通过但在 macOS/Linux CI 触发 `unused_imports` / `dead_code` 导致 `clippy -D warnings` 失败。
- **i18n 与契约同步**：
  - Rust 端新增 `.with_key("errors.xxx")` 或 DTO `key` 时，必须同步在 `src/i18n/locales/zh-CN/errors.ts` 与 `en/errors.ts` 补齐定义（由 `check-i18n.mjs` 跨前后端强校验）。
  - 删除或精简 UI 后同步清理不再使用的 i18n key，不留孤儿文案。
  - 增删 `WriteKind` 或变更发布基线时，同步更新 `docs/03-技术架构.md` 与 `docs/05-交接文档.md` 的统计口径与基线记录。
- **并发与锁边界**：禁止在持有 `TerminalRegistry::sessions` 等共享互斥锁期间执行子进程 `kill` 等可能阻塞的系统调用；`AppState` 设置的“读-改-写盘-回写内存”必须在同一次持有 `self.settings` 锁内完成，避免并发保存交错覆盖。
- **只读审计与语言兼容**：`crates/git-read/src/` 除 `index.rs` 的索引缓存写入外禁止新增 `std::fs::write` / `remove` 或 `Command::new`（依赖 `git` 的测试放 `crates/git-read/tests/`，受 `v2_readonly_static_audit` 审计）；Rust 代码遵守 MSRV 1.85，`node --test` 直接导入的 `.ts` 模块只用 Node strip-types 兼容的纯类型语法（避免 `enum`、参数属性）。
- **桌面端原生感守则**：非可编辑文本输入区域保持全局 `contextmenu` 拦截（[nativeContextMenu.ts](src/shared/nativeContextMenu.ts)），不暴露 WebView2 默认「另存为/检查」等浏览器菜单；切提交/切文件通过保留旧内容过渡避免白屏；Windows 应用内更新以 `/P /UPDATE /R` 跳过卸载并原地覆盖重启（退出前先保存窗口几何）。

### 发版标准流程（「发版」指令触发）

每次用户提出「发版」时，按以下顺序执行：

1. **检查工作区**：执行 `git status -s` 确认是否存在未提交改动；若有，先与用户确认或完成提交后再继续发版。
2. **确认版本号**：若用户未明确指定目标版本号（如小版本递增 `0.3.x` 或次版本 `0.x.0`），必须先询问用户确认目标版本，不擅自拍板。
3. **同步基线与升级版本**：更新 [docs/05-交接文档.md](docs/05-交接文档.md) 的发布基线与变更摘要并提交前置变更；随后执行 `npm run bump -- <ver>` 统一修改全部版本声明。
4. **全量门禁校验**：执行完整 `npm run check`（按当前系统运行：Windows 加载 MSVC 环境、macOS/Linux 直接执行，详见 `gitdock-release` 技能），全部通过后方可进入提交与打 tag。
5. **提交并打附注标签**：提交版本升级 commit（标题 `发布：v<ver>`，正文附完整结构化中文变更说明），并创建保留 Markdown 二级标题的附注标签 `git tag -a --cleanup=verbatim v<ver> -F <notes-file>`，再用 `git tag -l v<ver> -n30` 核对标题行未被剥离。
6. **推送并发布到 GitHub Release**：执行 `git push origin main` 与 `git push origin v<ver>` 触发 `.github/workflows/release.yml`（禁止在 CI 完成前本地 `gh release create`，避免空资产污染 `releases/latest`），按 `gitdock-release` 技能核对 Actions 运行状态并汇报链接。

## 边界

- 提交、打 tag、推送都只在用户明确要求时执行；版本号只能由 `npm run bump` 统一修改。
- `poc/` 是试验目录，其中的代码不进主流程。
