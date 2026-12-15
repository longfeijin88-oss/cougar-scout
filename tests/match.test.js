import { test } from "node:test";
import assert from "node:assert/strict";
import { nextMatch, manualMatch, sides, status } from "../match.ts";
const teams = ["1", "2", "3", "4", "623", "6"];
const m = manualMatch("qm10", teams);

test("upcoming includes delayed games, never invents a result", () => {
  assert.equal(status({ ...m, time: 10, red: -1, blue: -1 }, 20), "Upcoming");
  assert.equal(status({ ...m, time: 40, red: 2, blue: 1 }, 20), "Upcoming");
  assert.equal(
    status({ ...m, time: 10, actual_time: 15, red: -1, blue: 0 }, 20),
    "Awaiting results",
  );
  assert.equal(
    status({ ...m, actual_time: 15, red: 0, blue: 0 }, 20),
    "Completed",
  );
  assert.equal(nextMatch([]), undefined);
  assert.equal(
    nextMatch([
      m,
      { ...m, key: "qm2", time: 10 },
      { ...m, key: "qm1", actual_time: 1 },
      { ...m, key: "sf1m1" },
    ]).key,
    "qm2",
  );
});

test("partners and opponent selection follows both alliances", () => {
  assert.deepEqual(sides(teams), {
    partners: ["4", "6"],
    opponents: ["1", "2", "3"],
    red: false,
  });
  assert.deepEqual(sides([...teams].reverse()), {
    partners: ["6", "4"],
    opponents: ["3", "2", "1"],
    red: true,
  });
  assert.equal(sides([]), null);
});

test("manual entry preserves set numbers, rejects duplicates", () => {
  assert.equal(manualMatch("SF2M1", teams).key, "sf2m1");
  assert.throws(() => manualMatch("sf2", teams));
  assert.throws(() =>
    manualMatch(
      "qm2",
      teams.map(() => "623"),
    ),
  );
});
