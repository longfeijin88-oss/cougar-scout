import React, { useState } from "react";
import { stations, type Common, type Report } from "./model";
import "./scout.css";

type Props = Common & {
  save: (r: Report) => Promise<void>;
  initial?: Partial<Report>;
};
const rubrics = {
  speed: ["Robot speed", "Slow traversal", "Average pace", "Consistently fast"],
  accuracy: [
    "Accuracy",
    "Rarely succeeds",
    "About half",
    "Almost always succeeds",
  ],
  defense: [
    "Defense",
    "Rarely disrupts",
    "Sometimes delays",
    "Consistently disrupts legal scoring",
  ],
  driver: [
    "Driver skill",
    "Frequent errors",
    "Controlled",
    "Precise positioning and recovery",
  ],
};
const metrics = Object.keys(rubrics) as Array<keyof typeof rubrics>;
const pitLabels = [
  "Drivetrain",
  "Preferred starting position",
  "Auto routines",
  "Endgame capabilities",
];
const defaults = {
  end: ["Unknown", "Success", "Failed", "Not attempted"],
  actions: [] as string[],
  rules:
    "Include endgame in Teleop once. Exclude bonuses, penalties and unattributed points.",
};
const seasons: Record<string, typeof defaults> = {};
type Phase = "auto" | "tele";
type Draft = { r: Report; auto: (number | null)[]; tele: (number | null)[] };
const wrap = (r: Report): Draft => ({ r, auto: [], tele: [] });
const skipDefense = "Did not play defense";

export default function Scout(props: Props) {
  const [pit, setPit] = useState(props.initial?.match === "pit");
  return (
    <div className="scouting">
      <div className="row scout-mode">
        <div className="seg">
          {["Match", "Pit"].map((m, i) => (
            <button
              key={m}
              className={pit === !!i ? "active" : ""}
              aria-pressed={pit === !!i}
              onClick={() => setPit(!!i)}
            >
              {m}
            </button>
          ))}
        </div>
        <span className="muted">Scout · {props.user.id}</span>
      </div>
      <Entry
        key={String(pit)}
        {...props}
        pit={pit}
        initial={
          pit === (props.initial?.match === "pit") ? props.initial : undefined
        }
      />
    </div>
  );
}

