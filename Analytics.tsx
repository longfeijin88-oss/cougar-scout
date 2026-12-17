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
        <div className="recent">
          <small>Recent totals</small>
          {home.reports.length
            ? home.reports.slice(-3).map((r) => (
                <span key={r.id}>
                  <small>{r.match.toUpperCase()}</small>
                  <b>{fmt(value(r, "total"))}</b>
                </span>
              ))
            : "No reports yet"}
        </div>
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
function scale(low: number, high: number) {
  const rough = (high - low) / 5;
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((n) => n * base >= rough)! * base;
  const first = Math.floor(low / step),
    last = Math.ceil(high / step);
  const ticks = Array.from({ length: last - first + 1 }, (_, i) =>
    Number(((first + i) * step).toPrecision(8)),
  );
  const fraction = (n: number) => (n / step - first) / (last - first);
  return { ticks, fraction };
}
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
  const unit = rating ? "rating" : "points";
  const data = list.map((t, i) => {
    const raw = t.reports.map((r) => value(r, k));
    const x = raw.filter((v) => v != null);
    const trend = raw.map((v, j) => {
      if (!rolling) return v;
      const recent = raw
        .slice(Math.max(0, j - 2), j + 1)
        .filter((n) => n != null);
      return recent.length === 3 ? mean(recent) : null;
    });
    return {
      t,
      raw,
      x,
      trend,
      color: colors[i],
      avg: mean(x),
      m: mode === 3 ? margin(x) : null,
      b: mode >= 2 ? box(x, mode === 3 ? 2 : 5) : null,
    };
  });
  const low = Math.min(0, ...data.map((d) => (d.avg ?? 0) - (d.m ?? 0)));
  const high = Math.max(
    rating ? 10 : 1,
    ...data.flatMap((d) =>
      mode === 0 ? [d.avg ?? 0] : [...d.x, (d.avg ?? 0) + (d.m ?? 0)],
    ),
  );
  const { ticks, fraction } = scale(low, high);
  const px = (v: number) => 10 + 340 * fraction(v);
  const py = (v: number) => 166 - 154 * fraction(v);
  const count = Math.max(1, ...data.map((d) => d.raw.length));
  const ordinal = (i: number) => 43 + (304 * i) / Math.max(1, count - 1);
  const noData = data.every((d) => !d.x.length);
  return (
    <section className="card aPlot">
      <div className="plot-title">
        <h3>{labels[k]}</h3>
        <small>{rating ? "Rating · 1–10" : "Points"}</small>
      </div>
      {noData ? (
        <p className="plot-empty">No {labels[k].toLowerCase()} observations</p>
      ) : (
        <>
          {mode === 1 &&
            (data.some((d) => d.trend.some((n) => n !== null)) ? (
              <svg
                className="trend"
                viewBox="0 0 360 208"
                role="img"
                aria-label={labels[k] + " by match order in " + unit}
              >
                {ticks.map((v) => (
                  <g key={v}>
                    <line
                      x1={36}
                      x2={350}
                      y1={py(v)}
                      y2={py(v)}
                      className="guide"
                    />
                    <text x={29} y={py(v) + 4} textAnchor="end">
                      {v}
                    </text>
                  </g>
                ))}
                <path d="M36 12 V166 H350" className="axis" />
                {Array.from(
                  { length: count },
                  (_, i) =>
                    (i === count - 1 ||
                      (i % Math.ceil(count / 7) === 0 &&
                        count - 1 - i >= Math.ceil(count / 14))) && (
                      <g key={i}>
                        <path d={`M${ordinal(i)} 166v5`} className="axis" />
                        <text x={ordinal(i)} y={184} textAnchor="middle">
                          {i + 1}
                        </text>
                      </g>
                    ),
                )}
                <text x={192} y={203} textAnchor="middle">
                  Match order
                </text>
                {data.map(({ t, color, trend }, i) => (
                  <g key={t.num} stroke={color}>
                    <path
                      fill="none"
                      strokeWidth="2.4"
                      strokeDasharray={
                        ["", "7 3", "2 3", "9 3 2 3", "12 4", "4 3"][i]
                      }
                      d={trend
                        .map((v, j) =>
                          v == null
                            ? ""
                            : (trend[j - 1] == null ? "M" : "L") +
                              ordinal(j) +
                              " " +
                              py(v),
                        )
                        .join(" ")}
                    />
                    {trend.map(
                      (v, j) =>
                        v != null && (
                          <circle
                            key={j}
                            cx={ordinal(j)}
                            cy={py(v)}
                            r={count > 30 ? 1.5 : 3.2}
                            fill={color}
                          >
                            <title>
                              {t.num} · {t.reports[j].match.toUpperCase()} ·{" "}
                              {fmt(v)} {unit}
                            </title>
                          </circle>
                        ),
                    )}
                  </g>
                ))}
              </svg>
            ) : (
              <p className="plot-empty">Needs three consecutive observations</p>
            ))}
          {data.map(({ t, avg, m, x, b, color }, i) => {
            const ci =
              m != null && avg != null
                ? fmt(avg - m) + " to " + fmt(avg + m)
                : null;
            const height = mode === 3 ? 56 : mode === 0 ? 32 : 38;
            const team = (
              <b style={{ color }}>
                {symbols[i]} &nbsp;{t.num}
              </b>
            );
            return (
              <div className="plot-row" key={t.num}>
                <div className="plot-label">
                  {team}
                  <span>
                    {avg === null ? (
                      "No data"
                    ) : (
                      <>
                        <strong>
                          {fmt(avg)}
                          {m != null ? " ± " + fmt(m) : ""}
                        </strong>{" "}
                        {rating ? "/ 10" : "pts"} <small>n = {x.length}</small>
                      </>
                    )}
                  </span>
                </div>
                {mode !== 1 && avg != null && (
                  <svg
                    width="100%"
                    height={height}
                    viewBox={`0 0 360 ${height}`}
                    preserveAspectRatio="none"
                    role="img"
                    aria-label={
                      `Team ${t.num}, mean ${fmt(avg)} ${unit}` +
                      (b
                        ? `, Q1 ${fmt(b.q1)}, median ${fmt(b.median)}, Q3 ${fmt(b.q3)}`
                        : "") +
                      (ci ? ", 95% interval " + ci : "")
                    }
                    style={{ color }}
                  >
                    {ticks.map((v) => (
                      <line
                        key={v}
                        className="guide"
                        x1={px(v)}
                        x2={px(v)}
                        y1={0}
                        y2={height}
                      />
                    ))}
                    {mode === 0 ? (
                      <>
                        <rect
                          x={10}
                          y={6}
                          width={340}
                          height={20}
                          rx={3}
                          fill="currentColor"
                          opacity=".07"
                        />
                        <rect
                          x={10}
                          y={6}
                          width={px(avg) - 10}
                          height={20}
                          rx={3}
                          fill="currentColor"
                        />
                      </>
                    ) : (
                      <>
                        {b && (
                          <g
                            className="box-mark"
                            stroke="currentColor"
                            strokeWidth={1.8}
                          >
                            <path
                              d={`M${px(b.low)} 18H${px(b.high)} M${px(b.low)} 11v14 M${px(b.high)} 11v14`}
                            />
                            <rect
                              x={px(b.q1)}
                              y={7}
                              width={px(b.q3) - px(b.q1)}
                              height={22}
                              fill="white"
                            />
                            <rect
                              x={px(b.q1)}
                              y={7}
                              width={px(b.q3) - px(b.q1)}
                              height={22}
                              fill="currentColor"
                              fillOpacity=".22"
                            />
                            <line
                              x1={px(b.median)}
                              x2={px(b.median)}
                              y1={6}
                              y2={30}
                              strokeWidth={3}
                            />
                          </g>
                        )}
                        {x.map(
                          (v, j) =>
                            (mode === 2 || !b || v < b.low || v > b.high) && (
                              <circle
                                key={j}
                                cx={px(v)}
                                cy={mode === 2 ? 18 + ((j % 3) - 1) * 4 : 18}
                                r={3.5}
                                fill="currentColor"
                                opacity=".8"
                              >
                                <title>{v}</title>
                              </circle>
                            ),
                        )}
                        {m != null && (
                          <g
                            className="mean-interval"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              d={`M${px(avg - m)} 44H${px(avg + m)} M${px(avg - m)} 39v10 M${px(avg + m)} 39v10`}
                            />
                            <path
                              d={`M${px(avg)} 38l6 6 -6 6 -6 -6Z`}
                              fill="currentColor"
                            />
                          </g>
                        )}
                      </>
                    )}
                  </svg>
                )}
                {mode === 3 && avg != null && (
                  <small className="ci-label">
                    {ci ? "95% CI · " + ci : "One observation · no interval"}
                  </small>
                )}
              </div>
            );
          })}
          {mode !== 1 && (
            <div className="number-axis">
              {ticks.map((v) => (
                <span key={v} style={{ left: fraction(v) * 100 + "%" }}>
                  {v}
                </span>
              ))}
            </div>
          )}
          <details className="observations">
            <summary>Match values &amp; notes</summary>
            {data.map(({ t, raw, b, trend }, i) => (
              <div key={t.num}>
                <b style={{ color: colors[i] }}>Team {t.num}</b>
                {b && (
                  <p>
                    Q1 {fmt(b.q1)} · Median {fmt(b.median)} · Q3 {fmt(b.q3)}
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
              </div>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
export function Compare(p: Props) {
  const [finding, setFinding] = useState(false),
    [mode, setMode] = useState(0),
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
      <div className="team-picker">
        <div className="row selected-teams">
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
          <div
            className="team-search"
            onFocus={() => setFinding(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setFinding(false);
            }}
          >
            <input
              aria-label="Find team"
              placeholder="Add team by number or name"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {(q || finding || list.length < 2) && (
              <div
                className="row suggestions"
                onMouseDown={(e) => e.preventDefault()}
              >
                {!choices.length && (
                  <small>
                    {q
                      ? "No matching teams"
                      : "Add teams in Scout or load an event in Matches."}
                  </small>
                )}
                {choices.slice(0, 6).map((t) => (
                  <button
                    key={t.num}
                    title={t.name}
                    onClick={() => {
                      toggle(p, t.num);
                      setFinding(false);
                      setQ("");
                    }}
                  >
                    + {t.num}
                    {q && " " + t.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {list.length < 2 && (
        <p className="muted">Select two to six teams to compare.</p>
      )}
      {list.length >= 2 && (
        <>
          <div className="plot-modes">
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
          {mode === 3 && (
            <div className="chart-key">
              <span>
                <i className="box-key" />
                Middle 50% · median line
              </span>
              <span>
                <i className="ci-key" />
                Mean and 95% confidence interval
              </span>
            </div>
          )}
          {mode === 2 && (
            <small>
              Each dot is a match. Boxes show the middle 50% after five
              observations.
            </small>
          )}
          {mode === 1 && (
            <small>
              Matches run from earliest to latest for each team. Missing scores
              break the line.
            </small>
          )}
          <div className="grid">
            {metrics.map((k) => (
              <Chart key={k} list={list} k={k} mode={mode} rolling={rolling} />
            ))}
          </div>
          {mode >= 2 && (
            <details className="chart-help">
              <summary>How to read these plots</summary>
              <p>
                Boxes span the first to third quartiles. The line inside is the
                median. Whiskers end at the outermost observations within 1.5
                times the interquartile range. Dots beyond are outliers.
              </p>
              {mode === 3 && (
                <p>
                  The diamond marks the mean. The capped line gives its
                  approximate 95% Student t confidence interval. With fewer than
                  two observations there is no interval. Small samples and
                  changing opponents can make these estimates unreliable.
                </p>
              )}
            </details>
          )}
          <details className="table-view">
            <summary>Full comparison table</summary>
            <Table p={p} list={list} />
          </details>
        </>
      )}
    </section>
  );
}
