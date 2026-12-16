import Papa from "papaparse";
import { Parser } from "htmlparser2";
import PostalMime from "postal-mime";
import { stations, type Report, type EventData } from "./model.ts";
export const formHeaders = [
  "Timestamp",
  "Scouting Bot",
  "Team Name",
  "Team Number",
  "Match Number",
  "Auto",
  "Shooting/Human Player Points",
  "Unused",
  "Passing/Pushing (amount)",
  "Points Scored (amount)",
  "Climb (0 for no climb)",
  "Ranking points",
  "Field Advantages",
  "Shooter",
  "Defense (0 if N/A)",
  "Robot Speed",
  "Driver Skill",
  "Accuracy",
  "Issues",
  "Comments",
];
export type Sheet = { name: string; rows: string[][] };
export const fields = {
  num: "Team number",
  name: "Team name",
  match: "Match",
  station: "Station",
  auto: "Auto points",
  tele: "Teleop points",
  speed: "Robot speed",
  accuracy: "Accuracy",
  defense: "Defense",
  driver: "Driver skill",
  notes: "Notes",
  extra: "More notes",
  event: "Event key",
  flags: "Flags",
  start: "Start",
  end: "Endgame",
};
export type Key = keyof typeof fields;
export type Mapping = Partial<Record<Key, number>>;
export const keys = Object.keys(fields) as Key[];
const aliases: Record<Key, string[]> = {
  num: ["team", "frcteam", "teamno", "number", "robotnumber", "teamnum"],
  name: ["nickname", "robotname"],
  match: ["matchnumber", "matchid", "qual", "matchkey", "matchno", "matchnum"],
  station: ["scoutingbot", "alliancestation", "driverstation", "position"],
  auto: [
    "shootinghumanplayerpoints",
    "autopts",
    "autonomous",
    "autonomouspoints",
    "autoscore",
  ],
  tele: [
    "pointsscoredamount",
    "teleop",
    "teleoppoints",
    "teleopscore",
    "teleoppts",
    "teleoperatedpoints",
  ],
  speed: ["speedrating"],
  accuracy: ["accuracyrating"],
  defense: ["defense0ifna", "defence", "defenserating"],
  driver: ["driverskillrating", "driving"],
  notes: ["comments", "comment", "observations", "strategy"],
  extra: ["issues", "problems"],
  event: ["eventcode"],
  flags: [],
  start: ["startingposition"],
  end: ["endgameoutcome"],
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export function detect(rows: string[][]) {
  const mapping: Mapping = {};
  rows[0]?.forEach((v, i) => {
    const k = keys.find((k) =>
      [k, norm(fields[k]), ...aliases[k]].includes(norm(v)),
    );
    if (k && mapping[k] == null) mapping[k] = i;
  });
  const titled =
    rows[0]?.length === 20 &&
    [1, 3, 4, 6, 9, 14].every((i) => norm(rows[0][i]) === norm(formHeaders[i]));
  const form =
    rows[0]?.length === 20 &&
    rows.some(
      (r) => /^(trench|bump|both)$/i.test(r[12]) && /turret|fixed/i.test(r[13]),
    ) &&
    rows.slice(0, 8).some((r) => /^(red|blue) [1-3]$/i.test(r[1])) &&
    rows.some((r) => /^\d+[/]\d+[/]\d+ /.test(r[0]));
  if (form || titled)
    return {
      header: titled,
      mapping: {
        station: 1,
        name: 2,
        num: 3,
        match: 4,
        auto: 6,
        tele: 9,
        defense: 14,
        speed: 15,
        driver: 16,
        accuracy: 17,
        notes: 19,
        extra: 18,
      } as Mapping,
      form: true,
    };
  return { header: Object.keys(mapping).length >= 2, mapping, form: false };
}
function sheet(name: string, rows: string[][]): Sheet {
  if (!rows.length || !rows.some((r) => r.some(Boolean)))
    throw Error("Empty table.");
  if (rows.length > 5001 || rows.some((r) => r.length > 100))
    throw Error("Use up to 5,000 records and 100 columns per table.");
  return { name, rows };
}
export function delimited(text: string, name = "Pasted data") {
  const p = Papa.parse<string[]>(text, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", "\t", ";", "|"],
  });
  if (p.errors.some((x) => x.type === "Quotes"))
    throw Error("Check the quotation marks in the file.");
  return sheet(
    name,
    p.data.map((r) => r.map((v) => v.trim())),
  );
}
export function tables(html: string) {
  const out: Sheet[] = [];
  let row: string[] = [];
  let cell: string | null = null;
  let rows: string[][][] = [];
  // Stream text only. Never insert the email into the page or load external resources.
  const parser = new Parser({
    onopentag(t) {
      if (t === "table") rows.push([]);
      if (t === "tr") row = [];
      if (t === "th" || t === "td") cell = "";
      if (t === "br" && cell !== null) cell += " ";
    },
    ontext(s) {
      if (cell !== null) cell += s;
    },
    onclosetag(t) {
      if ((t === "td" || t === "th") && cell !== null) {
        row.push(cell.trim());
        cell = null;
      }
      if (t === "tr" && row.some(Boolean)) rows.at(-1)?.push(row);
      if (t === "table") {
        const table = rows.pop();
        if (table?.some((r) => r.length > 1))
          out.push(sheet("Table " + (out.length + 1), table));
      }
    },
  });
  parser.end(html);
  return out.sort((a, b) => b.rows.length - a.rows.length);
}
export async function decode(
  name: string,
  bytes: ArrayBuffer,
): Promise<Sheet[]> {
  if (bytes.byteLength > 8 * 1024 * 1024)
    throw Error("Choose a file under 8 MB.");
  if (/\.xlsx$/i.test(name)) {
    const read = (await import("read-excel-file/browser")).default;
    return (await read(bytes))
      .filter((s) => s.data.length)
      .map((s) =>
        sheet(
          s.sheet,
          s.data.map((r) =>
            r.map((v) =>
              v instanceof Date ? v.toISOString() : String(v ?? "").trim(),
            ),
          ),
        ),
      );
  }
  if (/\.eml$/i.test(name)) {
    const email = await PostalMime.parse(bytes);
    const result = tables(email.html || "");
    for (const a of email.attachments)
      if (
        a.filename &&
        /\.(csv|xlsx|tsv)$/i.test(a.filename) &&
        a.content instanceof ArrayBuffer
      )
        result.push(...(await decode(a.filename, a.content)));
    if (!result.length && email.text && /\t|,.*,/m.test(email.text))
      result.push(delimited(email.text));
    return result;
  }
  const text = new TextDecoder().decode(bytes);
  if (/\.html?$/i.test(name)) return tables(text);
  return [delimited(text, name)];
}
export function inspect(
  rows: string[][],
  map: Mapping,
  event: string,
  data: EventData,
  existing: Report[],
  owner: string,
  form = false,
  keepUncertain = false,
) {
  const taken = new Set(existing.map((x) => x.num + "/" + x.match));
  const names = new Map(data.teams.map((t) => [t.num, t.name]));
  const matches = new Map(data.matches.map((m) => [m.key, m.teams]));
  const seen = new Map<string, number>();
  const results = rows.map((cells, index) => {
    const errors: string[] = [],
      warnings: string[] = [];
    const val = (k: Key) => (cells[map[k] ?? -1] || "").trim();
    let num = val("num").replace(/^frc/i, ""),
      name = val("name");
    if (!/^\d+$/.test(num) && /^\d+$/.test(name)) {
      [num, name] = [name, num];
      warnings.push("Swapped team fields");
    }
    if (!/^[1-9]\d{0,4}$/.test(num)) errors.push("Team number");
    if (val("event") && val("event") !== event) errors.push("Different event");
    if (!name || /^(idk|unknown|n\/a)$/i.test(name))
      name = names.get(num) || "Team " + num;
    const match = val("match")
      .toLowerCase()
      .replace(event + "_", "")
      .replace(/[ #]/g, "")
      .replace(/^(qualification|qual|qm|q|match)/, "qm")
      .replace(/^practice/, "pm")
      .replace(/^([0-9]+)$/, "qm$1")
      .replace(/^(qm|pm)0+/, "$1");
    if (
      !/^(qm|pm|(?:ef|qf|sf|f)[1-9]\d*m)[1-9]\d*$/.test(match) ||
      match.length > 40
    )
      errors.push("Match ID");
    const key = num + "/" + match;
    if (taken.has(key)) errors.push("Already saved or in Trash");
    if (!errors.length) seen.set(key, (seen.get(key) || 0) + 1);
    const lineup = matches.get(match);
    let station = val("station")
      .toUpperCase()
      .replace(/RED/, "R")
      .replace(/BLUE/, "B")
      .replace(/[- ]/g, "");
    if (!stations.includes(station)) {
      if (station) warnings.push("Invalid station");
      station = stations[lineup?.indexOf(num) ?? -1] || "Unknown";
    }
    if (lineup && lineup[stations.indexOf(station)] !== num)
      errors.push("Schedule mismatch");
    const uncertain: string[] = [];
    function score(k: Key, rating = false) {
      const v = val(k);
      if (form && k === "defense" && /^0(\.0+)?$/.test(v)) return null;
      if (!v || /^(n\/a|unknown|not observed|—|-)$/i.test(v)) return null;
      if (
        keepUncertain &&
        !rating &&
        !/^\d+(\.0+)?$/.test(v) &&
        !/^[-+]?[\d.]+$/.test(v)
      ) {
        uncertain.push(fields[k] + ": " + v);
        warnings.push(fields[k] + " saved as text");
        return null;
      }
      if (
        !/^\d+(\.0+)?$/.test(v) ||
        +v < (rating ? 1 : 0) ||
        +v > (rating ? 10 : 9999)
      ) {
        errors.push(fields[k]);
        return null;
      }
      return +v;
    }
    const details = form
      ? [0, 5, 8, 10, 11, 12, 13]
          .filter((i) => cells[i] && !Object.values(map).includes(i))
          .map((i) => formHeaders[i] + ": " + cells[i])
      : [];
    const notes = [
      val("notes"),
      val("extra") ? "Issues: " + val("extra") : "",
      ...details,
    ]
      .filter(Boolean)
      .join(" · ");
    const flags = val("flags")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const report: Report = {
      id: "",
      rev: 1,
      at: 0,
      owner,
      event,
      num,
      name,
      match,
      station,
      auto: score("auto"),
      tele: score("tele"),
      speed: score("speed", true),
      accuracy: score("accuracy", true),
      driver: score("driver", true),
      defense: score("defense", true),
      notes,
      flags,
      start: val("start") || "Unknown",
      end: val("end") || "Unknown",
    };
    report.notes = [notes, ...uncertain].filter(Boolean).join(" · ");
    if (
      flags.length > 20 ||
      name.length > 120 ||
      [name, report.notes, report.start, report.end, ...flags].some(
        (x) => x.length > 2000 || x.includes("\0"),
      )
    )
      errors.push("Invalid or oversized text");
    if (
      [
        report.auto,
        report.tele,
        report.speed,
        report.accuracy,
        report.defense,
        report.driver,
      ].every((x) => x === null) &&
      !notes &&
      !flags.length &&
      !uncertain.length &&
      !val("end") &&
      !val("start")
    )
      errors.push("No mapped observations");
    return { index, cells, report, key, errors, warnings };
  });
  for (const r of results)
    if ((seen.get(r.key) || 0) > 1) r.errors.push("Duplicate team + match");
  return results;
}
