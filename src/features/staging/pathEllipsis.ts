/**
 * 扁平静态路径的尾段保留切分：把长路径拆成「可省略前缀 head + 固定尾段 tail」，
 * 让尾部文件名差异在窄列里始终可见，head 由 CSS ellipsis 收起。
 * 纯函数，不依赖 DOM，供 Node 原生测试直接验证。
 */
export interface PathDisplayParts {
  head: string;
  tail: string;
}

export function splitPathTail(
  fullPath: string,
  maxLength = 30,
  tailLength = 22,
): PathDisplayParts {
  const chars = Array.from(fullPath);
  if (tailLength <= 0 || chars.length <= maxLength || chars.length <= tailLength) {
    return { head: "", tail: fullPath };
  }
  const splitAt = chars.length - tailLength;
  return {
    head: chars.slice(0, splitAt).join(""),
    tail: chars.slice(splitAt).join(""),
  };
}
