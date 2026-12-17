import { test } from "node:test";
import assert from "node:assert/strict";
import { merge, filter, localState } from "../records.ts";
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

test("local trash survives new entries and prevents QR replay or double counting", () => {
  const r = {
    id: "a",
    num: "623",
    match: "qm1",
    rev: 1,
    owner: "scout",
    auto: 10,
  };
  let s = merge({ rows: [], queue: [], history: [] }, r, false);
  s = localState(s, r, "delete");
  assert.equal(s.rows.length, 0);
  assert.throws(() => merge(s, r, false), /Trash/);
  s = merge(s, { ...r, id: "other" }, false);
  assert.equal(s.trash.length, 1);
  s = localState(s, r, "restore");
  assert.equal(s.trash.length, 0);
  assert.equal(s.rows.length, 2);
  assert.equal(filter(s.rows, "Qualifications", 0).length, 0);
  assert.throws(() => localState(s, r, "purge"), /changed/);
  s = localState(s, r, "delete");
  s = localState(s, s.trash[0], "purge");
  assert.equal(s.trash.length, 0);
  assert.deepEqual(
    s.history.map((x) => x.id),
    ["other"],
  );
  assert.throws(() => merge(s, r, false), /permanently/);
});
