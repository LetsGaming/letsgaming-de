import assert from "node:assert/strict";
import { test } from "node:test";
import { groupPaths, pathGroup } from "../src/analytics-pairs.js";

test("paths group by first segment", () => {
  assert.equal(pathGroup("/"), "/");
  assert.equal(pathGroup("/work"), "/work");
  assert.equal(pathGroup("/docs/api/auth"), "/docs");
});

test("grouped rows sum their members and expand to them", () => {
  const rows = groupPaths([
    { key: "/docs/a", count: 5 },
    { key: "/", count: 4 },
    { key: "/docs/b", count: 3 },
    { key: "/docs", count: 2 },
  ]);
  assert.deepEqual(rows[0], {
    key: "/docs",
    count: 10,
    children: [
      { key: "/docs/a", count: 5 },
      { key: "/docs/b", count: 3 },
      { key: "/docs", count: 2 },
    ],
  });
  assert.deepEqual(rows[1], { key: "/", count: 4 });
});

test("a group whose only member is itself has nothing to expand", () => {
  assert.deepEqual(groupPaths([{ key: "/work", count: 1 }]), [{ key: "/work", count: 1 }]);
});
