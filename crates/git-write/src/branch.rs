//! 分支创建、删除与重命名（ADR 0008）。
//!
//! 只操作本地 refs，不触工作区；默认使用安全形态 `-d`，未合并的分支由 Git
//! 拒绝；显式 `force` 才使用 `-D`，前端必须先经破坏性二次确认。

pub(crate) mod gate;

#[cfg(test)]
mod tests;

/// `git branch <name> [<start-point>]`：创建但不切换当前分支。
pub(crate) fn create_args(name: &str, start: Option<&str>) -> Vec<String> {
    let mut args = vec!["branch".to_owned(), name.to_owned()];
    if let Some(start) = start {
        args.push(start.to_owned());
    }
    args
}

/// `git switch --no-guess -c <name> [<start-point>]`：创建并立即切换到新分支（ADR-0046）。
///
/// `--no-guess` 禁止 Git 按远程同名分支猜测起点；起点必须由请求显式提供或使用当前 HEAD。
pub(crate) fn create_and_checkout_args(name: &str, start: Option<&str>) -> Vec<String> {
    let mut args = vec![
        "switch".to_owned(),
        "--no-guess".to_owned(),
        "-c".to_owned(),
        name.to_owned(),
    ];
    if let Some(start) = start {
        args.push(start.to_owned());
    }
    args
}

/// `git branch -d <name>`：默认只删除已完全合并到 HEAD 的分支；
/// `force` 为 true 时改用 `-D` 强制删除（调用方已通过破坏性确认）。
pub(crate) fn delete_args(name: &str, force: bool) -> Vec<String> {
    vec![
        "branch".to_owned(),
        if force {
            "-D".to_owned()
        } else {
            "-d".to_owned()
        },
        name.to_owned(),
    ]
}

/// `git branch -m <old> <new>`：重命名本地分支。
pub(crate) fn rename_args(old: &str, new: &str) -> Vec<String> {
    vec![
        "branch".to_owned(),
        "-m".to_owned(),
        old.to_owned(),
        new.to_owned(),
    ]
}
