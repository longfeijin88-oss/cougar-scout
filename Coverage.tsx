import { useState } from "react";
import { stations, type Common } from "./model";
import { bySchedule, status } from "./match";
import {
  changed,
  lineup,
  reportStatus,
  rotate,
  validLineup,
  type Slot,
} from "./rotation";
import { session } from "./plans";
import type { useCoverage } from "./useCoverage";
import type { Row } from "./records";

type Props = Common & {
  coverage: ReturnType<typeof useCoverage>;
  matchKey: string;
  selectMatch: (key: string) => void;
  pending: Row[];
  sync: () => Promise<void>;
  schedule: () => void;
  settings: () => void;
  online: boolean;
};

export default function Coverage({
  data,
  user,
  coverage,
  matchKey,
  selectMatch,
  rows,
  scout,
  profile,
  pending,
  schedule,
  settings,
  online,
  sync,
}: Props) {
  const { board, publish, refresh, message } = coverage;
  const [draft, edit] = useState<{ version: number; slots: Slot[] }>(),
    [notice, tell] = useState(""),
    [busy, spin] = useState(false);
  const [available, setAvailable] = useState<Record<string, boolean>>({}),
    [range, setRange] = useState("1");
  const lead = user.role === "lead";
  const [overview, setOverview] = useState("All");
  const [expanded, expand] = useState(false);
  const [checking, check] = useState(false);
  const matches = data.matches.slice().sort(bySchedule);
  const slots = draft?.slots || board.slots;
  const stale = draft && draft.version !== board.version;
  const pool = board.roster
    .filter((u) =>
      Object.hasOwn(available, u.id)
        ? available[u.id]
        : u.role === "scout" || !session,
    )
    .map((u) => u.id);
  const m =
    matches.find((m) => m.key === matchKey) ||
    (!lead &&
      matches.find(
        (m) =>
          status(m) === "Upcoming" &&
          slots.some((s) => s.key === m.key && s.owners.includes(user.id)),
      )) ||
    matches.find((m) => status(m) === "Upcoming") ||
    matches[0];
  if (!m)
    return (
      <div className="card empty-state">
        <h2>No matches scheduled</h2>
        <p>Load an event or enter a match to start assigning stations.</p>
        <button className="primary" onClick={schedule}>
          Open matches
        </button>
      </div>
    );
  const slot = slots.find((s) => s.key === m.key);
  const mismatch = changed(m, slot);
  const owners = slot?.owners || lineup(m).owners;
  const states = m.teams.map((n, i) => {
    const state = reportStatus(rows, m, i);
    return state === "Reported" &&
      pending.some((r) => r.match === m.key && r.num === n)
      ? "Queued"
      : state;
  });
  const updates = slots.filter((s) => {
    const before = board.slots.find((o) => o.key === s.key);
    return (
      !before ||
      changed(s, before) ||
      s.owners.some((n, i) => n !== before.owners[i])
    );
  });
  const conflicts = updates.some((s) =>
    changed(matches.find((m) => m.key === s.key) || s, s),
  );
  function change(next: Slot[]) {
    selectMatch(m.key);
    edit({ version: draft?.version ?? board.version, slots: next });
    tell("");
  }
  function setOwners(next: string[]) {
    change([...slots.filter((s) => s.key !== m.key), lineup(m, next)]);
  }
  function auto() {
    const targets = matches
      .slice(matches.indexOf(m))
      .filter(
        (t) =>
          status(t) === "Upcoming" &&
          t.key.replace(/\d.*/, "") === m.key.replace(/\d.*/, ""),
      )
      .slice(0, Number(range));
    const next = rotate(targets, slots, pool, rows);
    if (JSON.stringify(next) === JSON.stringify(slots))
      return tell("No open stations could be filled with this selection.");
    change(next);
  }
  async function save() {
    if (!draft) return;
    spin(true);
    try {
      await publish(draft.version, draft.slots);
      edit(undefined);
      tell(
        session
          ? "Assignments published."
          : "Assignments saved on this device.",
      );
    } catch (e) {
      tell(String(e));
    } finally {
      spin(false);
    }
  }
  const summaries = expanded
    ? matches
        .map((t) => {
          const a = slots.find((s) => s.key === t.key);
          const byTeam = t.teams.map((n, i) => reportStatus(rows, t, i));
          return {
            t,
            assigned: a?.owners.filter(Boolean).length || 0,
            station: a?.owners.indexOf(user.id) ?? -1,
            mismatch: changed(t, a),
            missing: byTeam.filter((v) => v === "Missing").length,
            review: byTeam.filter((v) => v === "Review").length,
          };
        })
        .filter(
          (s) =>
            overview === "All" ||
            (overview === "Mine"
              ? s.station >= 0
              : overview === "Open stations"
                ? s.assigned < 6
                : overview === "Review"
                  ? s.mismatch || s.review > 0
                  : s.missing > 0),
        )
    : [];
  const missing = states.filter((s) => s === "Missing").length;
  return (
    <section className="coverage stack">
      <div className="row cover-tools">
        <select
          aria-label="Coverage match"
          value={m.key}
          onChange={(e) => selectMatch(e.target.value)}
        >
          {matches.map((t) => {
            const s = slots.find((s) => s.key === t.key);
            return (
              <option key={t.key} value={t.key}>
                {t.key.toUpperCase()} ·{" "}
                {changed(t, s)
                  ? "Review lineup"
                  : (s?.owners.filter(Boolean).length || 0) + "/6 assigned"}
                {s?.owners.includes(user.id) ? " · You" : ""}
              </option>
            );
          })}
        </select>
        <button
          onClick={() => {
            selectMatch(m.key);
            schedule();
          }}
        >
          Match brief
        </button>
        <button
          disabled={checking}
          onClick={async () => {
            check(true);
            try {
              await Promise.all([refresh(), sync()]);
            } finally {
              check(false);
            }
          }}
        >
          {checking ? "Refreshing…" : "Refresh"}
        </button>
        {lead && session && <button onClick={settings}>Team accounts</button>}
      </div>
      {message && <small role="status">{message}</small>}
      <details
        className="overview"
        onToggle={(e) => expand(e.currentTarget.open)}
      >
        <summary>
          Event coverage · {matches.length}{" "}
          {matches.length === 1 ? "match" : "matches"}
        </summary>
        {expanded && (
          <>
            <select
              aria-label="Filter coverage"
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
            >
              {[
                "All",
                "Mine",
                "Open stations",
                "Missing reports",
                "Review",
              ].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <div className="overview-list">
              {!summaries.length && <p>No matching stations.</p>}
              {summaries.map(
                ({ t, assigned, station, missing, review, mismatch }) => (
                  <button
                    key={t.key}
                    onClick={(e) => {
                      selectMatch(t.key);
                      e.currentTarget.closest("details")!.open = false;
                    }}
                  >
                    <b>
                      {t.key.toUpperCase()}
                      {station >= 0 ? " · " + stations[station] : ""}
                    </b>
                    <span>{assigned}/6 assigned</span>
                    <span>{missing} missing</span>
                    <span className={mismatch || review ? "red-text" : ""}>
                      {mismatch ? "Lineup" : review + " review"}
                    </span>
                  </button>
                ),
              )}
            </div>
          </>
        )}
      </details>
      {draft && (
        <div className="notice">
          {updates.length} unpublished{" "}
          {updates.length === 1 ? "match" : "matches"}
          <button
            onClick={() =>
              document
                .querySelector(".publish")
                ?.scrollIntoView({ block: "center" })
            }
          >
            Review changes
          </button>
        </div>
      )}
      <section className="card board">
        <div className="row spread">
          <h2>
            {m.key.toUpperCase()} · {owners.filter(Boolean).length} of 6
            assigned
          </h2>
          <b>
            {missing} missing · {states.filter((s) => s === "Review").length} to
            review
          </b>
        </div>
        <div className="meter">
          {owners.map((id, i) => (
            <i key={i} className={id ? "filled" : ""} />
          ))}
        </div>
        {mismatch && (
          <p role="alert" className="notice">
            Lineup changed. Check station assignments against the new teams.
            {lead && (
              <button
                disabled={busy || !!stale || !validLineup(m)}
                onClick={() => setOwners(owners)}
              >
                Keep scouts by station
              </button>
            )}
          </p>
        )}
        {!validLineup(m) && (
          <p>Waiting for all six teams. Refresh the schedule in Matches.</p>
        )}
        {m.teams.map((num, i) => (
          <div className="slot" key={stations[i]}>
            <strong className={i < 3 ? "red-text" : "blue-text"}>
              {stations[i]}
            </strong>
            <div>
              <b className="display">{num || "TBD"}</b>
              {mismatch && slot?.teams[i] !== num && (
                <small>Was {slot?.teams[i]}</small>
              )}
            </div>
            {lead ? (
              <select
                aria-label={"Scout for " + stations[i]}
                disabled={busy || mismatch || !validLineup(m) || !!stale}
                value={owners[i]}
                onChange={(e) =>
                  setOwners(
                    owners.map((n, j) => (j === i ? e.target.value : n)),
                  )
                }
              >
                <option value="">Open</option>
                {board.roster.map(({ id }) => (
                  <option
                    key={id}
                    disabled={owners.includes(id) && owners[i] !== id}
                    value={id}
                  >
                    {id}
                  </option>
                ))}
              </select>
            ) : (
              <strong>{owners[i] || "Open"}</strong>
            )}
            <small
              className={
                states[i] === "Reported"
                  ? "green-text"
                  : states[i] === "Review"
                    ? "red-text"
                    : ""
              }
            >
              {states[i]}
            </small>
            {states[i] === "Missing" ? (
              <button
                className={owners[i] === user.id ? "primary" : ""}
                disabled={!num || mismatch}
                onClick={() => scout(m.key, stations[i], num)}
              >
                Scout
              </button>
            ) : (
              <button onClick={() => profile(num)}>View</button>
            )}
          </div>
        ))}
        <small>
          {session
            ? "Missing means no active report has reached this device. Offline scouts may still have queued reports."
            : "Single-device mode uses your local scout ID."}
        </small>
      </section>
      {lead && (
        <>
          <section className="card stack rotation">
            <h2>Fill open stations</h2>
            <div className="row">
              {board.roster.map((u) => (
                <label key={u.id}>
                  <input
                    type="checkbox"
                    checked={pool.includes(u.id)}
                    onChange={(e) =>
                      setAvailable({ ...available, [u.id]: e.target.checked })
                    }
                  />
                  {u.id}
                  <small>{u.role}</small>
                </label>
              ))}
            </div>
            <div className="row">
              <select
                aria-label="Rotation length"
                value={range}
                onChange={(e) => setRange(e.target.value)}
              >
                <option value="1">This match</option>
                <option value="5">From here · up to 5</option>
                <option value="1000">From here · rest of round</option>
              </select>
              <button
                onClick={auto}
                disabled={
                  busy ||
                  !pool.length ||
                  !!stale ||
                  status(m) !== "Upcoming" ||
                  mismatch ||
                  !validLineup(m)
                }
              >
                Preview rotation
              </button>
            </div>
            <small>
              Choose available scouts. Rotations balance workload across
              upcoming matches and preserve assignments and existing reports.
            </small>
          </section>
          {draft && (
            <section className="card stack publish">
              <h2>Unpublished changes · {updates.length}</h2>
              {stale && (
                <p role="alert">
                  A newer plan is available. Discard this preview and review the
                  published assignments.
                </p>
              )}
              {conflicts && (
                <p role="alert">Review changed lineups before publishing.</p>
              )}
              <div className="preview-list">
                {updates.map((s) => (
                  <button key={s.key} onClick={() => selectMatch(s.key)}>
                    <b>{s.key.toUpperCase()}</b>{" "}
                    {s.owners
                      .map((id, i) => stations[i] + " " + (id || "—"))
                      .join(" · ")}
                  </button>
                ))}
              </div>
              <div className="row">
                <button
                  disabled={busy}
                  onClick={() => {
                    edit(undefined);
                    tell("");
                  }}
                >
                  Discard preview
                </button>
                <button
                  className="primary"
                  disabled={
                    busy ||
                    !!stale ||
                    conflicts ||
                    !updates.length ||
                    (!!session && !online)
                  }
                  onClick={save}
                >
                  {session ? "Publish assignments" : "Save assignments"}
                </button>
              </div>
              <small>
                {session && !online ? "Reconnect to publish. " : ""}Unpublished
                changes stay here until you reload or leave this event.
              </small>
            </section>
          )}
        </>
      )}
      <div role="status">{notice}</div>
    </section>
  );
}
