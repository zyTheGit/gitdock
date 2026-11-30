//! 中断态恢复/中止（cherry-pick / revert / merge / rebase --continue / --abort）的 Gate 校验与摘要。

use std::collections::BTreeMap;

use git_core::{GateIssueDto, InterruptionKind, WriteKind};

use crate::gate::{args_map, issue};
use crate::GitWriteModule;

pub(crate) fn validate_and_summarize(
    module: &GitWriteModule,
    kind: WriteKind,
    interruption: Option<InterruptionKind>,
    conflicted: u32,
    issues: &mut Vec<GateIssueDto>,
) -> (String, &'static str, Option<BTreeMap<String, String>>) {
    let continuing = kind == WriteKind::ContinueOperation;
    let quitting = kind == WriteKind::QuitOperation;
    let skipping = kind == WriteKind::SkipOperation;
    let verb = if continuing {
        "继续"
    } else if quitting {
        "结束"
    } else if skipping {
        "跳过"
    } else {
        "中止"
    };
    let verb_name = if continuing {
        "continue"
    } else if quitting {
        "quit"
    } else if skipping {
        "skip"
    } else {
        "abort"
    };
    let pick = match interruption {
        Some(InterruptionKind::CherryPick) => Some(("cherry-pick", vec!["CHERRY_PICK_HEAD"])),
        Some(InterruptionKind::Revert) => Some(("revert", vec!["REVERT_HEAD"])),
        Some(InterruptionKind::Sequencer) if quitting => Some(("sequencer", vec!["sequencer"])),
        Some(InterruptionKind::Merge) if !quitting && !skipping => {
            Some(("merge", vec!["MERGE_HEAD"]))
        }
        Some(InterruptionKind::Rebase) if !quitting && !skipping => Some((
            "rebase",
            vec!["REBASE_HEAD", "rebase-merge", "rebase-apply"],
        )),
        Some(_) => {
            issues.push(issue(
                "gate_interruption_invalid",
                "继续/中止只支持 cherry-pick、revert、merge 或 rebase 中断",
            ));
            None
        }
        None => {
            issues.push(
                issue(
                    "gate_interruption_required",
                    format!("{verb}操作需要指定中断类型（cherry_pick、revert、merge 或 rebase）"),
                )
                .with_arg("verb", verb_name),
            );
            None
        }
    };
    let mut summary = format!("无法{verb}当前操作");
    let mut summary_key = if continuing {
        "errors.gateSummaryContinueUnavailable"
    } else {
        "errors.gateSummaryAbortUnavailable"
    };
    let mut summary_args: Option<BTreeMap<String, String>> = None;
    if let Some((action, markers)) = pick {
        let all_markers = [
            "MERGE_HEAD",
            "CHERRY_PICK_HEAD",
            "REVERT_HEAD",
            "REBASE_HEAD",
            "rebase-merge",
            "rebase-apply",
        ];
        // 标记必须严格匹配：磁盘上出现了请求类型之外的标记即拒绝；sequencer 允许兼容 cherry-pick/revert。
        let requested_kind = interruption.unwrap();
        let allowed_markers: &[&str] = if requested_kind == InterruptionKind::Sequencer {
            &["CHERRY_PICK_HEAD", "REVERT_HEAD"]
        } else {
            &markers
        };
        let other_marker = all_markers
            .iter()
            .copied()
            .find(|marker| !allowed_markers.contains(marker) && module.marker_exists(marker))
            .or_else(|| {
                if requested_kind == InterruptionKind::Sequencer {
                    None
                } else {
                    module
                        .sequencer_action()
                        .filter(|seq_kind| *seq_kind != requested_kind)
                        .map(|_| "sequencer")
                }
            });
        let active = if quitting {
            match requested_kind {
                InterruptionKind::Sequencer => module.marker_exists("sequencer"),
                InterruptionKind::CherryPick | InterruptionKind::Revert => {
                    module.interruption_active(requested_kind) || module.marker_exists("sequencer")
                }
                _ => false,
            }
        } else {
            module.interruption_active(requested_kind)
        };
        if let Some(other_marker) = other_marker {
            issues.push(
                issue(
                    "gate_interruption_mismatch",
                    format!("请求的是 {action} 中断，但检测到其他操作的中断标记（{other_marker}）"),
                )
                .with_arg("action", action)
                .with_arg("marker", other_marker),
            );
        } else if !active {
            issues.push(
                issue(
                    "gate_interruption_marker_absent",
                    format!(
                        "未检测到 {}，当前没有可{verb}的 {action} 操作",
                        markers.join(" / ")
                    ),
                )
                .with_arg("marker", markers.join(" / "))
                .with_arg("action", action)
                .with_arg("verb", verb_name),
            );
        }
        if module.marker_exists("index.lock") {
            issues.push(issue(
                "gate_index_locked",
                "index.lock 被占用，请等待其他 Git 进程结束后重试；本应用不会删除锁文件",
            ));
        }
        if continuing && conflicted > 0 {
            issues.push(
                issue(
                    "gate_unresolved_conflicts",
                    format!(
                        "还有 {conflicted} 个文件存在未解决冲突，请先解决冲突并 git add 后再继续"
                    ),
                )
                .with_arg("n", conflicted.to_string()),
            );
        }
        if continuing {
            summary = format!("将执行 git {action} --continue，完成当前 {action} 操作");
            summary_key = "errors.gateSummaryContinue";
            summary_args = args_map(&[("action", action)]);
        } else if skipping {
            summary = format!("将执行 git {action} --skip，跳过当前提交并继续后续操作");
            summary_key = "errors.gateSummarySkip";
            summary_args = args_map(&[("action", action)]);
        } else if quitting {
            summary = "将结束当前序列并保留已提交的改动，不会回滚分支指针".to_owned();
            summary_key = "errors.gateSummaryQuit";
            summary_args = None;
        } else {
            summary = format!(
                "将执行 git {action} --abort，回到操作开始前的状态；已手工解决的冲突内容会丢失"
            );
            summary_key = "errors.gateSummaryAbort";
            summary_args = args_map(&[("action", action)]);
        }
    }
    (summary, summary_key, summary_args)
}
