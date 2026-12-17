import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { stations, type Common, type EventData } from "./model";
import {
  bySchedule,
  home,
  manualMatch,
  nextMatch,
  sides,
  status,
} from "./match";
import { summary, value } from "./stats";
import type { Match, Report } from "./model";
import { changed, type Slot } from "./rotation";
import { usePlan } from "./plans";
import "./matches.css";

function Strategy({ event, id }: { event: string; id: string }) {
  const [value, setValue] = usePlan(event, "match-" + id, "");
  return (
    <textarea
      aria-label={"Strategy for " + id}
      maxLength={1200}
      value={value}
      onChange={(e) => setValue(e.target.value)}
    />
  );
}

function StrategyPanel({ event, id }: { event: string; id: string }) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) setOpened(true);
      }}
    >
      <summary>Private drive team strategy</summary>
      {opened && <Strategy event={event} id={id} />}
    </details>
  );
}

type Props = Common & {
  coverage: (key: string) => void;
  slots: Slot[];
  matchKey: string;
  selectMatch: (key: string) => void;

  update: (data: EventData) => void;
  refresh: () => void;
};
const tba = "https://www.thebluealliance.com";
const filters = ["Upcoming", "Completed", "Playoffs", "All event matches"];

function AddMatch({
  data,
  update,
  done,
}: Pick<Props, "data" | "update"> & { done: (key: string) => void }) {
  const [error, setError] = useState("");
  return (
    <form
      className="card match-add"
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        try {
          const m = manualMatch(
            String(values.get("key")),
            stations.map((s) => String(values.get(s))),
          );
          if (data.matches.some((x) => x.key === m.key))
            throw Error("Match already scheduled. Choose another ID.");
          update({
            ...data,
            matches: [...data.matches, m].sort(bySchedule),
            teams: [
              ...data.teams,
              ...m.teams
                .filter((num) => !data.teams.some((t) => t.num === num))
                .map((num) => ({ num, name: "" })),
            ],
          });
          done(m.key);
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <label>
        Match ID
        <input
          autoComplete="off"
          name="key"
          placeholder="qm1 or sf1m1"
          required
        />
      </label>
      <div>
        {stations.map((s) => (
          <label key={s}>
            {s}
            <input inputMode="numeric" name={s} placeholder="Team #" required />
          </label>
        ))}
      </div>
      <small>Stored locally. Publish assignments to share this lineup.</small>
      {error && <span role="alert">{error}</span>}
      <button className="primary">Add match</button>
    </form>
  );
}

export default function Matches({
  event,
  data,
  user,
  rows,
  profile,
  compare,
  scout,
  update,
  refresh,
  coverage,
  slots,
  matchKey,
  selectMatch,
}: Props) {
  const [mode, setMode] = useState(
    matchKey || !nextMatch(data.matches) ? 3 : 0,
  );
  const [add, setAdd] = useState(false);
  const [now, tick] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now() / 1000), 30000);
    return () => clearInterval(timer);
  }, []);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: data.zone || "UTC",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const time = (t?: number) => (t ? fmt.format(t * 1000) : "TBD");
  const next = nextMatch(data.matches);
  const matches = data.matches
    .filter((m) => {
      if (mode === 3) return true;
      if (!m.teams.includes(home)) return false;
      if (mode === 2) return /^(ef|qf|sf|f)/.test(m.key);
      return (
        m.key.startsWith("qm") &&
        (status(m, now) === "Completed") === (mode === 1)
      );
    })
    .sort((a, b) => (mode === 1 ? bySchedule(b, a) : bySchedule(a, b)));
  if (mode === 0 && next)
    matches.sort((a, b) => Number(b === next) - Number(a === next));
  const match = matches.find((m) => m.key === matchKey) || matches[0];
  const plan = slots.find((s) => s.key === match?.key);
  return (
    <section className="match-list">
      <div className="row match-tools">
        <select
          aria-label="Schedule filter"
          value={mode}
          onChange={(e) => {
            setMode(+e.target.value);
            selectMatch("");
          }}
        >
          {filters.map((f, i) => (
            <option key={f} value={i}>
              {i === 3 ? f : "623 · " + f}
            </option>
          ))}
        </select>
        {match && (
          <select
            aria-label="Select match"
            value={match.key}
            onChange={(e) => selectMatch(e.target.value)}
          >
            {matches.map((m) => (
              <option key={m.key} value={m.key}>
                {m.key.toUpperCase()} ·{" "}
                {m === next ? "Up next" : status(m, now)}
              </option>
            ))}
          </select>
        )}
        <button onClick={refresh}>Refresh</button>
        <button aria-expanded={add} onClick={() => setAdd(!add)}>
          {add ? "Cancel" : "+ Manual match"}
        </button>
      </div>
      {add && (
        <AddMatch
          data={data}
          update={update}
          done={(key) => {
            setMode(3);
            selectMatch(key);
            setAdd(false);
          }}
        />
      )}
      {!match ? (
        <div className="card empty-state">
          <h2>
            {data.matches.length
              ? "No matches in this view"
              : "Build your lineup"}
          </h2>
          <p>
            {data.matches.length
              ? "Select All event matches to see the full schedule."
              : "Load an event or add a manual match to see all six robots."}
          </p>
          <button
            className="primary"
            onClick={() => (data.matches.length ? setMode(3) : refresh())}
          >
            {data.matches.length
              ? "Show all matches"
              : event.endsWith("local")
                ? "Event settings"
                : "Refresh schedule"}
          </button>
        </div>
      ) : (
        <>
          <div className="line matchup-head">
            <div>
              <div className="cap stripe">
                {match === next ? "Up next" : status(match, now)} ·{" "}
                {time(match.predicted_time || match.time)}
                {match.predicted_time ? " estimated" : ""}
              </div>
              <h2>
                Match <em>{match.key.toUpperCase()}</em>
              </h2>
              {status(match, now) === "Completed" && (
                <b>
                  Official · Red {match.red} – Blue {match.blue}
                </b>
              )}
            </div>
            <button onClick={() => coverage(match.key)}>
              {changed(match, plan)
                ? "Review lineup"
                : (plan?.owners.filter(Boolean).length || 0) +
                  " / 6 assigned"}{" "}
              →
            </button>
          </div>
          <Brief
            key={match.key + match.teams.join("-")}
            m={match}
            data={data}
            rows={rows}
            profile={profile}
            scout={scout}
            compare={compare}
          />
          {user.role !== "scout" && (
            <StrategyPanel key={match.key} event={event} id={match.key} />
          )}
          {!event.endsWith("local") && (
            <a
              href={tba + "/match/" + event + "_" + match.key}
              target="_blank"
              rel="noreferrer"
            >
              Official match <ExternalLink size={15} />
            </a>
          )}
        </>
      )}
      <div className="row">
        <small>
          {data.updated
            ? "Schedule refreshed " + fmt.format(data.updated)
            : "Manual or shared lineup"}
        </small>
        <a
          href={event.endsWith("local") ? tba : tba + "/event/" + event}
          target="_blank"
          rel="noreferrer"
        >
          The Blue Alliance <ExternalLink size={15} />
        </a>
      </div>
    </section>
  );
}
const field = (
  <svg
    className="drawing"
    viewBox="0 0 540 270"
    preserveAspectRatio="none"
    fill="none"
    aria-hidden="true"
  >
    <g stroke="#fff" strokeOpacity=".29" strokeWidth="1.2">
      <path d="M0 26L26 1H514L539 26V244L514 269H26L1 244Z" />
      <path d="M270 0V270" strokeDasharray="5 6" />
      <path d="M105 0v270M435 0v270M212 0v270M328 0v270" opacity=".37" />
      <path d="M1 104h24v62H1M539 104h-24v62h24M248 0v18h44V0M248 270v-18h44v18M230 60h80M230 210h80" />
      <path d="M246 110L270 96L294 110V160L270 174L246 160Z" fill="#321c29" />
      <path d="M235 22v36l-10 10v25m80-71v36l10 10v25M235 248v-36l-10-10v-25m80 71v-36l10-10v-25" />
    </g>
    <path d="M2 28v214" stroke="#ef6473" strokeWidth="4" />
    <path d="M538 28v214" stroke="#659bf3" strokeWidth="4" />
  </svg>
);
const robot = (
  <svg
    viewBox="0 0 40 40"
    aria-hidden="true"
    stroke="currentColor"
    strokeWidth="1.7"
    fill="none"
  >
    <rect x="7" y="6" width="26" height="28" rx="3" />
    <path d="M12 6V2H5v11h2m21-7V2h7v11h-2M12 34v4H5V27h2m21 7v4h7V27h-2M7 16h26M7 25h26M13 16l14 9m0-9l-14 9M14 10h12M14 30h12" />
  </svg>
);
function Plot({ reports }: { reports: Report[] }) {
  const chart = reports.filter((r) => value(r, "total") !== null).slice(-5);
  if (!chart.length)
    return <p className="empty-plot">No paired Auto and Teleop scores yet.</p>;
  const high = Math.max(10, ...chart.map((r) => value(r, "total")!));
  const step =
      Math.ceil(high / 5 / (high <= 25 ? 1 : 5)) * (high <= 25 ? 1 : 5),
    scale = 120 / (step * 5),
    dx = 280 / chart.length,
    w = Math.min(39, dx * 0.62);
  return (
    <svg
      className="chart"
      role="img"
      aria-label={
        "Recent points. " +
        chart.map((r) => r.match + " " + value(r, "total")).join(", ")
      }
      viewBox="0 0 336 170"
    >
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <g key={i}>
          <path
            d={`M40 ${140 - i * 24}H326`}
            stroke="#ded8d7"
            strokeDasharray={i ? "3 3" : "none"}
          />
          <text
            x="34"
            y={144 - i * 24}
            fontSize="10"
            textAnchor="end"
            fill="#685e62"
          >
            {step * i}
          </text>
        </g>
      ))}
      {chart.map((r, j) => {
        const a = r.auto!,
          b = r.tele!,
          x = 43 + (j + 0.5) * dx;
        return (
          <g key={r.id} transform={`translate(${x},140)`}>
            <title>
              {r.match.toUpperCase()} · Auto {a} · Teleop {b}
            </title>
            <rect
              x={-w / 2}
              width={w}
              height={a * scale}
              y={-a * scale}
              fill="#600f2b"
            />
            <rect
              x={-w / 2}
              width={w}
              height={b * scale}
              y={-(a + b) * scale}
              fill="#ffc84a"
            />
            <text
              textAnchor="middle"
              fontSize="12"
              fontWeight="800"
              y={-(a + b) * scale - 6}
            >
              {a + b}
            </text>
            <text textAnchor="middle" fontSize="11" fill="#65585c" y="18">
              {r.match.toUpperCase()}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
const fmtScore = (v: number | null) => (v == null ? "—" : v.toFixed(1));
function Brief({
  m,
  data,
  rows,
  scout,
  profile,
  compare,
}: { m: Match } & Pick<
  Common,
  "data" | "rows" | "scout" | "profile" | "compare"
>) {
  const [sel, choose] = useState(Math.max(0, m.teams.indexOf(home)));
  const teams = m.teams.map((num) => {
    const reports = rows.filter((r) => r.num === num && r.match !== "pit");
    return {
      num,
      name: data.teams.find((t) => t.num === num)?.name,
      reports,
      stats: summary(reports, num),
    };
  });
  const t = teams[sel],
    note = t?.reports.findLast((r) => r.notes.trim()),
    side = sides(m.teams);
  if (!t || teams.length !== 6) return <p>Waiting for a complete lineup.</p>;
  const max = Math.max(1, ...teams.map((r) => r.stats.total.mean || 0));
  return (
    <>
      <div className="brief-layout">
        <section className="arena">
          <div className="line">
            <span>Red alliance</span>
            <span>Blue alliance</span>
          </div>
          <div className="field">
            {field}
            <div className="vs">VS</div>
            {[0, 3, 1, 4, 2, 5].map((i) => (
              <button
                key={i}
                disabled={!teams[i].num}
                className={
                  "robot " + (i > 2 ? "blue " : "") + (i === sel ? "on" : "")
                }
                onClick={() => choose(i)}
                aria-pressed={i === sel}
                aria-label={stations[i] + " Team " + teams[i].num}
              >
                <small>{stations[i]}</small>
                <b className="num">{teams[i].num || "TBD"}</b>
                {robot}
              </button>
            ))}
          </div>
          <p className="hint">
            Select a team to see scores and the latest scout note.
          </p>
        </section>
        <section className="panel" aria-live="polite">
          <div className="line">
            <span className="cap">
              {stations[sel]} · {t.name || "Team " + t.num}
            </span>
            <small>
              {t.stats.total.n} paired{" "}
              {t.stats.total.n === 1 ? "score" : "scores"}
            </small>
          </div>
          <div className="line teamtitle">
            <h2>Team {t.num}</h2>
            <div style={{ textAlign: "right" }}>
              <div className="big">{fmtScore(t.stats.total.mean)}</div>
              <small>avg points</small>
            </div>
          </div>
          <div className="key">
            <b>Auto</b>
            <b>Teleop</b>
            {t.stats.total.n > 0 && (
              <small>Last {Math.min(5, t.stats.total.n)} scored</small>
            )}
          </div>
          <Plot reports={t.reports} />
          {note && (
            <div className="note">
              <b>{note.match.toUpperCase()} · Scout note</b>
              <p>{note.notes}</p>
            </div>
          )}
          <div className="row">
            <button disabled={!t.num} onClick={() => profile(t.num)}>
              Profile
            </button>
            <button
              className="primary"
              disabled={!t.num}
              onClick={() => scout(m.key, stations[sel], t.num)}
            >
              Scout {t.num} →
            </button>
          </div>
        </section>
      </div>
      <section className="sheet">
        <div className="line">
          <h2>Alliance breakdown</h2>
          <button className="primary" onClick={() => compare(m.teams)}>
            Compare all six
          </button>
        </div>
        <table>
          <thead>
            <tr>
              <th>Team</th>
              <th>Paired</th>
              <th>Auto</th>
              <th>Teleop</th>
              <th>Avg pts</th>
              <th>Link</th>
            </tr>
          </thead>
          <tbody>
            {teams.map(({ num, name, stats: s, reports }, i) => {
              const paired = reports.filter((r) => value(r, "total") !== null);
              const a =
                paired.reduce((sum, r) => sum + r.auto!, 0) /
                Math.max(1, paired.length);
              return (
                <tr
                  className={"match-team " + (i === sel ? "selected" : "")}
                  key={i}
                >
                  <td>
                    <button onClick={() => profile(num)} disabled={!num}>
                      <span className={i < 3 ? "red-text" : "blue-text"}>
                        {stations[i]}
                      </span>
                      <strong className="num">{num}</strong>
                      <span className="teamname">{name}</span>
                    </button>
                  </td>
                  <td>{s.total.n}</td>
                  <td>{fmtScore(s.auto.mean)}</td>
                  <td>{fmtScore(s.tele.mean)}</td>
                  <td>
                    <div className="bar">
                      <i>
                        <span style={{ width: (a / max) * 100 + "%" }} />
                        <span
                          style={{
                            width:
                              (Math.max(0, (s.total.mean || 0) - a) / max) *
                                100 +
                              "%",
                          }}
                        />
                      </i>
                      <b>{fmtScore(s.total.mean)}</b>
                    </div>
                  </td>
                  <td>
                    <a
                      href={tba + "/team/" + num}
                      aria-label={"Team " + num + " on The Blue Alliance"}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink size={16} />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <small>
          Total averages use only matches with both scores. Phase averages use
          all observations.
        </small>
        {side && (
          <div className="row">
            <button onClick={() => compare(side.partners)}>
              Compare partners
            </button>
            <button onClick={() => compare(side.opponents)}>
              Compare opponents
            </button>
          </div>
        )}
      </section>
    </>
  );
}
