import { nextMatch } from "./match";
import { usePlan } from "./plans";
import React, { useState } from "react";
import type { Common, Report } from "./model";
import {
  summary,
  labels,
  metrics,
  box,
  margin,
  mean,
  value,
  type Metric,
} from "./stats";
import "./analytics.css";
type Props = Common & {
  selected: string[];
  setSelected: (nums: string[]) => void;
  windowSize: number;
  level: string;
};
const fmt = (v: number | null) => (v == null ? "—" : v.toFixed(1));
function teams(p: Props) {
  const names = new Map<string, string>([["623", "Oakton Cougar Robotics"]]);
  for (const m of p.data.matches)
    for (const n of m.teams) if (n) names.set(n, "");
  for (const t of [...p.data.teams, ...p.rows])
    if (t.name || !names.has(t.num)) names.set(t.num, t.name);
  return [...names].map(([num, name]) => {
    const reports = p.rows.filter((r) => r.num === num && r.match !== "pit");
    const active = reports.filter((r) => !r.flags.includes("No-show"));
    const known = active.filter(
      (r) => r.end === "Success" || r.end === "Failed",
    );
    return {
      num,
      name,
      s: summary(reports, num),
      reports,
      miss: reports.length - active.length,
      broken: active.filter((r) => r.flags.includes("Breakdown")).length,
      end: known.filter((r) => r.end === "Success").length + "/" + known.length,
    };
  });
}
type Row = ReturnType<typeof teams>[number];
function exportCSV(p: Props, list: Row[]) {
  const data = [
    [
      "Event",
      "Level",
      "Last matches",
      "Team",
      "Name",
      ...metrics.flatMap((k) => [labels[k], labels[k] + " n"]),
      "Breakdowns",
      "No-shows",
      "Endgame successes / known",
    ],
    ...list.map((t) => [
      p.event,
      p.level,
      p.windowSize || "All",
      t.num,
      t.name,
      ...metrics.flatMap((k) => [fmt(t.s[k].mean), t.s[k].n]),
      t.broken,
      t.miss,
      t.end,
    ]),
  ];
  const csv = data
    .map((row) =>
      row
        .map(
          (x) =>
            '"' +
            String(x)
              .replace(/^([\s]*[=+@-])/, "'$1")
              .replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = p.event + "-averages.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
type Pick = { num: string; note: string; taken: boolean };
function Picks({ p, list }: { p: Props; list: Row[] }) {
  const [raw, write] = usePlan(p.event, "picks", "");
  let items: Pick[];
  try {
    items = JSON.parse(raw || "[]");
    if (
      !Array.isArray(items) ||
      items.some(
        (i) =>
          !i ||
          typeof i.num !== "string" ||
          typeof i.note !== "string" ||
          typeof i.taken !== "boolean",
      )
    )
      throw Error();
  } catch {
    return <div className="card">Cannot read the saved picklist.</div>;
  }
  function update(next: Pick[]) {
    write(JSON.stringify(next));
  }
  function up(i: number) {
    const next = items.slice();
    next.splice(i - 1, 0, ...next.splice(i, 1));
    update(next);
  }
  return (
    <details className="card">
      <summary>Alliance picklist · {items.length}</summary>
      <p className="muted">Private strategy notes.</p>
      <select
        value=""
        aria-label="Add to picklist"
        onChange={(e) =>
          update([...items, { num: e.target.value, note: "", taken: false }])
        }
      >
        <option value="" disabled>
          Add a team
        </option>
        {list
          .filter((t) => t.num !== "623" && !items.some((v) => v.num === t.num))
          .map((t) => (
            <option key={t.num} value={t.num}>
              {t.num} {t.name}
            </option>
          ))}
      </select>
      {items.map((v, i) => (
        <div className="row pickItem" key={v.num}>
          <b>
            {i + 1}. {v.num}
          </b>
          <input
            placeholder="Notes"
            aria-label={"Notes for " + v.num}
            value={v.note}
            onChange={(e) =>
              update(
                items.map((x) =>
                  x === v ? { ...v, note: e.target.value } : x,
                ),
              )
            }
          />
          <button onClick={() => up(i)} disabled={!i}>
            ↑ Move up
          </button>
          <button
            aria-pressed={v.taken}
            onClick={() =>
              update(
                items.map((x) => (x === v ? { ...v, taken: !v.taken } : x)),
              )
            }
          >
            {v.taken ? "✓ Selected" : "Available"}
          </button>
          <button onClick={() => update(items.filter((x) => x !== v))}>
            Remove
          </button>
        </div>
      ))}
    </details>
  );
}
function toggle(p: Props, n: string) {
  p.setSelected(
    p.selected.includes(n)
      ? p.selected.filter((v) => v !== n)
      : [...p.selected, n].slice(0, 6),
  );
}
function Table({
  p,
  list,
  select = false,
}: {
  p: Props;
  list: Row[];
  select?: boolean;
}) {
  return (
    <div className="atWrap">
      <table className="aTable">
        <thead>
          <tr>
            <th>Team</th>
            {metrics.map((k) => (
              <th key={k}>{labels[k]}</th>
            ))}
            <th>Breakdowns</th>
            <th>No-shows</th>
            <th>
              Endgame
              <br />
              success / attempts
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((t, i) => (
            <tr key={t.num}>
              <th>
                {select ? (
                  <label>
                    <input
                      type="checkbox"
                      aria-label={"Compare " + t.num}
                      checked={p.selected.includes(t.num)}
                      disabled={
                        p.selected.length >= 6 && !p.selected.includes(t.num)
                      }
                      onChange={() => toggle(p, t.num)}
                    />
                  </label>
                ) : (
                  <span style={{ color: colors[i] }}>{symbols[i]}</span>
                )}
                <button onClick={() => p.profile(t.num)}>{t.num}</button>
                <small>{t.name}</small>
                {!t.reports.length && <small>Unscouted</small>}
              </th>
              {metrics.map((k) => (
                <td key={k}>
                  {fmt(t.s[k].mean)}
                  <small>n = {t.s[k].n}</small>
                </td>
              ))}
              <td>{t.broken}</td>
              <td>{t.miss}</td>
              <td>{t.end === "0/0" ? "—" : t.end}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Averages(p: Props) {
  const [query, setQ] = useState(""),
    [sort, setSort] = useState("num");
  const list = teams(p),
    home = list.find((t) => t.num === "623")!;
  const next = nextMatch(p.data.matches);
  const filtered = list
    .filter((t) =>
      (t.num + " " + t.name).toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "num"
        ? +a.num - +b.num
        : sort === "coverage"
          ? a.reports.length - b.reports.length
          : (b.s[sort].mean ?? -1) - (a.s[sort].mean ?? -1),
    );
  const selected = Array.from(new Set(["623", ...p.selected]));
  return (
    <section className="analytics">
      <div className="card aHome">
        <div className="row">
          <span className="badge">Our Team</span>
          <button onClick={() => p.profile("623")}>623</button>
          <strong>Next · {next?.key.toUpperCase() || "TBD"}</strong>
        </div>
        <p>
          Recent totals　
          {home.reports
            .slice(-3)
            .map((r) => r.match.toUpperCase() + " " + fmt(value(r, "total")))
            .join("  →  ") || "No reports yet"}
        </p>
        <button
          className="gold"
          disabled={selected.length < 2 || selected.length > 6}
          onClick={() => p.compare(selected)}
        >
          Compare 623 with selected
        </button>
        {selected.length > 6 && <p>Choose up to five teams alongside 623.</p>}
      </div>
      {p.user.role !== "scout" && (
        <Picks key={p.event + p.user.id} p={p} list={list} />
      )}
      <div className="card">
        <div className="row aTools">
          <input
            aria-label="Search teams"
            placeholder="Team number or name"
            value={query}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            aria-label="Sort teams"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="num">Team number</option>
            <option value="coverage">Least scouted</option>
            {metrics.map((k) => (
              <option key={k} value={k}>
                {labels[k]} ↓
              </option>
            ))}
          </select>
          <button onClick={() => exportCSV(p, list)}>Export CSV</button>
        </div>
        <p className="muted">
          {list.filter((t) => !t.reports.length).length} unscouted ·{" "}
          {p.selected.length} of 6 selected
        </p>
        {filtered.length ? (
          <Table p={p} list={filtered} select />
        ) : (
          <p>No matching teams</p>
        )}
      </div>
    </section>
  );
}
const colors = [
  "#68152f",
  "#976208",
  "#006956",
  "#6e4298",
  "#353332",
  "#975229",
];
const symbols = ["●", "◆", "▲", "■", "✦", "✚"];
const modes = ["Averages", "Trends", "Distribution", "Mean uncertainty"];
function Chart({
  list,
  k,
  mode,
  rolling,
}: {
  list: Row[];
  k: Metric;
  mode: number;
  rolling: boolean;
}) {
  const rating = metrics.indexOf(k) > 2;
  const data = list.map((t) => {
    const raw = t.reports.map((r) => value(r, k));
    const x = raw.filter((v) => v != null);
    const trend = raw.map((v, i) =>
      rolling
        ? i < 2 || raw.slice(i - 2, i + 1).some((n) => n == null)
          ? null
          : mean(raw.slice(i - 2, i + 1) as number[])
        : v,
    );
    return { t, x, avg: mean(x), m: margin(x), b: box(x), trend, raw };
  });
  const low =
    mode === 3 ? Math.min(0, ...data.map((d) => (d.avg ?? 0) - (d.m ?? 0))) : 0;
  const high = Math.max(
    rating ? 10 : 1,
    ...data.flatMap((d) => [
      ...d.x,
      (d.avg ?? 0) + (mode === 3 ? (d.m ?? 0) : 0),
    ]),
  );
  const pos = (v: number) => 9 + (242 * (v - low)) / (high - low);
  return (
    <div className="card aPlot">
      <h3>{labels[k]}</h3>
      <small>
        {mode === 1 ? "Match order · " : ""}
        {mode === 1 && rating ? "1" : fmt(low)} – {fmt(high)}{" "}
        {rating ? "rating" : "pts"}
      </small>
      {data.map(({ t, avg, m, x, b, trend, raw }, i) => {
        const px = (j: number) => 9 + (242 * j) / Math.max(1, trend.length - 1);
        const py = (v: number) =>
          49 - (42 * (v - (rating ? 1 : 0))) / (high - (rating ? 1 : 0));
        return (
          <details key={t.num} style={{ color: colors[i] }}>
            <summary>
              <b>
                {symbols[i]} {t.num}
              </b>
              　{fmt(avg)}
              {mode === 3 &&
                (m == null ? " · Insufficient data" : " ± " + fmt(m))}
              　
              <small>
                n = {x.length}
                {mode === 3 && x.length < 5 ? " · small sample" : ""}
              </small>
              {x.length > 0 && (
                <svg
                  aria-hidden="true"
                  viewBox={mode === 1 ? "0 0 260 56" : "0 0 260 32"}
                >
                  <path
                    stroke="#ded8d5"
                    d={mode === 1 ? "M9 49H251" : "M9 16H251"}
                  />
                  {mode === 0 && (
                    <rect
                      x="9"
                      y="10"
                      width={pos(avg!) - 9}
                      height="12"
                      rx="3"
                    />
                  )}
                  {mode === 1 &&
                    trend.map((v, j) =>
                      v == null ? null : (
                        <g key={j}>
                          {trend[j - 1] != null && (
                            <line
                              x1={px(j - 1)}
                              x2={px(j)}
                              y1={py(trend[j - 1]!)}
                              y2={py(v)}
                              stroke="currentColor"
                              strokeWidth="2"
                            />
                          )}
                          <circle cx={px(j)} cy={py(v)} r="3.5" />
                        </g>
                      ),
                    )}
                  {mode === 2 && b && (
                    <g stroke="currentColor" strokeWidth="1.5">
                      <path
                        d={
                          "M" +
                          pos(b.low) +
                          " 8v16m0 -8H" +
                          pos(b.high) +
                          "m0 -8v16"
                        }
                      />
                      <rect
                        x={pos(b.q1)}
                        width={pos(b.q3) - pos(b.q1)}
                        y="4"
                        height="24"
                        fill="white"
                      />
                      <line
                        x1={pos(b.median)}
                        x2={pos(b.median)}
                        y1="4"
                        y2="28"
                        strokeWidth="3"
                      />
                    </g>
                  )}
                  {mode === 2 &&
                    x.map((v, j) => (
                      <circle
                        key={j}
                        r="3"
                        opacity=".73"
                        cx={pos(v)}
                        cy={10 + (j % 3) * 6}
                      />
                    ))}
                  {mode === 3 && (
                    <>
                      {m != null && (
                        <path
                          d={
                            "M" +
                            pos(avg! - m) +
                            " 8v16m0 -8H" +
                            pos(avg! + m) +
                            "m0 -8v16"
                          }
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                      )}
                      <circle cx={pos(avg!)} cy="16" r="5" />
                    </>
                  )}
                </svg>
              )}
            </summary>
            {mode === 2 && b && (
              <p>
                Whiskers {fmt(b.low)}, {fmt(b.high)} · Q1 {fmt(b.q1)} · Median{" "}
                {fmt(b.median)} · Q3 {fmt(b.q3)}
              </p>
            )}
            {mode === 3 && m != null && (
              <p>
                95% interval [{fmt(avg! - m)}, {fmt(avg! + m)}]
              </p>
            )}
            {t.reports.map((r, j) => (
              <p key={r.id}>
                <b>{r.match.toUpperCase()}</b> {fmt(raw[j])}
                {mode === 1 && rolling
                  ? " · Rolling " + fmt(trend[j])
                  : ""}{" "}
                {r.notes}
              </p>
            ))}
            {!t.reports.length && <p>Unscouted</p>}
          </details>
        );
      })}
    </div>
  );
}
export function Compare(p: Props) {
  const [mode, setMode] = useState(0),
    [rolling, setRolling] = useState(false),
    [q, setQ] = useState("");
  const all = teams(p),
    list = p.selected
      .map((n) => all.find((t) => t.num === n))
      .filter((t) => t != null);
  const choices = all.filter(
    (t) =>
      !p.selected.includes(t.num) &&
      (t.num + " " + t.name).toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <section className="analytics">
      <div className="card">
        <div className="row">
          {list.map((t, i) => (
            <button
              key={t.num}
              style={{ color: colors[i] }}
              onClick={() => toggle(p, t.num)}
              aria-label={"Remove " + t.num}
            >
              {symbols[i]} {t.num} ×
            </button>
          ))}
          {p.selected.length > 0 && (
            <button onClick={() => p.setSelected([])}>Clear</button>
          )}
        </div>
        {p.selected.length < 6 && (
          <>
            <input
              aria-label="Find team"
              placeholder="Find team by number or name"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <div className="row">
              {choices.slice(0, 6).map((t) => (
                <button
                  key={t.num}
                  title={t.name}
                  onClick={() => {
                    toggle(p, t.num);
                    setQ("");
                  }}
                >
                  + {t.num}
                  {q && " " + t.name}
                </button>
              ))}
            </div>
          </>
        )}
        {list.length < 2 ? (
          <p>
            Select two to six teams. Add teams in Scout or load an event in
            Matches.
          </p>
        ) : (
          <Table p={p} list={list} />
        )}
      </div>
      {list.length >= 2 && (
        <>
          <div className="row">
            {modes.map((m, i) => (
              <button
                key={m}
                className={mode === i ? "primary" : ""}
                aria-pressed={mode === i}
                onClick={() => setMode(i)}
              >
                {m}
              </button>
            ))}
          </div>
          {mode === 1 && (
            <button aria-pressed={rolling} onClick={() => setRolling(!rolling)}>
              {rolling ? "✓ " : ""}Three-match rolling mean
            </button>
          )}
          <p className="muted">
            {
              [
                "Bars start at zero.",
                "Each line follows that team’s matches. Missing values break the line. A rolling value needs three consecutive observations.",
                "Dots show every observation. With five or more, boxes show Q1, median and Q3 using linear interpolation at (n − 1)p. Whiskers reach the furthest values within 1.5 IQR. Dots beyond are outliers.",
                "Approximate 95% t intervals estimate the mean, not the next score. Small samples, changing roles, opponents and subjective ratings limit precision.",
              ][mode]
            }{" "}
            Tap a team row for match values and notes.
          </p>
          <div className="grid">
            {metrics.map((k) => (
              <Chart key={k} list={list} k={k} mode={mode} rolling={rolling} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
