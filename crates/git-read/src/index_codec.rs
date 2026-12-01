//! 拓扑索引的紧凑二进制编解码（`.idx` v2 格式）。
//!
//! 仅负责内存字节切片与 `GraphIndex` 之间的无损往返及损坏校验，不执行文件 I/O。

use std::collections::HashMap;

use git_core::Oid;

use super::{GraphIndex, EXTERNAL_PARENT};

const CACHE_MAGIC: &[u8; 4] = b"GDX2";
const CACHE_VERSION: u8 = 2;

pub(super) fn encode_cache(index: &GraphIndex) -> Vec<u8> {
    let oid_byte_len = index
        .order
        .first()
        .or_else(|| index.external_parents.values().next())
        .map(|o| (o.as_str().len() / 2) as u8)
        .unwrap_or(0);
    let view_bytes = index.view_key.as_bytes();
    let cap = 4
        + 1
        + 8
        + 4
        + view_bytes.len()
        + 1
        + 4
        + index.order.len() * (oid_byte_len as usize)
        + 4
        + index.parent_offsets.len() * 4
        + 4
        + index.parent_indices.len() * 4
        + 4
        + index.external_parents.len() * (8 + oid_byte_len as usize);
    let mut buf = Vec::with_capacity(cap);
    buf.extend_from_slice(CACHE_MAGIC);
    buf.push(CACHE_VERSION);
    buf.extend_from_slice(&index.generation.to_le_bytes());
    buf.extend_from_slice(&(view_bytes.len() as u32).to_le_bytes());
    buf.extend_from_slice(view_bytes);
    buf.push(oid_byte_len);
    buf.extend_from_slice(&(index.order.len() as u32).to_le_bytes());
    for oid in &index.order {
        push_hex_bytes(oid.as_str(), &mut buf);
    }
    buf.extend_from_slice(&(index.parent_offsets.len() as u32).to_le_bytes());
    for &offset in &index.parent_offsets {
        buf.extend_from_slice(&offset.to_le_bytes());
    }
    buf.extend_from_slice(&(index.parent_indices.len() as u32).to_le_bytes());
    for &parent_idx in &index.parent_indices {
        buf.extend_from_slice(&parent_idx.to_le_bytes());
    }
    buf.extend_from_slice(&(index.external_parents.len() as u32).to_le_bytes());
    for (&(node_idx, slot), oid) in &index.external_parents {
        buf.extend_from_slice(&node_idx.to_le_bytes());
        buf.extend_from_slice(&slot.to_le_bytes());
        push_hex_bytes(oid.as_str(), &mut buf);
    }
    buf
}

pub(super) fn decode_cache(bytes: &[u8], view_key: &str, generation: u64) -> Option<GraphIndex> {
    let mut cursor = ByteReader::new(bytes);
    if cursor.take(4)? != CACHE_MAGIC || cursor.take_u8()? != CACHE_VERSION {
        return None;
    }
    if cursor.take_u64()? != generation {
        return None;
    }
    let key_len = cursor.take_u32()? as usize;
    let file_view_key = std::str::from_utf8(cursor.take(key_len)?).ok()?;
    if file_view_key != view_key {
        return None;
    }
    let oid_byte_len = cursor.take_u8()? as usize;
    let node_count = cursor.take_u32()? as usize;
    let valid_oid_len =
        (node_count == 0 && oid_byte_len == 0) || oid_byte_len == 20 || oid_byte_len == 32;
    if !valid_oid_len {
        return None;
    }

    let mut order = Vec::with_capacity(node_count);
    let mut positions = HashMap::with_capacity(node_count);
    for idx in 0..node_count {
        let oid = Oid::new(hex_encode(cursor.take(oid_byte_len)?)).ok()?;
        positions.insert(oid.clone(), idx);
        order.push(oid);
    }

    let offsets_len = cursor.take_u32()? as usize;
    if offsets_len != node_count + 1 {
        return None;
    }
    let mut parent_offsets = Vec::with_capacity(offsets_len);
    let mut prev_offset = 0u32;
    for _ in 0..offsets_len {
        let offset = cursor.take_u32()?;
        if offset < prev_offset {
            return None;
        }
        prev_offset = offset;
        parent_offsets.push(offset);
    }

    let indices_len = cursor.take_u32()? as usize;
    if parent_offsets.last().copied().unwrap_or(0) as usize != indices_len {
        return None;
    }
    let mut parent_indices = Vec::with_capacity(indices_len);
    for _ in 0..indices_len {
        let idx = cursor.take_u32()?;
        if idx != EXTERNAL_PARENT && (idx as usize) >= node_count {
            return None;
        }
        parent_indices.push(idx);
    }

    let ext_count = cursor.take_u32()? as usize;
    let mut external_parents = HashMap::with_capacity(ext_count);
    for _ in 0..ext_count {
        let node_idx = cursor.take_u32()?;
        let slot = cursor.take_u32()?;
        if (node_idx as usize) >= node_count {
            return None;
        }
        let oid = Oid::new(hex_encode(cursor.take(oid_byte_len)?)).ok()?;
        external_parents.insert((node_idx, slot), oid);
    }

    Some(GraphIndex {
        view_key: view_key.to_owned(),
        generation,
        order,
        parent_offsets,
        parent_indices,
        external_parents,
        positions,
    })
}

