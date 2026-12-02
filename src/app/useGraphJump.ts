import { useCallback, useEffect, useRef, useState } from "react";
import type { GraphLoader } from "../features/graph/useGraph";
import type { GraphScope } from "../shared/types";
import type { ViewMode } from "./useGlobalEsc";

interface UseGraphJumpParams {
  scope: GraphScope;
  firstParent: boolean;
  graph: GraphLoader;
  setScope: (scope: GraphScope) => void;
  setFirstParent: (value: boolean) => void;
  setMode: (mode: ViewMode) => void;
  setSelectedOid: (oid: string | null) => void;
  setFocusTarget: (target: { oid: string; seq: number } | null) => void;
}

/**
 * 从详情面板（父提交等）跳转到图谱中的任意提交。
 *
 * 当前视图已含该提交时直接按当前范围载入目标页；否则先切到「全量」并关闭仅主线过滤，
 * 等范围生效后再定位——非全量/仅主线视图只保证包含目标链提交，父提交或支线提交可能落在视野之外。
 */
export function useGraphJump({
  scope,
  firstParent,
  graph,
  setScope,
  setFirstParent,
  setMode,
  setSelectedOid,
  setFocusTarget,
}: UseGraphJumpParams) {
  const focusSeq = useRef(0);
  const [pending, setPending] = useState<string | null>(null);
  const jumpTo = graph.jumpTo;

  const locate = useCallback(
    async (oid: string) => {
      const ok = await jumpTo(oid);
      if (!ok) {
        return;
      }
      setSelectedOid(oid);
      focusSeq.current += 1;
      setFocusTarget({ oid, seq: focusSeq.current });
    },
    [jumpTo, setFocusTarget, setSelectedOid],
  );

  const jumpToOid = useCallback(
    (oid: string) => {
      setMode("graph");
      const inView = graph.view.rows.some(
        (row) => (row.commit?.oid ?? row.layout.oid) === oid,
      );
      if ((scope.kind === "all" && !firstParent) || inView) {
        setPending(null);
        void locate(oid);
        return;
      }
      setPending(oid);
      setScope({ kind: "all" });
      setFirstParent(false);
    },
    [firstParent, graph.view.rows, locate, scope.kind, setFirstParent, setMode, setScope],
  );

  useEffect(() => {
    if (!pending || scope.kind !== "all" || firstParent) {
      return;
    }
    setPending(null);
    void locate(pending);
  }, [firstParent, pending, scope.kind, locate]);

  return jumpToOid;
}
