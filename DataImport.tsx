import { useState } from "react";
import Papa from "papaparse";
import {
  formHeaders,
  decode,
  delimited,
  detect,
  inspect,
  keys,
  fields,
  type Sheet,
  type Mapping,
} from "./importer";
import type { Report, EventData } from "./model";
import { saveBatch } from "./records";
import "./importer.css";

function download(rows: string[][], name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      ["\ufeff", Papa.unparse(rows, { escapeFormulae: /^[\s]*[=+@-]/ })],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const letter = (i: number): string =>
  (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") +
  String.fromCharCode(65 + (i % 26));
type Props = {
  event: string;
  owner: string;
  data: EventData;
  existing: Report[];
  done: (count: number) => void;
};
export default function Importer(props: Props) {
  const [sheets, set] = useState<Sheet[]>([]),
    [index, select] = useState(0),
    [paste, type] = useState(""),
    [err, error] = useState(""),
    [busy, wait] = useState(false);
  async function read(f?: File) {
    error("");
    wait(true);
    set([]);
    try {
      const list = f
        ? await decode(f.name, await f.arrayBuffer())
        : [delimited(paste)];
      if (!list.length)
        throw Error("No supported table found. Try pasting spreadsheet cells.");
      set(list);
      select(0);
    } catch (e) {
      error(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="importer stack">
      <div className="row">
        <strong>Event · {props.event}</strong>
        <button
          onClick={() =>
            download(
              [keys.filter((k) => k !== "extra").map((k) => fields[k])],
              "cougar-template",
            )
          }
        >
          Download CSV template
        </button>
      </div>
      <small>
        Choose CSV, TSV, Excel (.xlsx), an HTML table or an email (.eml). Files
        stay on this device. Only confirmed reports sync.
      </small>
      <input
        aria-label="Choose data file"
        disabled={busy}
        type="file"
        accept=".eml,.csv,.xlsx,.tsv,.txt,.html,.htm"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) read(f);
          e.target.value = "";
        }}
      />
      <details>
        <summary>Paste spreadsheet cells</summary>
        <textarea
          rows={4}
          value={paste}
          onChange={(e) => type(e.target.value)}
          aria-label="Spreadsheet cells"
        />
        <button disabled={!paste.trim() || busy} onClick={() => read()}>
          Read cells
        </button>
      </details>
      {busy && "Reading tables…"}
      {err && <p role="alert">{err}</p>}
      {sheets.length > 1 && (
        <label>
          Worksheet or table{" "}
          <select value={index} onChange={(e) => select(+e.target.value)}>
            {sheets.map((s, i) => (
              <option key={i} value={i}>
                {s.name} ({s.rows.length})
              </option>
            ))}
          </select>
        </label>
      )}
      {sheets[index] && (
        <Preview key={index} {...props} sheet={sheets[index]} />
      )}
    </div>
  );
}
function Preview({
  sheet,
  event,
  existing,
  owner,
  data,
  done,
}: Props & { sheet: Sheet }) {
  const [keepUncertain, keep] = useState(false);
  const [guess] = useState(() => detect(sheet.rows));
  const [rows, set] = useState(sheet.rows),
    [header, toggle] = useState(guess.header),
    [mapping, map] = useState<Mapping>(guess.mapping),
    [search, find] = useState(""),
    [status, filter] = useState("all"),
    [sort, order] = useState(-1),
    [desc, reverse] = useState(false),
    [page, go] = useState(0),
    [busy, wait] = useState(false),
    [skip, exclude] = useState<number[]>([]);
  const offset = header ? 1 : 0;
  const body = rows.slice(offset);
  const labels = header ? rows[0] : guess.form ? formHeaders : [];
  const columns = Array.from(
    { length: Math.max(...rows.map((r) => r.length)) },
    (_, i) => letter(i) + (labels[i] ? " · " + labels[i] : ""),
  );
  const checked = inspect(
    body.filter((_, i) => !skip.includes(i)),
    mapping,
    event,
    data,
    existing,
    owner,
    guess.form,
    keepUncertain,
  );
  let pos = 0;
  const results = body.map((cells, index) =>
    skip.includes(index)
      ? { index, cells, errors: ["Excluded"], warnings: [], report: null }
      : { ...checked[pos++], index },
  );
  const ready = checked.filter((r) => !r.errors.length);
  const shown = results.filter(
    (r) =>
      (status === "all" ||
        (status === "issues"
          ? r.errors.length || r.warnings.length
          : !r.errors.length)) &&
      (!search ||
        r.cells.join(" ").toLowerCase().includes(search.toLowerCase())),
  );
  const collator = new Intl.Collator("en", {
    numeric: true,
    sensitivity: "base",
  });
  if (sort >= 0)
    shown.sort(
      (a, b) =>
        collator.compare(a.cells[sort] || "", b.cells[sort] || "") *
        (desc ? -1 : 1),
    );
  const last = Math.max(0, Math.ceil(shown.length / 20) - 1),
    current = Math.min(last, page);
  const preview = shown.slice(current * 20, current * 20 + 20);
  function edit(i: number, j: number) {
    const value = prompt(
      "Row " + (i + offset + 1) + " · " + columns[j],
      body[i][j] || "",
    );
    if (value === null) return;
    const copy = [...rows];
    copy[i + offset] = [...body[i]];
    copy[i + offset][j] = value.trim();
    set(copy);
  }
  async function save() {
    if (
      !confirm(
        "Save " +
          ready.length +
          " ready reports to " +
          event +
          " as " +
          owner +
          "? Filters only affect the preview and CSV. Unmapped columns and blocked rows will not be saved.",
      )
    )
      return;
    wait(true);
    try {
      await saveBatch(
        event,
        ready.map((r) => r.report),
      );
      done(ready.length);
    } catch (e) {
      alert(String(e));
      wait(false);
    }
  }
  return (
    <>
      <div className="row">
        <strong>
          {body.length} rows · {columns.length} columns
        </strong>
        <label>
          <input
            type="checkbox"
            checked={header}
            onChange={(e) => {
              toggle(e.target.checked);
              map(
                guess.form
                  ? guess.mapping
                  : e.target.checked
                    ? detect(rows).mapping
                    : {},
              );
              exclude([]);
              go(0);
            }}
          />{" "}
          First row is headers
        </label>
      </div>
      {guess.form && (
        <div className="notice">
          Team 623 form · G → Auto, J → Teleop. Defense 0 means unobserved.
          Ratings stay on their original scale. Climb, ranking points and other
          form details go in Notes without adding points.
        </div>
      )}
      <details open>
        <summary>Match columns to scouting fields</summary>
        <small>
          Use one row per robot per match. Numbers like 3 or Qual 3 become QM3.
          Ratings use 1–10. Blank scores stay unobserved. Missing stations use
          the schedule or Unknown.
        </small>
        <div className="imap">
          {keys.map((k) => (
            <label key={k}>
              {fields[k]}
              {["num", "match"].includes(k) ? " *" : ""}
              <select
                value={mapping[k] ?? -1}
                onChange={(e) => {
                  const m = { ...mapping };
                  if (+e.target.value < 0) delete m[k];
                  else m[k] = +e.target.value;
                  map(m);
                  go(0);
                }}
              >
                <option value={-1}>Ignore</option>
                {columns.map((c, i) => (
                  <option
                    key={i}
                    value={i}
                    disabled={
                      Object.values(mapping).includes(i) && mapping[k] !== i
                    }
                  >
                    {c} · {body.find((r) => r[i])?.[i]?.slice(0, 32)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </details>
      <label>
        <input
          type="checkbox"
          checked={keepUncertain}
          onChange={(e) => keep(e.target.checked)}
        />{" "}
        Keep estimates and ranges in Notes and leave those scores unobserved
      </label>
      <div className="row">
        <strong>
          {ready.length} ready · {body.length - ready.length} skipped
        </strong>
        <span>
          {checked.filter((x) => x.warnings.length).length} with warnings
        </span>
      </div>
      <div className="row">
        <input
          placeholder="Search all columns"
          aria-label="Search all columns"
          value={search}
          onChange={(e) => {
            find(e.target.value);
            go(0);
          }}
        />
        <select
          aria-label="Filter rows"
          value={status}
          onChange={(e) => {
            filter(e.target.value);
            go(0);
          }}
        >
          <option value="all">All rows</option>
          <option value="issues">Issues & warnings</option>
          <option value="ready">Ready</option>
        </select>
        <button
          disabled={!shown.length}
          onClick={() =>
            download(
              [labels.length ? labels : columns, ...shown.map((x) => x.cells)],
              event + "-sorted",
            )
          }
        >
          Export filtered CSV
        </button>
      </div>
      <small>
        Tap a column heading to sort, or a cell to correct it. Uncheck rows to
        skip. For duplicates, keep just one. The CSV retains all source columns.
      </small>
      <div className="itable">
        <table>
          <thead>
            <tr>
              <th>Keep</th>
              <th>Report preview</th>
              {columns.map((c, j) => (
                <th key={j}>
                  <button
                    onClick={() => {
                      order(j);
                      reverse(sort === j ? !desc : false);
                      go(0);
                    }}
                  >
                    {c}
                    {sort === j ? (desc ? " ↓" : " ↑") : " ↕"}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preview.map(({ index: i, cells, report: r, errors, warnings }) => (
              <tr key={i}>
                <td>
                  <label>
                    <input
                      type="checkbox"
                      checked={!skip.includes(i)}
                      onChange={() =>
                        exclude(
                          skip.includes(i)
                            ? skip.filter((x) => x !== i)
                            : [...skip, i],
                        )
                      }
                    />
                    {i + offset + 1}
                  </label>
                </td>
                <td>
                  {r && (
                    <>
                      <b>
                        {r.num} · {r.match.toUpperCase()}
                      </b>
                      <br />
                      Auto {r.auto ?? "—"} · Tele {r.tele ?? "—"}
                    </>
                  )}
                  <div>
                    {errors.length ? "Skip · " + errors.join(", ") : "Ready"}
                  </div>
                  {warnings.join(", ")}
                </td>
                {columns.map((_, j) => (
                  <td key={j}>
                    <button title={cells[j]} onClick={() => edit(i, j)}>
                      {cells[j] || "—"}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row">
        <button disabled={!current} onClick={() => go(current - 1)}>
          Previous
        </button>
        {shown.length} rows · {current + 1} / {last + 1}
        <button disabled={current >= last} onClick={() => go(current + 1)}>
          Next
        </button>
      </div>
      <small>
        Saving includes all ready rows across pages and search filters. Unmapped
        columns are excluded except the form details listed above. Existing
        reports and Trash are protected.
      </small>
      <button
        className="primary"
        disabled={!ready.length || busy}
        onClick={save}
      >
        Save {ready.length} ready reports
      </button>
    </>
  );
}
