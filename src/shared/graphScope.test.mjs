import assert from "node:assert/strict";
import test from "node:test";
import {
  filterableRefNames,
  normalizeScopeRefs,
  reconcileScopeRefs,
  scopeFromRefs,
  scopeKey,
  selectedScopeRefs,
  toggleScopeRef,
  visibleRowBadges,
} from "./graphScope.ts";

test("scopeKey generates canonical keys matching Rust view_key", () => {
  assert.equal(scopeKey({ kind: "head" }), "head");
  assert.equal(scopeKey({ kind: "local_branches" }), "local_branches");
  assert.equal(scopeKey({ kind: "all" }), "all");
  assert.equal(scopeKey({ kind: "branch", value: "main" }), "branch:main");
  assert.equal(scopeKey({ kind: "branches", value: ["main", "main"] }), "branch:main");
  assert.equal(
    scopeKey({ kind: "branches", value: ["origin/dev", "main", "", "origin/dev"] }),
    "branches:main\norigin/dev",
  );
  assert.equal(
    scopeKey({ kind: "branches", value: ["prod", "release/1.1.0"] }),
    scopeKey({ kind: "branches", value: ["release/1.1.0", "prod"] }),
  );
});

test("selectedScopeRefs, scopeFromRefs and toggleScopeRef handle 0 -> 1 -> 2 -> 1 -> 0 transitions", () => {
  assert.deepEqual(normalizeScopeRefs(["b", "a", "", "b"]), ["a", "b"]);
  assert.deepEqual(selectedScopeRefs({ kind: "head" }), []);
  assert.deepEqual(selectedScopeRefs({ kind: "local_branches" }), []);
  assert.deepEqual(selectedScopeRefs({ kind: "branch", value: "prod" }), ["prod"]);
  assert.deepEqual(
    selectedScopeRefs({ kind: "branches", value: ["test", "prod", "test"] }),
    ["prod", "test"],
  );

  assert.deepEqual(scopeFromRefs([]), { kind: "head" });
  assert.deepEqual(scopeFromRefs(["prod", "prod"]), { kind: "branch", value: "prod" });
  assert.deepEqual(scopeFromRefs(["test", "prod"]), {
    kind: "branches",
    value: ["prod", "test"],
  });

  const s1 = toggleScopeRef({ kind: "head" }, "prod");
  assert.deepEqual(s1, { kind: "branch", value: "prod" });

  const s2 = toggleScopeRef(s1, "origin/release-last");
  assert.deepEqual(s2, { kind: "branches", value: ["origin/release-last", "prod"] });

  const s3 = toggleScopeRef(s2, "prod");
  assert.deepEqual(s3, { kind: "branch", value: "origin/release-last" });

  const s4 = toggleScopeRef(s3, "origin/release-last");
  assert.deepEqual(s4, { kind: "head" });
});

test("reconcileScopeRefs drops deleted refs and falls back to head when all are gone", () => {
  const existing = filterableRefNames([
    { short_name: "main", kind: "local_branch" },
    { short_name: "origin/dev", kind: "remote_branch" },
    { short_name: "v1", kind: "tag" },
    { short_name: "HEAD", kind: "head" },
    { short_name: "other", kind: "other" },
  ]);
  assert.deepEqual([...existing].sort(), ["main", "origin/dev", "v1"]);

  assert.equal(reconcileScopeRefs({ kind: "head" }, existing), null);
  assert.equal(reconcileScopeRefs({ kind: "local_branches" }, existing), null);
  assert.equal(reconcileScopeRefs({ kind: "all" }, existing), null);
  assert.equal(reconcileScopeRefs({ kind: "branch", value: "main" }, existing), null);
  assert.equal(reconcileScopeRefs({ kind: "branch", value: "origin/dev" }, existing), null);
  assert.equal(reconcileScopeRefs({ kind: "branch", value: "v1" }, existing), null);

  assert.deepEqual(reconcileScopeRefs({ kind: "branch", value: "test-11" }, existing), {
    kind: "head",
  });
  assert.deepEqual(
    reconcileScopeRefs(
      { kind: "branches", value: ["origin/dev", "test-11", "main"] },
      existing,
    ),
    // 保留剩余引用并沿用规范化排序；单条剩余仍折叠为 branch。
    { kind: "branches", value: ["main", "origin/dev"] },
  );
  assert.deepEqual(
    reconcileScopeRefs({ kind: "branches", value: ["origin/dev", "test-11"] }, existing),
    { kind: "branch", value: "origin/dev" },
  );
  assert.deepEqual(
    reconcileScopeRefs({ kind: "branches", value: ["gone-a", "gone-b"] }, existing),
    { kind: "head" },
  );
});

test("visibleRowBadges filters badges according to graph scope", () => {
  const sampleRefs = [
    { name: "prod", kind: "local_branch", is_head: false },
    { name: "origin/prod", kind: "remote_branch", is_head: false },
    { name: "test", kind: "local_branch", is_head: true },
    { name: "origin/release-last", kind: "remote_branch", is_head: false },
    { name: "v1.0.0", kind: "tag", is_head: false },
  ];

  assert.equal(visibleRowBadges(sampleRefs, null).length, 5);
  assert.equal(visibleRowBadges(sampleRefs, { kind: "head" }).length, 5);
  assert.equal(visibleRowBadges(sampleRefs, { kind: "all" }).length, 5);

  assert.deepEqual(
    visibleRowBadges(sampleRefs, { kind: "local_branches" }).map((r) => r.name),
    ["prod", "test"],
  );
  assert.deepEqual(
    visibleRowBadges(sampleRefs, { kind: "branch", value: "prod" }).map((r) => r.name),
    ["prod"],
  );
  assert.deepEqual(
    visibleRowBadges(sampleRefs, { kind: "branches", value: ["test", "prod"] }).map((r) => r.name),
    ["prod", "test"],
  );
});
