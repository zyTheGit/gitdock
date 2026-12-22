/**
 * 状态栏刷新按钮的动作判定：当前分支仅落后上游时，点刷新应把远程提交快进到本地，
 * 执行 pull --ff-only（git pull 自带 fetch）；本地已领先（分叉）时无法快进，
 * 退回 fetch 只更新远程跟踪引用，避免在刷新入口触发推送或需要用户抉择的合并 / 变基。
 */
export type SyncRefreshAction = "fetch" | "pull";

export function refreshAction(info: { ahead: number; behind: number } | null): SyncRefreshAction {
  if (info && info.behind > 0 && info.ahead === 0) {
    return "pull";
  }
  return "fetch";
}
