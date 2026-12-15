import test from "node:test";
import assert from "node:assert/strict";
import { summary, margin, box } from "../stats.ts";
const rows = [
  { num: "623", match: "qm1", auto: 10, tele: 30, flags: [], defense: null },
  { num: "623", match: "qm2", auto: 20, tele: 50, flags: [], defense: 8 },
];
test("Match means preserve paired totals and skip missing ratings", () => {
  const s = summary(rows, "623");
  assert.deepEqual([s.auto.mean, s.tele.mean, s.total.mean], [15, 40, 55]);
  assert.deepEqual(s.defense, { mean: 8, n: 1 });
  assert.equal(summary(rows, "2").auto.mean, null);
});
test("Partial zero, no-show and pit", () => {
  const s = summary(
    [
      ...rows,
      { ...rows[0], auto: 0, tele: null, flags: ["Breakdown"] },
      { ...rows[0], flags: ["No-show"] },
      { ...rows[0], match: "pit" },
    ],
    "623",
  );
  assert.equal(s.auto.mean, 10);
  assert.equal(s.total.mean, 55);
});
test("Student t, type 7 quartiles and outlier fence", () => {
  assert.equal(margin([8]), null);
  assert.ok(Math.abs(margin([10, 20]) - 63.531) < 0.001);
  assert.equal(box([1, 2]), null);
  assert.deepEqual(box([100, 0, 2, 3, 1]), {
    low: 0,
    q1: 1,
    median: 2,
    q3: 3,
    high: 3,
  });
});
