# ADR-0041：多 remote 管理与显式远程选择

- 状态：已采纳（2026-12-16）
- 关联：ADR-0010（远程基础同步）、ADR-0022（分支远程删除）、ADR-0028（远程跟踪同步）、`docs/03-技术架构.md`

## 背景

此前的远程能力只围绕「origin 或唯一远程」工作：配置多个 remote 时只能在 Gate 报错中看到候选，无法在界面内新增、重命名、修改地址或删除远程；`fetch` / `push` 也无法指定目标远程。常见 fork 工作流（origin + upstream）因此被迫回到终端。本 ADR 补齐远程配置管理与多 remote 显式选择。

## 决策

### 1. 只读契约 `RemoteDto` 与 `read_remotes`

- `git-core` 新增 `RemoteDto { name, fetch_url?, push_url? }`（可选字段缺失时不序列化）。
- `git-write/src/remote/manage.rs::list_remotes` 解析 `git remote -v`：按名称排序去重，每项取首个 fetch URL 与首个 push URL，无法识别的行跳过。
- 新 Tauri command `read_remotes`（只读，不经过 Gate、不持写锁）暴露给前端；前端 `useConfiguredRemotes` 在仓库切换与 generation 变化时刷新，失败时回落为从远程跟踪引用推断的名称。

### 2. 四个新写操作（`WriteKind` 白名单）

| kind | 字段 | 命令（参数数组） | Gate 要点 |
|---|---|---|---|
| `add_remote` | `remote`=新名、`url`=fetch URL、可选 `push_url` | `git remote add <name> <url>`；提供 `push_url` 时再执行 `git remote set-url --push <name> <push_url>` | 名称合法且不重复；URL 合法；选项注入形态 `-...` 拒绝 |
| `remove_remote` | `remote`=名称 | `git remote remove <name>` | 名称合法且已配置；确认框提示同时删除远程跟踪引用 |
| `rename_remote` | `remote`=旧名、`new_name`=新名 | `git remote rename <old> <new>` | 旧名存在、新名合法且不重复、新旧不同 |
| `set_remote_url` | `remote`=名称、`url` / `push_url` 至少一项 | `git remote set-url <name> <url>` 和/或 `git remote set-url --push <name> <push_url>` | 名称存在；至少一项 URL；URL 合法 |

- `WriteRequest` 新增可选字段 `url` / `push_url`（`skip_serializing_if`，旧请求不受影响）。
- 名称校验：非空、无首尾空白、不以 `-` 开头、不含空白与控制字符；URL 校验：非空、无首尾空白、不以 `-` 开头、不含控制字符（允许本地路径中的空格）。
- 多命令（`add_remote` 带 `push_url`、`set_remote_url` 同时改两项）由 `remote::manage::execute` 顺序执行；任一步失败即停止并如实返回部分完成状态（`errors.outcomeRemoteManagePartial` / `Rejected` 与 `stderr`）。
- 仍通过 `validate_write` / `execute_write` 泛化通道执行，不新增写命令。

### 3. 显式远程选择（fetch / pull / push）

- `fetch` / `fetch_prune` / `push` 接受可选 `remote` 字段：命令行分别在 `git fetch` / `git fetch --prune` / `git push` 后附加该远程；未提供时保持原有行为（fetch 跟随默认/上游；push 跟随上游）。
- Gate 校验显式 remote 必须已配置（否则 `gate_remote_unknown`）；`pull` 的命令行仍只使用当前分支上游，显式 `remote` 必须与上游的远程前缀一致（否则 `gate_remote_pull_mismatch`）。
- 前端行为：
  - 图谱远程工具栏在配置了多个 remote 时显示显式选择框；未选择前 Fetch / Pull / Push 保持禁用，避免把「用哪个远程」留给隐式默认。
  - 推送标签、设置上游等确认框在存在多个 remote 时也要求显式选择（单选 remote 时自动选中）。
  - 侧栏「远程分支」分区提供「管理远程」入口，打开远程管理弹窗（列表、新增、重命名、修改地址、删除），所有写操作复用 Gate 预览与确认。

### 4. 明确不做

- 不管理凭据；认证仍由系统凭据管理器 / SSH agent 与内置终端完成。
- 不改变 `delete_branch_remote` / `delete_tag_remote` 仍固定删除 `origin` 的边界。
- 不提供批量 fetch 所有远程或定时同步。

## 后果

- `WriteKind` 43 → 47 项；新 IPC command `read_remotes`（63 → 64）；同步 `docs/03-技术架构.md`、`docs/05-交接文档.md`、`src/shared/types.ts` 与 `writeTypes.ts` / `remoteTypes.ts`。
- 新 i18n key：`errors.gateRemote*` / `gateSummaryRemote*` / `gateSummaryFetchRemote` / `outcomeRemote*`、`write.label{Add,Remove,Rename,SetRemoteUrl}`、`repository.remoteManager*` / `graph.remoteSelect*`，zh-CN 与 en 同步。
- 测试：`crates/git-write/tests/write_remote_manage.rs`（列表、新增含 push URL、Gate 拒绝、重命名、改地址、删除、显式 remote 校验）与 `remote/manage.rs` 单元测试。

## 验证

- `cargo test -p git-write --test write_remote_manage`、`cargo test -p git-write -p git-core`、`cargo clippy --workspace --all-targets -- -D warnings` 全绿；
- `npm run check` 十项门禁通过，所有触及文件 ≤ 600 行。