function Entry({
  event,
  user,
  rows,
  data,
  initial,
  save,
  pit,
}: Props & { pit: boolean }) {
  const config = seasons[event.slice(0, 4)] || defaults;
  const names = new Map(
    [
      ...data.teams.filter((t) => t.name),
      ...rows
        .filter((x) => x.event === event && x.name)
        .sort((a, b) => a.at - b.at),
    ].map((t) => [t.num, t.name]),
  );
  const assigned = (match: string, station: string) =>
    data.matches.find((m) => m.key === match)?.teams[
      stations.indexOf(station)
    ] || "";
  function blank(
    match: string,
    station: string,
    num = assigned(match, station),
  ): Report {
    return {
      id: "",
      rev: 0,
      owner: user.id,
      event,
      at: 0,
      match,
      station,
      num,
      name: names.get(num) || "",
      auto: null,
      tele: null,
      speed: null,
      driver: null,
      defense: null,
      accuracy: null,
      notes: "",
      start: "Unknown",
      end: "Unknown",
      flags: [],
      ...(pit ? { pit: ["", "", "", ""] } : {}),
    };
  }
  const key = JSON.stringify([
    "draft",
    event,
    user.id,
    pit,
    initial?.id || initial?.match,
    initial?.station,
    initial?.num,
  ]);
  const [draft, setDraft] = useState<Draft>(() => {
    const existing = localStorage.getItem(key);
    if (existing) {
      const d: Draft = JSON.parse(existing);
      if (!initial?.rev || d.r.rev >= initial.rev) return d;
    }
    return wrap({
      ...blank(
        pit ? "pit" : initial?.match || data.matches[0]?.key || "qm1",
        initial?.station || "R1",
        initial?.num,
      ),
      ...initial,
    });
  });
  const { r } = draft;
  const [review, setReview] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function change(d: Draft) {
    setDraft(d);
    try {
      localStorage.setItem(key, JSON.stringify(d));
      setError("");
    } catch {
      setError("Draft storage unavailable. Save before leaving this screen.");
    }
  }
  const patch = (p: Partial<Report>) => change({ ...draft, r: { ...r, ...p } });
  const expected = assigned(r.match, r.station);
  const mismatch = !pit && !!expected && expected !== r.num;
  const noShow = r.flags.includes("No-show");
  function assign(match: string, station: string) {
    const num = assigned(match, station);
    patch({
      match,
      station,
      ...(num || expected ? { num, name: names.get(num) || "" } : {}),
    });
  }
  function selectTeam(num: string) {
    const v = num.replace(/\D/g, "").slice(0, 5);
    patch({ num: v, name: names.get(v) || "" });
  }
  function flag(f: string) {
    const flags = r.flags.includes(f)
      ? r.flags.filter((x) => x !== f)
      : [...r.flags, f].filter(
          (x) =>
            !(f === skipDefense && x === "Played defense") &&
            !(f === "Played defense" && x === skipDefense),
        );
    patch({ flags, ...(flags.includes(skipDefense) ? { defense: null } : {}) });
  }
  function counter(k: Phase, label: string) {
    const history = draft[k];
    function score(value: number | null, undo = false) {
      change({
        ...draft,
        [k]: undo ? history.slice(0, -1) : [...history.slice(-99), r[k]],
        r: { ...r, [k]: value },
      });
    }
    return (
      <div className="card scout-score" key={k}>
        <label>
          {label}
          <input
            aria-label={label}
            inputMode="numeric"
            type="number"
            min="0"
            max="9999"
            placeholder="—"
            value={r[k] ?? ""}
            onChange={(e) =>
              score(
                e.target.value === ""
                  ? null
                  : Math.max(0, Math.min(9999, Math.floor(+e.target.value))),
              )
            }
          />
        </label>
        <div>
          {[10, 5, 1, -1].map((n) => (
            <button
              key={n}
              className={n === 10 ? "gold" : ""}
              disabled={n < 0 && !r[k]}
              aria-label={label + " " + (n > 0 ? "+" : "") + n}
              onClick={() => score(Math.min(9999, (r[k] ?? 0) + n))}
            >
              {n > 0 ? "+" : "−"}
              {Math.abs(n)}
            </button>
          ))}
        </div>
        <div>
          <button
            aria-label={"Undo " + label}
            disabled={!history.length}
            onClick={() => score(history[history.length - 1], true)}
          >
            ↶ Undo
          </button>
          <button disabled={r[k] === null} onClick={() => score(null)}>
            Not observed
          </button>
        </div>
      </div>
    );
  }
  const valid =
    /^[1-9]\d{0,4}$/.test(r.num) &&
    !!r.name.trim() &&
    (pit || /^(?:qm|pm|(?:ef|qf|sf|f)[1-9]\d*m)[1-9]\d*$/.test(r.match));
  const top = () => window.scrollTo(0, 0);
  async function submit() {
    if (busy || !valid) return;
    if (
      mismatch &&
      !confirm(
        "Schedule lists " + expected + ". Save for " + r.num + " instead?",
      )
    )
      return;
    if (
      !pit &&
      !noShow &&
      (r.auto === null || r.tele === null) &&
      !confirm(
        "Leave blank point counters as unobserved? Use 0 for an observed zero.",
      )
    )
      return;
    setBusy(true);
    try {
      const out = {
        ...r,
        name: r.name.trim(),
        id: r.id || crypto.randomUUID(),
        at: Date.now(),
        rev: r.rev + 1,
      };
      await save(out);
      setDraft(wrap(out));
      setSaved(true);
      setReview(false);
      localStorage.removeItem(key);
      top();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  function next() {
    const idx = data.matches.findIndex((m) => m.key === r.match);
    const match = pit
      ? "pit"
      : (idx >= 0 ? data.matches[idx + 1]?.key : undefined) ||
        r.match.replace(/\d+$/, (n) => String(+n + 1));
    const robot = blank(match, r.station);
    if (
      !pit &&
      !confirm(
        match.toUpperCase() +
          " · " +
          r.station +
          " · " +
          (robot.num ? "Team " + robot.num : "Choose robot manually") +
          " — continue?",
      )
    )
      return;
    change(wrap(robot));
    setSaved(false);
    top();
  }
  const banner = (
    <div className="robot-banner">
      <strong>
        {r.num || "Team"}{" "}
        <small>{pit ? "PIT" : r.match.toUpperCase() + " · " + r.station}</small>
      </strong>
      {!pit && (
        <span>
          {r.auto === null && r.tele === null
            ? "—"
            : (r.auto ?? 0) + (r.tele ?? 0)}{" "}
          pts
        </span>
      )}
    </div>
  );
  const warning = error && <p role="alert">{error}</p>;
  if (review || saved)
    return (
      <section className="card scout-review">
        <h2>{saved ? "Saved on this device" : "Review report"}</h2>
        {banner}
        <h3>
          {r.name} · {r.owner}
        </h3>
        {pit ? (
          r.pit?.map((x, i) => (
            <p key={i}>
              {pitLabels[i]} · {x || "—"}
            </p>
          ))
        ) : (
          <>
            <p>
              Auto {r.auto ?? "—"} · Teleop {r.tele ?? "—"}
            </p>
            {metrics.map((k) => (
              <p key={k}>
                {rubrics[k][0]} · {r[k] ?? "—"}
              </p>
            ))}
            <p>
              Start · {r.start} / Endgame · {r.end}
            </p>
            <p>{r.flags.join(" · ")}</p>
          </>
        )}
        <p>{r.notes}</p>
        {warning}
        <div className="row">
          <button
            disabled={busy}
            onClick={() => {
              change(draft);
              setSaved(false);
              setReview(false);
            }}
          >
            Edit
          </button>
          <button
            disabled={busy}
            className="primary"
            onClick={saved ? next : submit}
          >
            {saved ? (pit ? "Next team" : "Next match") : "Save report"}
          </button>
        </div>
      </section>
    );
  return (
    <>
      {banner}
      {warning}
      <section className="card scout-assign">
        {!pit && (
          <>
            <label>
              Match ID
              <input
                disabled={!!r.id}
                list="match-list"
                placeholder="qm1"
                value={r.match}
                onChange={(e) =>
                  assign(e.target.value.trim().toLowerCase(), r.station)
                }
              />
            </label>
            <datalist id="match-list">
              {data.matches.map((m) => (
                <option key={m.key} value={m.key} />
              ))}
            </datalist>
            <div className="scout-stations">
              {stations.map((s) => (
                <button
                  key={s}
                  disabled={!!r.id}
                  data-side={s[0]}
                  aria-pressed={r.station === s}
                  onClick={() => assign(r.match, s)}
                >
                  {s}
                </button>
              ))}
            </div>
            <small className="muted">
              Use pm1, qm1 or a playoff ID like sf2m1.
            </small>
          </>
        )}
        <label>
          Team number
          <input
            disabled={!!r.id}
            inputMode="numeric"
            placeholder="623"
            list="team-numbers"
            value={r.num}
            onChange={(e) => selectTeam(e.target.value)}
          />
        </label>
        <label>
          Team name
          <input
            placeholder="Find or enter a name"
            maxLength={120}
            list="team-names"
            value={r.name}
            onChange={(e) => {
              const name = e.target.value;
              const hit = name && [...names].find(([, n]) => n === name);
              patch({ name, ...(hit && !r.id ? { num: hit[0] } : {}) });
            }}
          />
        </label>
        <datalist id="team-numbers">
          {[...names].map(([n, name]) => (
            <option key={n} value={n}>
              {name}
            </option>
          ))}
        </datalist>
        <datalist id="team-names">
          {[...names].map(([n, name]) => (
            <option key={n} value={name}>
              {n}
            </option>
          ))}
        </datalist>
        {mismatch && (
          <div role="alert">
            Schedule lists team {expected} for {r.station}. Check the robot
            before saving.
          </div>
        )}
      </section>
      {pit ? (
        <section className="card">
          <h3>Self-reported capabilities</h3>
          {pitLabels.map((l, i) => (
            <label key={l}>
              {l}
              <input
                value={r.pit?.[i] || ""}
                maxLength={300}
                onChange={(e) =>
                  patch({
                    pit: pitLabels.map((_, j) =>
                      i === j ? e.target.value : r.pit?.[j] || "",
                    ),
                  })
                }
              />
            </label>
          ))}
        </section>
      ) : (
        <>
          <div className="grid">
            {counter("auto", "Auto points")}
            {counter("tele", "Teleop points")}
          </div>
          <small className="muted">{config.rules}</small>
          <section className="card scout-flags">
            <div className="row">
              {[
                "No-show",
                "Breakdown",
                "Partial observation",
                "Played defense",
                ...config.actions,
              ].map((f) => (
                <button
                  key={f}
                  aria-pressed={r.flags.includes(f)}
                  onClick={() => flag(f)}
                >
                  {f}
                </button>
              ))}
            </div>
            {noShow && <p>Excluded from performance averages.</p>}
            <div className="grid">
              {(["start", "end"] as const).map((k) => (
                <label key={k}>
                  {k === "start" ? "Auto start" : "Endgame"}
                  <select
                    value={r[k]}
                    onChange={(e) => patch({ [k]: e.target.value })}
                  >
                    {(k === "start"
                      ? ["Unknown", "Left", "Center", "Right"]
                      : config.end
                    ).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </section>
          <section className="card">
            <h3>Performance ratings</h3>
            {metrics.map((k) => (
              <div
                key={k}
                role="group"
                aria-label={rubrics[k][0]}
                className="scout-rating"
              >
                <div className="row">
                  <b>{rubrics[k][0]}</b>
                  <button
                    onClick={() =>
                      patch({
                        [k]: null,
                        flags:
                          k === "defense"
                            ? r.flags.filter((x) => x !== skipDefense)
                            : r.flags,
                      })
                    }
                  >
                    Not observed
                  </button>
                  {k === "defense" && (
                    <button
                      aria-pressed={r.flags.includes(skipDefense)}
                      onClick={() => flag(skipDefense)}
                    >
                      {skipDefense}
                    </button>
                  )}
                </div>
                <small className="muted">
                  {rubrics[k]
                    .slice(1)
                    .map((s, i) => [1, 5, 10][i] + " · " + s)
                    .join("   /   ")}
                </small>
                <div>
                  {Array.from({ length: 10 }, (_, i) => (
                    <button
                      key={i}
                      aria-pressed={r[k] === i + 1}
                      onClick={() =>
                        patch({
                          [k]: i + 1,
                          flags:
                            k === "defense"
                              ? r.flags.filter((x) => x !== skipDefense)
                              : r.flags,
                        })
                      }
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>
        </>
      )}
      <label>
        Notes
        <textarea
          rows={3}
          maxLength={500}
          placeholder="Strategy, strengths or problems"
          value={r.notes}
          onChange={(e) => patch({ notes: e.target.value })}
        />
      </label>
      {!valid && (
        <small>
          Enter a valid {pit ? "" : "match ID, "}team number and team name.
        </small>
      )}
      <button
        className="primary"
        disabled={!valid}
        onClick={() => {
          setReview(true);
          top();
        }}
      >
        Review report
      </button>
    </>
  );
}
