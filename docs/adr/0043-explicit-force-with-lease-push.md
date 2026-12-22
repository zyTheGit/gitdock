# ADR-0043：显式 lease 安全强推（force-with-lease）

- 状态：已采纳（2026-12-16）
- 关联：ADR-0007（amend）、ADR-0010（远程基础同步）、ADR-0028（远程跟踪同步）、`docs/03-技术架构.md`

## 背景

用户 amend 上一条提交或本地 rebase 后，本地分支与上游分叉；普通 `push` 会被 Gate 之外的非快进检查拒绝。此前应用完全不做 force push，只能要求用户到终端手工处理。直接提供裸 `--force` 会覆盖他人提交，风险不可接受；`--force-with-lease` 的语义正是「仅当远端仍指向本地已知提交时才覆盖」。

## 决策

### 1. 新写操作 `push_force_with_lease`

- `WriteKind` 新增 `PushForceWithLease`，复用 `WriteRequest`，新增可选字段 `expected_oid: Option<Oid>`（`skip_serializing_if`）。旧请求没有该字段时反序列化为 `None`，由 Gate 拒绝。
- 命令构造（`git-write/src/remote.rs`）：

  ```text
  git push --force-with-lease=refs/heads/<branch>:<expected_oid> <remote> refs/heads/<branch>
  ```

  只生成带完整 `refs/heads/<branch>:<expected_oid>` 的显式 lease 形态；绝不生成裸 `--force`、裸 `--force-with-lease`、`--force-if-includes` 或 `+refspec`。

### 2. Gate 校验（`remote/gate.rs`）

- 分支必须是合法本地分支名、在本地存在；unborn / detached HEAD 拒绝（复用 `gate_remote_unborn` / `gate_remote_detached`）。
- remote 继续按 ADR-0028 的 `select_remote` 解析（显式 → origin → 唯一远程，歧义/未知/缺失拒绝）。
- 期望值唯一来源是本地远程跟踪引用 `refs/remotes/<remote>/<branch>`（`probe.rs::remote_tracking_oid`）：
  - 跟踪引用缺失 → `gate_force_tracking_missing`，要求先 fetch；
  - `expected_oid` 缺失 → `gate_force_expected_required`，并在 issue args 中回传实时 `expected_oid` 与 `short_oid` 供诊断；
  - 与实时跟踪引用不一致 → `gate_force_expected_mismatch`（args：`expected`、`actual`）。
- Gate 摘要明确写明「仅当远端仍指向 `<short_oid>` 时才会成功」，供确认框展示。

### 3. 执行与失败分类

- 执行仍走 `validate_write` / `execute_write` 泛化通道，私有命令构造前再次校验分支名、remote 与期望值一致性，防止绕过 Gate 调用。
- 成功文案明确告知「远端历史已改写」，并回传 branch / remote / upstream / oid 参数。
- 失败时 `remote/failure.rs` 将 `stale info` / `rejected` / `failed to push some refs` 映射为 `outcomePushForceWithLeaseRejected`，提示远端在本地 fetch 之后已前进、远端未被覆盖，要求先 fetch 查看差异；绝不自动重试、绝不升级为裸 `--force`。
- 普通 `push` / `push_set_upstream` 被非快进拒绝时，`outcomePushRejected` 文案引导用户使用当前分支右键菜单的「安全强推（force-with-lease）」。

### 4. 前端入口

- 本地分支右键菜单（任意本地分支）提供「推送分支」（不切换当前分支，ADR-0046）；「安全强推（force-with-lease）…」仍仅对当前分支且已有上游或本地存在任意远程跟踪引用时显示，打开强推确认框。
- 期望 OID 取自仓库引用中的 `refs/remotes/<remote>/<branch>`（与后端校验同源）；确认框默认选择分支上游远程，多远程时允许选择，并在没有跟踪引用时禁用执行并提示先 Fetch。
- 确认框复用 `RemoteWriteDialog`：先展示 Gate 摘要与警告，用户确认后才执行。

### 5. 明确不做

- 不提供裸 `--force`、`--force-with-lease` 无期望值形态、`--force-if-includes`、标签强推或删除远程后的强推。
- 不自动 fetch 后重试，不自动解决非快进冲突。
- 不记录、不询问任何凭据。

## 后果

- `WriteKind` 43 → 44 项；`docs/03-技术架构.md`、`docs/05-交接文档.md` 同步计数与能力说明。
- 新 i18n key：`errors.gateForce*`、`errors.gateSummaryPushForceWithLease`、`errors.outcomePushForceWithLease*`、`write.labelPushForceWithLease` 与 `repository.forcePush*` / `branchMenuForcePush`，zh-CN 与 en 同步。
- 测试：`crates/git-write/tests/write_force_with_lease.rs`（成功改写、lease 过期拒绝且远端不变、期望值缺失/不匹配、跟踪引用缺失、detached 拒绝）与 `crates/git-write/src/remote/tests.rs` 参数/失败分类单元测试。

## 验证

- `cargo test -p git-write --test write_force_with_lease`、`cargo test -p git-write -p git-core`、`cargo clippy --workspace --all-targets -- -D warnings` 全绿；
- `npm run check` 十项门禁通过，所有触及文件 ≤ 600 行。
