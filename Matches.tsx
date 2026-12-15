import { useEffect, useState } from "react";
import { stations, type Common, type EventData } from "./model";
import {
  bySchedule,
  home,
  manualMatch,
  nextMatch,
  sides,
  status,
} from "./match";
import { summary } from "./stats";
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
  update: (data: EventData) => void;
  refresh: () => void;
};
const tba = "https://www.thebluealliance.com";
const filters = ["Upcoming", "Completed", "Playoffs", "All event matches"];

function AddMatch({
  data,
  update,
  done,
}: Pick<Props, "data" | "update"> & { done: () => void }) {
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
          done();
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
      <small>
        Saved on this device. A live schedule refresh may replace manual
        entries.
      </small>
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
}: Props) {
  const [mode, setMode] = useState(0);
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
  const cache = new Map<string, ReturnType<typeof summary>>();
  return (
    <section className="match-list">
      <div className="row">
        <a
          href={tba + "/event/" + encodeURIComponent(event)}
          target="_blank"
          rel="noreferrer"
        >
          Event ↗
        </a>
        <small className="muted">
          {data.updated
            ? "Refreshed " + fmt.format(data.updated)
            : "No live refresh yet"}
        </small>
        <button onClick={refresh}>Refresh</button>
        <button aria-expanded={add} onClick={() => setAdd(!add)}>
          {add ? "Cancel" : "+ Manual match"}
        </button>
      </div>
      {add && (
        <AddMatch
          key={event}
          data={data}
          update={update}
          done={() => {
            setMode(3);
            setAdd(false);
          }}
        />
      )}
      <div className="seg match-filters">
        {filters.map((f, i) => (
          <button
            key={f}
            className={mode === i ? "active" : ""}
            aria-pressed={mode === i}
            onClick={() => setMode(i)}
          >
            {f}
          </button>
        ))}
      </div>
      <small className="muted">
        {mode === 3
          ? "All teams"
          : mode === 2
            ? "623 playoffs"
            : "623 qualifications"}{" "}
        · {matches.length} {matches.length === 1 ? "match" : "matches"} · Robot
        averages use your active filters.
      </small>
      {!matches.length && (
        <div className="card">
          {!data.matches.length
            ? data.updated
              ? "Schedule not published yet. Refresh later or add a manual match."
              : "No schedule on this device. Refresh or add a manual match."
            : "No matching games. Try All event matches."}
        </div>
      )}
      {matches.map((m) => {
        const state = status(m, now),
          side = sides(m.teams);
        const strategyKey = ["strategy", user.id, event, m.key].join(":");
        return (
          <article className="card match-game" key={strategyKey}>
            <div className="row">
              <a
                className="match-code"
                href={tba + "/match/" + encodeURIComponent(event + "_" + m.key)}
                target="_blank"
                rel="noreferrer"
              >
                {m.key.toUpperCase()} ↗
              </a>
              <span className="badge">{next === m ? "Up next" : state}</span>
              {state === "Completed" && (
                <b>
                  Official · Red {m.red} – Blue {m.blue}
                </b>
              )}
            </div>
            <small className="muted">
              Scheduled {time(m.time)}
              {m.predicted_time ? " · Estimate " + time(m.predicted_time) : ""}
            </small>
            <div className="match-alliances">
              {[0, 1].map((i) => (
                <div key={i} className={i ? "match-blue" : "match-red"}>
                  <div className="match-label">
                    {i ? "Blue" : "Red"}
                    {side &&
                      (side.red === !i ? " · 623 + partners" : " · Opponents")}
                  </div>
                  {m.teams.slice(i * 3, i * 3 + 3).map((num, j) => {
                    const station = stations[i * 3 + j];
                    if (!cache.has(num)) cache.set(num, summary(rows, num));
                    const stat = cache.get(num)!;
                    const n = rows.filter(
                      (r) => r.num === num && r.match !== "pit",
                    ).length;
                    const name = data.teams.find((t) => t.num === num)?.name;
                    return (
                      <div
                        className={
                          "match-team" + (num === home ? " match-home" : "")
                        }
                        key={station}
                      >
                        <button
                          className="match-profile"
                          onClick={() => profile(num)}
                        >
                          <small>{station}</small> {num}
                        </button>
                        {name && (
                          <div className="match-name" title={name}>
                            {name}
                          </div>
                        )}
                        <small>
                          {n ? (
                            <>
                              {n} {n === 1 ? "match" : "matches"}
                              <br />
                              Auto {stat.auto.mean?.toFixed(1) ?? "—"} · Tele{" "}
                              {stat.tele.mean?.toFixed(1) ?? "—"}
                            </>
                          ) : (
                            "Unscouted"
                          )}
                        </small>
                        <div>
                          <button
                            aria-label={"Scout " + num + " in " + m.key}
                            onClick={() => scout(m.key, station, num)}
                          >
                            Scout
                          </button>
                          <a
                            href={tba + "/team/" + num}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={"Team " + num + " on The Blue Alliance"}
                          >
                            ↗
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="row">
              <button className="primary" onClick={() => compare(m.teams)}>
                Compare all six
              </button>
              {side && (
                <>
                  <button onClick={() => compare(side.partners)}>
                    Compare partners
                  </button>
                  <button onClick={() => compare(side.opponents)}>
                    Compare opponents
                  </button>
                </>
              )}
            </div>
            {user.role !== "scout" && (
              <StrategyPanel event={event} id={m.key} />
            )}
          </article>
        );
      })}
      <a href={tba} target="_blank" rel="noreferrer">
        Powered by The Blue Alliance
      </a>
    </section>
  );
}
