import { test } from "node:test";
import assert from "node:assert/strict";
import { lineup, myJobs, reportStatus, rotate } from "../rotation.ts";
const games = Array.from({ length: 8 }, (_, i) => ({
  key: "qm" + (i + 1),
  teams: ["1", "2", "3", "4", "5", "623"],
}));
const users = Array.from({ length: 8 }, (_, i) => "s" + i);
test("balance rotations and prevent duplicate stations", () => {
  const six = rotate(games.slice(0, 6), [], users.slice(0, 6), []);
  assert.equal(new Set(six.map((s) => s.owners.indexOf("s0"))).size, 6);
  const out = rotate(games, [], users, []);
  assert.equal(out.length, 8);
  assert(out.every((s) => new Set(s.owners).size === 6));
  assert(
    users.every((n) => out.filter((s) => s.owners.includes(n)).length === 6),
  );
  assert.deepEqual(rotate(games, out, users, []), out);
});
test("preserve existing assignments, completed matches and incoming reports", () => {
  const keep = lineup(games[0], ["s1", "", "", "", "", ""]);
  const report = { match: "qm1", num: "2", approved: true, station: "R2" };
  const out = rotate(
    [games[0], { ...games[1], red: 0, blue: 0 }],
    [keep],
    users,
    [report],
  );
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].owners.slice(0, 2), ["s1", ""]);
  assert.equal(reportStatus([report, report], games[0], 1), "Review");
  assert.equal(
    reportStatus([{ ...report, station: "B2" }], games[0], 1),
    "Review",
  );
  assert.equal(myJobs(games, out, "s1", []).length, 1);
  assert.equal(
    myJobs(games, out, "s1", [{ ...report, num: "1", station: "R1" }]).length,
    0,
  );
  const swap = { ...games[0], teams: games[0].teams.slice().reverse() };
  assert.deepEqual(myJobs([swap], out, "s1", []), []);
  assert.deepEqual(rotate([swap], out, users, []), out);
});
