import assert from "node:assert/strict";
import test from "node:test";
import { selectCommitRange, toggleCommitSelection } from "./commitSelection.ts";

const ORDER = ["c1", "c2", "c3", "c4", "c5"];

test("direct point-select sorts selected commits oldest-first", () => {
  let state = { oids: [], anchor: "c1" };
  state = toggleCommitSelection(state, "c4", ORDER, { includeAnchor: false });
  assert.deepEqual(state, { oids: ["c4"], anchor: "c4" });

  state = toggleCommitSelection(state, "c2", ORDER, { includeAnchor: false });
  assert.deepEqual(state, { oids: ["c4", "c2"], anchor: "c2" });

  let reverseOrder = { oids: [], anchor: null };
  reverseOrder = toggleCommitSelection(reverseOrder, "c1", ORDER, { includeAnchor: false });
  reverseOrder = toggleCommitSelection(reverseOrder, "c3", ORDER, { includeAnchor: false });
  assert.deepEqual(reverseOrder, { oids: ["c3", "c1"], anchor: "c3" });

  state = toggleCommitSelection(state, "c4", ORDER, { includeAnchor: false });
  assert.deepEqual(state, { oids: ["c2"], anchor: "c2" });

  // 移除当前锚点时，锚点回退到剩余最后一个选中项。
  state = toggleCommitSelection(state, "c2", ORDER, { includeAnchor: false });
  assert.deepEqual(state, { oids: [], anchor: null });
});

test("Alt+click seeds selection oldest-first from existing plain-click anchor", () => {
  let state = { oids: [], anchor: "c1" };
  state = toggleCommitSelection(state, "c3", ORDER, { includeAnchor: true });
  assert.deepEqual(state, { oids: ["c3", "c1"], anchor: "c3" });

  // 锚点就是目标自身时不重复加入。
  const same = toggleCommitSelection({ oids: [], anchor: "c2" }, "c2", ORDER, {
    includeAnchor: true,
  });
  assert.deepEqual(same, { oids: ["c2"], anchor: "c2" });
});

test("Shift range selection supports forward, reverse, and continuation oldest-first", () => {
  const forward = selectCommitRange({ oids: [], anchor: "c2" }, "c4", ORDER);
  assert.deepEqual(forward, { oids: ["c4", "c3", "c2"], anchor: "c2" });

  const reverse = selectCommitRange({ oids: [], anchor: "c4" }, "c2", ORDER);
  assert.deepEqual(reverse, { oids: ["c4", "c3", "c2"], anchor: "c4" });

  // 先点选 c1 再点选 c3，随后 Shift+点击 c5，锚点延伸后整体仍按从旧到新排列。
  let mixed = { oids: [], anchor: null };
  mixed = toggleCommitSelection(mixed, "c1", ORDER);
  mixed = toggleCommitSelection(mixed, "c3", ORDER);
  mixed = selectCommitRange(mixed, "c5", ORDER);
  assert.deepEqual(mixed, { oids: ["c5", "c4", "c3", "c1"], anchor: "c3" });
});
