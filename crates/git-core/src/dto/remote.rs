//! 远程配置契约（ADR-0041）。
//!
//! `RemoteDto` 是只读展示数据：列出已配置 remote 的名称与 fetch / push URL。
//! 远程配置的新增、重命名、改 URL 与删除只经白名单
//! `add_remote` / `rename_remote` / `set_remote_url` / `remove_remote`。

use serde::{Deserialize, Serialize};

/// 一个已配置的 remote；`fetch_url` / `push_url` 缺失表示该项没有配置。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RemoteDto {
    pub name: String,
    /// fetch 使用的 URL；配置缺失时为 None。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fetch_url: Option<String>,
    /// push 使用的 URL；与 fetch 相同或未单独配置时为 None。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub push_url: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remote_dto_skips_absent_urls() {
        let remote = RemoteDto {
            name: "origin".to_owned(),
            fetch_url: Some("https://example.com/repo.git".to_owned()),
            push_url: None,
        };
        let json = serde_json::to_string(&remote).expect("序列化");
        assert!(json.contains(r#""name":"origin""#), "{json}");
        assert!(
            json.contains(r#""fetch_url":"https://example.com/repo.git""#),
            "{json}"
        );
        assert!(!json.contains("push_url"), "{json}");

        let decoded: RemoteDto = serde_json::from_str(&json).expect("反序列化");
        assert_eq!(decoded.name, "origin");
        assert!(decoded.push_url.is_none());
    }
}
