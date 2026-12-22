/**
 * 低风险写操作是否免确认框直接执行（ADR-0045）：
 * 首次推送 / 标签推送在远程唯一或未配置远程时无需用户选择，内部直接执行；
 * 多远程必须显式选择（ADR-0041），此时仍打开选择/确认框。
 */
export type AutoPushRemote = { auto: true; remote: string | null } | { auto: false };

export function autoPushRemote(remotes: string[]): AutoPushRemote {
  if (remotes.length > 1) {
    return { auto: false };
  }
  return { auto: true, remote: remotes[0] ?? null };
}

/** Gate 通过但仍有 warning 或受影响路径（如 dirty 重叠）时需要用户确认，不能静默执行。 */
export function gateHasImpact(gate: {
  warnings: unknown[];
  affected_paths: string[];
  affected_total?: number | null;
}): boolean {
  return (
    gate.warnings.length > 0 || gate.affected_paths.length > 0 || (gate.affected_total ?? 0) > 0
  );
}