pub(super) fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}

fn push_hex_bytes(hex: &str, out: &mut Vec<u8>) {
    let bytes = hex.as_bytes();
    for i in (0..bytes.len()).step_by(2) {
        if i + 1 < bytes.len() {
            out.push((hex_nibble(bytes[i]) << 4) | hex_nibble(bytes[i + 1]));
        }
    }
}

fn hex_nibble(byte: u8) -> u8 {
    match byte {
        b'0'..=b'9' => byte - b'0',
        b'a'..=b'f' => byte - b'a' + 10,
        b'A'..=b'F' => byte - b'A' + 10,
        _ => 0,
    }
}

struct ByteReader<'a> {
    bytes: &'a [u8],
    offset: usize,
}

impl<'a> ByteReader<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, offset: 0 }
    }

    fn take(&mut self, len: usize) -> Option<&'a [u8]> {
        let end = self.offset.checked_add(len)?;
        let slice = self.bytes.get(self.offset..end)?;
        self.offset = end;
        Some(slice)
    }

    fn take_u8(&mut self) -> Option<u8> {
        Some(self.take(1)?[0])
    }

    fn take_u32(&mut self) -> Option<u32> {
        let mut buf = [0u8; 4];
        buf.copy_from_slice(self.take(4)?);
        Some(u32::from_le_bytes(buf))
    }

    fn take_u64(&mut self) -> Option<u64> {
        let mut buf = [0u8; 8];
        buf.copy_from_slice(self.take(8)?);
        Some(u64::from_le_bytes(buf))
    }
}

#[cfg(test)]
mod tests {
    use super::super::build_empty;
    use super::*;

    #[test]
    fn binary_cache_roundtrip_handles_empty_sha1_sha256_external_and_corruption() {
        let empty = build_empty("head", 7);
        let decoded_empty =
            decode_cache(&encode_cache(&empty), "head", 7).expect("空索引往返应成功");
        assert!(decoded_empty.order.is_empty());
        assert!(decoded_empty.parents_at(0).is_empty());

        let oid_a = Oid::new("a".repeat(40)).expect("oid a");
        let oid_b = Oid::new("b".repeat(40)).expect("oid b");
        let oid_ext = Oid::new("c".repeat(40)).expect("oid ext");
        let mut ext_map = HashMap::new();
        ext_map.insert((1u32, 1u32), oid_ext.clone());
        let mut positions = HashMap::new();
        positions.insert(oid_a.clone(), 0);
        positions.insert(oid_b.clone(), 1);
        let sample = GraphIndex {
            view_key: "all".into(),
            generation: 42,
            order: vec![oid_a.clone(), oid_b.clone()],
            parent_offsets: vec![0, 1, 3],
            parent_indices: vec![1, 0, EXTERNAL_PARENT],
            external_parents: ext_map,
            positions,
        };
        let encoded = encode_cache(&sample);
        let decoded = decode_cache(&encoded, "all", 42).expect("SHA-1 索引往返应成功");
        assert_eq!(decoded.order, vec![oid_a.clone(), oid_b.clone()]);
        assert_eq!(decoded.parents_at(0), vec![oid_b.clone()]);
        assert_eq!(decoded.parents_at(1), vec![oid_a.clone(), oid_ext]);
        assert!(decode_cache(&encoded, "head", 42).is_none());
        assert!(decode_cache(&encoded, "all", 99).is_none());
        assert!(decode_cache(&encoded[..encoded.len() - 3], "all", 42).is_none());

        let mut bad_magic = encoded.clone();
        bad_magic[0] = b'X';
        assert!(decode_cache(&bad_magic, "all", 42).is_none());

        let sha_oid = Oid::new("1".repeat(64)).expect("sha256 oid");
        let mut sha_pos = HashMap::new();
        sha_pos.insert(sha_oid.clone(), 0);
        let sha_index = GraphIndex {
            view_key: "head".into(),
            generation: 1,
            order: vec![sha_oid.clone()],
            parent_offsets: vec![0, 0],
            parent_indices: Vec::new(),
            external_parents: HashMap::new(),
            positions: sha_pos,
        };
        let decoded_sha =
            decode_cache(&encode_cache(&sha_index), "head", 1).expect("SHA-256 索引往返应成功");
        assert_eq!(decoded_sha.order, vec![sha_oid]);
    }
}
