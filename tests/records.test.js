import { test } from "node:test";
import assert from "node:assert/strict";
import { merge, filter } from "../records.ts";
test("deduplicates repeated transfer, keeps revisions, isolates unresolved conflicts", () => {
  const r = {
    event: "2026local",
    id: "a",
    num: "623",
    match: "qm1",
    owner: "A",
    rev: 1,
    auto: 10,
  };
  let s = merge({ rows: [], history: [], queue: [] }, r, true);
  s = merge(s, r, true);
  assert.equal(s.queue.length, 1);
  s = merge(s, { ...r, rev: 2, auto: 20 }, true);
  assert.equal(s.history.length, 2);
  assert.equal(filter(s.rows, "Qualifications", 0)[0].auto, 20);
  s = merge(s, { ...r, id: "b", owner: "B" }, true);
  assert.equal(s.rows.length, 2);
  assert.equal(filter(s.rows, "Qualifications", 0).length, 0);
});
