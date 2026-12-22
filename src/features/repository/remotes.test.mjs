import assert from "node:assert/strict";
import test from "node:test";
import { remoteTrackingOids } from "./remotes.ts";

function ref(short_name, overrides = {}) {
  return {
    full_name: `refs/remotes/${short_name}`,
    short_name,
    kind: "remote_branch",
    target_oid: "a".repeat(40),
    is_head: false,
    ...overrides,
  };
}

test("returns an empty map when the branch has never been pushed", () => {
  const refs = [
    ref("origin/main"),
    ref("origin/prod-test3-old"),
    {
      full_name: "refs/heads/prod-test3",
      short_name: "prod-test3",
      kind: "local_branch",
      target_oid: "b".repeat(40),
      is_head: true,
    },
  ];
  assert.deepEqual(remoteTrackingOids(refs, "prod-test3"), {});
});

test("maps every remote tracking ref pointing at the exact branch name", () => {
  const refs = [
    ref("origin/prod-test3", { target_oid: "1".repeat(40) }),
    ref("upstream/prod-test3", { target_oid: "2".repeat(40) }),
    ref("origin/test3", { target_oid: "3".repeat(40) }),
  ];
  assert.deepEqual(remoteTrackingOids(refs, "prod-test3"), {
    origin: "1".repeat(40),
    upstream: "2".repeat(40),
  });
});

test("handles branch names containing slashes without matching other names", () => {
  const refs = [
    ref("origin/feature/login", { target_oid: "4".repeat(40) }),
    ref("origin/x/feature/login", { target_oid: "5".repeat(40) }),
    ref("origin/our-feature/login", { target_oid: "6".repeat(40) }),
  ];
  assert.deepEqual(remoteTrackingOids(refs, "feature/login"), {
    origin: "4".repeat(40),
  });
});
