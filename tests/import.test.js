import test from "node:test";
import assert from "node:assert/strict";
import {
  inspect,
  detect,
  delimited,
  tables,
  formHeaders,
} from "../importer.ts";
const data = { teams: [], matches: [] };
function parse(text, existing = []) {
  const { rows } = delimited(text);
  return inspect(
    rows.slice(1),
    detect(rows).mapping,
    "2026local",
    data,
    existing,
    "A",
  );
}
test("reordered headers, real zero, blank defense, event scope and duplicate protection", () => {
  const csv =
    'Teleop,Team,Match,Auto,Defense,Notes\n30,frc623,Qual 1,0,,"good, fast"';
  const [a] = parse(csv);
  assert.deepEqual(a.errors, []);
  assert.equal(a.report.auto, 0);
  assert.equal(a.report.defense, null);
  assert.equal(a.report.notes, "good, fast");
  assert.equal(a.report.match, "qm1");
  assert.equal(a.report.station, "Unknown");
  assert(parse(csv, [a.report])[0].errors.length);
  assert(parse(csv + "\n31,623,1,0,8,test").every((x) => x.errors.length));
  const issues = parse("Team\tMatch\tSpeed\tEvent\n623\t1\t12\t2026other")[0]
    .errors;
  assert(issues.includes("Different event"));
  assert(issues.includes("Robot speed"));
});
test("scouting form detects correct columns, preserves uncertainty and separates climb", () => {
  const cells = [
    "9/26/2026 10:00",
    "Blue 2",
    "623",
    "Cougars",
    "1",
    "Movement",
    "10",
    "",
    "0",
    "40-60",
    "3",
    "Energized",
    "Both",
    "Turret",
    "0",
    "4",
    "3",
    "5",
    "",
    "Test",
  ];
  const [sheet] = tables(
    "<table><tr>" +
      cells.map((x) => "<td>" + x + "</td>").join("") +
      "</tr></table>",
  );
  const guess = detect(sheet.rows);
  assert(guess.form);
  assert(detect([formHeaders, cells]).header);
  const [r] = inspect(
    sheet.rows,
    guess.mapping,
    "2026local",
    data,
    [],
    "A",
    true,
    true,
  );
  assert.equal(r.report.num, "623");
  assert.equal(r.report.station, "B2");
  assert.equal(r.report.auto, 10);
  assert.equal(r.report.tele, null);
  assert.equal(r.report.defense, null);
  assert.equal(r.report.accuracy, 5);
  assert.match(r.report.notes, /40-60/);
  assert.match(r.report.notes, /Climb/);
});
