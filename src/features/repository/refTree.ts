import type { RefDto } from "../../shared/types";

/** 引用列表过滤：保持完整名称与输入顺序，不按 `/` 拆分或重排。 */
export function filterRefs(refs: RefDto[], keyword: string): RefDto[] {
  const needle = keyword.trim().toLowerCase();
  if (!needle) {
    return refs;
  }
  return refs.filter(
    (ref) =>
      ref.short_name.toLowerCase().includes(needle) ||
      (ref.description ?? "").toLowerCase().includes(needle),
  );
}
