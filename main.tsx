import "@fontsource-variable/manrope/index.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-700-italic.css";
import "./style.css";
import Coverage from "./Coverage";
import { useCoverage } from "./useCoverage";
import { bySchedule } from "./match";
import { myJobs, changed as lineupChanged } from "./rotation";
import { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ClipboardPenLine,
  ChartColumn,
  Columns3,
  CalendarDays,
  Users,
  ChevronDown,
  RefreshCw,
  FolderOpen,
  X,
  Settings2,
} from "lucide-react";
import { get, set } from "idb-keyval";
import QR from "qrcode";
import { api, session, usePlan, flushPlans } from "./plans";
import {
  load,
  saveRecord,
  sync,
  approve,
  changeState,
  filter,
  type Row,
} from "./records";
import { stations, type User, type Report, type EventData } from "./model";
import { readQR, csv } from "./transfer";
import TeamAccess from "./TeamAccess";
import Scout from "./Scout";
import Matches from "./Matches";
import { Averages, Compare } from "./Analytics";
import { summary, labels, metrics } from "./stats";

import { lazy, Suspense } from "react";
const Importer = lazy(() => import("./DataImport"));
const tabs = ["Scout", "Team Averages", "Compare", "Matches", "Coverage"];
const icons = [ClipboardPenLine, ChartColumn, Columns3, CalendarDays, Users];
const year = new Date().getFullYear();
const local = year + "local";
const empty: EventData = {
  teams: [],
  matches: [],
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
};
function Assignment({
  event,
  num,
  user,
}: {
  event: string;
  num: string;
  user: User;
}) {
  const [value, change] = usePlan(event, "assignment-" + num, "");
  return (
    <label>
      Pit scout{" "}
      <input
        readOnly={user.role !== "lead"}
        value={value}
        placeholder="Unassigned"
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
function Shell() {
  const [shared, configure] = state<boolean | null>(null),
    [err, error] = state("");
  const [event, choose] = state(localStorage.event623 || local);
  useEffect(() => {
    api("config")
      .then((c) => {
        localStorage.shared623 = String(c.shared);
        configure(c.shared);
      })
      .catch(() =>
        localStorage.shared623
          ? configure(localStorage.shared623 === "true")
          : error("Connect to the server for the first launch."),
      );
  }, []);
  if (shared === null)
    return <p className="welcome">{err || "Opening Cougar Scout…"}</p>;
  if (shared && !session)
    return (
      <form
        className="welcome login"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            localStorage.session623 = JSON.stringify(
              await api(
                "login",
                Object.fromEntries(new FormData(e.currentTarget)),
              ),
            );
            location.reload();
          } catch (ex) {
            error(String(ex));
          }
        }}
      >
        <div className="login-brand">
          <img width="62" src="/icon192.png" alt="" />
          <div>
            <small>OAKTON ROBOTICS · FRC 623</small>
            <h1>Cougar Scout</h1>
          </div>
        </div>
        <label>
          Scout ID
          <input
            required
            name="id"
            autoComplete="username"
            aria-label="Scout ID"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            name="password"
            autoComplete="current-password"
            aria-label="Password"
          />
        </label>
        <button className="primary">Sign in</button>
        {err && <div role="alert">{err}</div>}
      </form>
    );
  if (!shared && session) {
    localStorage.removeItem("session623");
    location.reload();
    return null;
  }
  return (
    <App
      key={event}
      event={event}
      change={(v) => {
        localStorage.event623 = v;
        choose(v);
      }}
      user={
        session?.user || { id: localStorage.scout623 || "Local", role: "lead" }
      }
    />
  );
}
function App({
  event,
  change,
  user,
}: {
  event: string;
  change: (v: string) => void;
  user: User;
}) {
  const [tab, tabTo] = state(user.role === "strategist" ? 3 : 0),
    [panel, open] = state(""),
    [num, team] = state(""),
    [qr, showQR] = state("");
  const [season, yearTo] = state(+event.slice(0, 4)),
    [eventKey, keyTo] = state(event),
    [options, list] = state<{ key: string; name: string }[]>([]);
  const [level, levelTo] = state("Qualifications"),
    [windowSize, limit] = state(0),
    [selected, setSelected] = state(["623"]);
  const [store, storeTo] = state<Awaited<ReturnType<typeof load>>>(),
    [data, replace] = state(empty),
    [initial, init] = state<Partial<Report>>();
  const coverage = useCoverage(event, user.id);
  const [matchKey, selectMatch] = state("");
  const [showFilters, setFilters] = state(false);
  const matches = [
    ...data.matches,
    ...coverage.board.slots.filter(
      (s) => !data.matches.some((m) => m.key === s.key),
    ),
  ].sort(bySchedule);
  const [trashed, showTrash] = state(false);
  const [confirmPurge, arm] = state<Row>();
  const [recordMessage, notify] = state("");
  const [search, findRecord] = state("");
  const [changing, setChanging] = state(false);
  const [checked, check] = state(false);
  const [online, connect] = state(navigator.onLine),
    [err, warn] = state(""),
    [syncErr, failure] = state(""),
    [busy, spin] = state(false);
  const modal = useRef<HTMLDialogElement>(null),
    lock = useRef(false);
  const reload = async () => storeTo(await load(event));
  async function send() {
    if (!session || lock.current || !navigator.onLine) return;
    lock.current = true;
    try {
      await sync(event);
      await flushPlans();
      check(true);
      failure("");
    } catch (ex) {
      failure(String(ex));
    } finally {
      lock.current = false;
      await reload();
    }
  }
  useEffect(() => {
    Promise.all([get<EventData>("event:" + event), load(event)])
      .then(([d, s]) => {
        replace(d || empty);
        storeTo(s);
        send();
      })
      .catch(() =>
        warn("Cannot open device storage. Allow site data and reload."),
      );
    const online = () => {
      connect(navigator.onLine);
      send();
    };
    addEventListener("online", online);
    addEventListener("offline", online);
    const timer = setInterval(send, 18000);
    return () => {
      clearInterval(timer);
      removeEventListener("online", online);
      removeEventListener("offline", online);
    };
  }, []);
  useEffect(() => {
    arm(undefined);
    notify("");
    findRecord("");
    showTrash(false);
    showQR("");
    if (panel) modal.current?.showModal();
    else {
      modal.current?.close();
      showQR("");
    }
  }, [panel]);
  useEffect(() => {
    if (store && sessionStorage.download623 === event) {
      delete sessionStorage.download623;
      go(3);
      if (!event.endsWith("local")) refresh();
    }
  }, [!!store]);
  const save = async (r: Report) => {
    await saveRecord(r);
    await reload();
    send();
  };
  const update = (v: EventData) => {
    replace(v);
    set("event:" + event, v).catch(() => warn("Unable to cache the schedule."));
  };
  async function refresh() {
    if (event.endsWith("local")) {
      open("Event settings");
      return;
    }
    spin(true);
    warn("");
    try {
      const v: EventData = await api("event/" + event);
      update(v);
    } catch (e) {
      warn(String(e) + " · Keeping saved schedule.");
    } finally {
      spin(false);
    }
  }
  const all = store?.rows || [];
  const jobs = myJobs(matches, coverage.board.slots, user.id, all);
  const checkLineup = coverage.board.slots.some(
    (s) =>
      s.owners.includes(user.id) &&
      lineupChanged(matches.find((m) => m.key === s.key) || s, s),
  );
  const trash = store?.trash || [];
  const profile = panel === "Team profile";
  const visible = (trashed ? trash : all).filter(
    (r) =>
      (!profile || r.num === num) &&
      [r.num, r.name, r.match, r.owner, r.notes]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  useEffect(() => {
    if (initial?.id && store?.purged?.includes(initial.id)) init(undefined);
  }, [store, initial]);
  async function moveRecord(r: Row, action: "restore" | "delete" | "purge") {
    if (lock.current) return notify("Syncing. Try again in a moment.");
    arm(undefined);
    notify("");
    lock.current = true;
    setChanging(true);
    try {
      await changeState(r, action);
      await reload();
      showQR("");
      notify(
        r.match.toUpperCase() +
          " · Team " +
          r.num +
          {
            delete: " moved to Trash",
            restore: " restored",
            purge: " permanently deleted",
          }[action],
      );
    } catch (e) {
      notify(String(e));
    } finally {
      lock.current = false;
      setChanging(false);
    }
  }
  const rows = filter(all, level, windowSize);
  const changed = (x: Row) => {
    const assigned = matches.find((m) => m.key === x.match)?.teams[
      stations.indexOf(x.station)
    ];
    return !!assigned && assigned !== x.num;
  };
  const review = all.filter(
    (x) => !x.superseded && (!x.approved || changed(x)),
  ).length;
  const names = new Map([
    ["623", "Oakton Cougar Robotics"],
    ...data.teams.map((t) => [t.num, t.name] as [string, string]),
  ]);
  for (const x of [...all].sort((a, b) => a.at - b.at))
    names.set(x.num, x.name);
  function go(i: number) {
    if (i === 4) coverage.refresh();
    open("");
    tabTo(i);
    window.scrollTo(0, 0);
  }
  function edit(r: Partial<Report>) {
    init(r);
    go(0);
  }
  const props = {
    event,
    user,
    rows,
    data: {
      ...data,
      matches,
      teams: Array.from(names, ([num, name]) => ({ num, name })),
    },
    selected,
    setSelected,
    level,
    windowSize,
    profile: (n: string) => {
      team(n);
      open("Team profile");
    },
    compare: (nums: string[]) => {
      setSelected(nums);
      go(2);
    },
    scout: (match: string, station: string, num: string) =>
      edit({ match, station, num, name: names.get(num) || "Team " + num }),
  };
  const pending = store?.queue.length || 0;
  const stats = summary(rows, num);
  return (
    <>
      <aside>
        <div className="brand">
          <svg width="38" height="30" viewBox="0 0 114 84" aria-hidden="true">
            <path
              fill="#ffc84a"
              d="M28 0H114L100 25H42L28 42L42 59H100L86 84H28L0 42Z"
            />
            <path fill="#fff" d="M51 36H107L99 49H43Z" />
          </svg>
          <div>
            Cougar <em>Scout</em>
          </div>
        </div>
        <nav>
          {tabs.map((v, i) => {
            const Icon = icons[i];
            return (
              <button
                key={v}
                aria-label={v}
                aria-current={tab === i ? "page" : undefined}
                onClick={() => go(i)}
              >
                <Icon size={21} />
                <span className="nav-long">{v}</span>
                <span className="nav-short" aria-hidden="true">
                  {i === 1 ? "Teams" : v}
                </span>
              </button>
            );
          })}
        </nav>
        <div className="foot">
          <button onClick={() => open("Event settings")}>
            <span>{user.id.slice(0, 2).toUpperCase()}</span>
            <div>
              {user.id}
              <small>{session ? user.role : "Device only"}</small>
            </div>
            <Settings2 size={17} />
          </button>
        </div>
      </aside>
      <main>
        <header>
          <button className="context" onClick={() => open("Event settings")}>
            <Settings2 size={18} />
            {event.slice(0, 4)} · {event.slice(4).toUpperCase()}
            <ChevronDown size={16} />
          </button>
          <button
            className="status"
            data-synced={
              !!session && checked && online && !syncErr && !pending && !review
            }
            onClick={() => open("Records")}
          >
            <i />
            {!online ? "Offline · " : ""}
            {review
              ? review + " review"
              : pending
                ? pending + " pending"
                : session
                  ? syncErr
                    ? "Sync failed"
                    : !online
                      ? "Saved"
                      : checked
                        ? "Synced"
                        : "Checking…"
                  : "Local only"}
          </button>
        </header>
        <div className="body" data-page={tab}>
          <div className="heading">
            <h1>
              {tab === 3
                ? "Match brief"
                : tab === 4
                  ? "Station coverage"
                  : tabs[tab]}
            </h1>
            <button onClick={() => open("Records")}>
              <FolderOpen size={18} /> Records <span>{all.length}</span>
            </button>
          </div>
          {(err || syncErr || busy) && (
            <p role="status" className="notice">
              {busy ? "Refreshing schedule…" : err || syncErr}{" "}
              <button
                onClick={() => {
                  warn("");
                  failure("");
                }}
              >
                Dismiss
              </button>
            </p>
          )}
          {tab === 3 && (
            <button
              className="filter-summary"
              aria-expanded={showFilters}
              onClick={() => setFilters(!showFilters)}
            >
              <Settings2 size={15} /> Scores · {level} ·{" "}
              {windowSize ? "Last " + windowSize : "Full event"}{" "}
              <ChevronDown size={15} />
            </button>
          )}
          {tab !== 0 && tab !== 4 && (tab !== 3 || showFilters) && (
            <div className="row filters">
              <select
                aria-label="Match type"
                value={level}
                onChange={(e) => levelTo(e.target.value)}
              >
                {[
                  "Qualifications",
                  "Playoffs",
                  "All competition",
                  "Practice",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select
                aria-label="Match window"
                value={windowSize}
                onChange={(e) => limit(+e.target.value)}
              >
                <option value={0}>Full event</option>
                <option value={3}>Last 3</option>
                <option value={5}>Last 5</option>
              </select>
            </div>
          )}
          {!store ? (
            "Loading records…"
          ) : tab === 0 ? (
            <Scout
              key={JSON.stringify(initial)}
              {...props}
              rows={all}
              initial={initial}
              jobs={jobs}
              coverageNotice={
                checkLineup
                  ? "Lineup changed. Check Coverage before scouting."
                  : coverage.message
              }
              save={save}
            />
          ) : tab === 1 ? (
            <Averages {...props} />
          ) : tab === 2 ? (
            <Compare {...props} />
          ) : tab === 3 ? (
            <Matches
              {...props}
              matchKey={matchKey}
              selectMatch={selectMatch}
              slots={coverage.board.slots}
              coverage={(key) => {
                selectMatch(key);
                go(4);
              }}
              update={update}
              refresh={refresh}
            />
          ) : null}
          {store && (
            <div hidden={tab !== 4}>
              <Coverage
                {...props}
                rows={all}
                coverage={coverage}
                matchKey={matchKey}
                selectMatch={selectMatch}
                pending={store.queue}
                schedule={() => go(3)}
                settings={() => open("Event settings")}
                sync={send}
                online={online}
              />
            </div>
          )}
        </div>
      </main>
      <dialog ref={modal} onCancel={() => open("")}>
        <div className="heading">
          <h2>{profile ? "Team " + num : panel}</h2>
          <button aria-label="Close" onClick={() => open("")}>
            <X />
          </button>
        </div>
        {panel === "Import data" ? (
          <Suspense fallback="Opening importer…">
            <Importer
              event={event}
              data={props.data}
              existing={[...all, ...trash]}
              owner={user.id}
              done={async (count) => {
                await reload();
                open("Records");
                send();
                alert(count + " reports saved on this device.");
              }}
            />
          </Suspense>
        ) : panel === "Event settings" ? (
          <div className="stack">
            <label>
              Season{" "}
              <select
                value={season}
                onChange={(e) => {
                  yearTo(+e.target.value);
                  list([]);
                  keyTo(e.target.value + "local");
                }}
              >
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i}>{year + 1 - i}</option>
                ))}
              </select>
            </label>
            <button
              onClick={async () => {
                try {
                  const events = await api("events/" + season);
                  list(events);
                  if (!events.length) alert("No events found for 623.");
                } catch (e) {
                  alert(String(e));
                }
              }}
            >
              Find Team 623 events
            </button>
            {!!options.length && (
              <select
                aria-label="Event"
                value={eventKey}
                onChange={(e) => keyTo(e.target.value)}
              >
                <option value="">Choose an event</option>
                {options.map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.name}
                  </option>
                ))}
              </select>
            )}
            <label>
              Event key{" "}
              <input
                value={eventKey}
                onChange={(e) => keyTo(e.target.value.toLowerCase().trim())}
              />
            </label>
            <small>
              Use {season}local for manual scouting. For a TBA event, include
              the year.
            </small>
            <button
              className="primary"
              disabled={
                !eventKey.startsWith(String(season)) ||
                !/^\d{4}[a-z0-9_-]+$/.test(eventKey)
              }
              onClick={() => {
                open("");
                change(eventKey);
                if (eventKey === event) {
                  go(3);
                  if (!event.endsWith("local")) refresh();
                } else sessionStorage.download623 = eventKey;
              }}
            >
              Open event
            </button>
            <hr />
            {session ? (
              <TeamAccess
                user={user}
                pending={pending}
                created={coverage.refresh}
              />
            ) : (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  localStorage.scout623 =
                    String(new FormData(e.currentTarget).get("scout")).trim() ||
                    "Local";
                  location.reload();
                }}
              >
                <label>
                  Local scout ID{" "}
                  <input name="scout" required defaultValue={user.id} />
                </label>
                <button>Set ID</button>
              </form>
            )}
          </div>
        ) : (
          <>
            {profile ? (
              <>
                <h3>{names.get(num)}</h3>
                <p>
                  {level} · {windowSize ? "Last " + windowSize : "Full event"}
                </p>
                <div className="row">
                  {metrics.map((k) => (
                    <span className="badge" key={k}>
                      {labels[k]} {stats[k].mean?.toFixed(1) ?? "—"} (
                      {stats[k].n})
                    </span>
                  ))}
                </div>
                <p>
                  <a
                    href={"https://www.thebluealliance.com/team/" + num}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Team on The Blue Alliance ↗
                  </a>
                </p>
                <Assignment key={num} event={event} num={num} user={user} />
                <h3>All reports</h3>
              </>
            ) : (
              <>
                <div className="row">
                  <button
                    className="primary"
                    onClick={() => open("Import data")}
                  >
                    Import data
                  </button>
                  <button onClick={() => csv(all, event)}>
                    Export raw CSV
                  </button>
                  {session && (
                    <button onClick={send}>
                      <RefreshCw size={16} />
                      Sync
                    </button>
                  )}
                </div>
                <details className="qr-import">
                  <summary>Import QR image</summary>
                  <input
                    aria-label="Import QR image"
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      try {
                        const r = await readQR(f, event);
                        if (session && r.owner !== user.id)
                          throw Error(
                            "Sign in as the original scout to sync this report.",
                          );
                        if (
                          confirm(
                            "Import " + r.match + " · Team " + r.num + "?",
                          )
                        )
                          await save(r);
                      } catch (ex) {
                        alert(String(ex));
                      }
                    }}
                  />
                </details>
              </>
            )}
            {qr && (
              <div>
                <img style={{ maxWidth: "100%" }} alt="Report QR" src={qr} />
                <button onClick={() => showQR("")}>Hide QR</button>
              </div>
            )}
            <div className="seg record-tabs">
              <button
                className={!trashed ? "active" : ""}
                aria-pressed={!trashed}
                onClick={() => {
                  arm(undefined);
                  notify("");
                  findRecord("");
                  showTrash(false);
                  showQR("");
                }}
              >
                Active ({all.filter((x) => !profile || x.num === num).length})
              </button>
              <button
                className={trashed ? "active" : ""}
                aria-pressed={trashed}
                onClick={() => {
                  arm(undefined);
                  notify("");
                  findRecord("");
                  showTrash(true);
                  showQR("");
                }}
              >
                Trash ({trash.filter((x) => !profile || x.num === num).length})
              </button>
            </div>
            {session && !online && (
              <p>Reconnect to delete or restore shared reports.</p>
            )}
            <input
              className="record-search"
              type="search"
              aria-label="Search reports"
              placeholder="Team, match, scout or notes"
              value={search}
              onChange={(e) => {
                findRecord(e.target.value);
                arm(undefined);
                notify("");
              }}
            />
            <div className="record-message" role="status">
              {recordMessage}
            </div>
            {!visible.length && (
              <p>
                {search
                  ? "No matching reports."
                  : trashed
                    ? "Trash is empty."
                    : "No active reports."}
              </p>
            )}
            {visible
              .sort((a, b) => b.at - a.at)
              .map((r) => (
                <section key={r.id} className="card record">
                  <strong>
                    {r.match.toUpperCase()} · {r.num} · {r.owner}
                  </strong>{" "}
                  <small>
                    v{r.rev}{" "}
                    {trashed
                      ? "Deleted by " + r.deletedBy
                      : r.superseded
                        ? "Superseded"
                        : !r.approved
                          ? "Needs review"
                          : changed(r)
                            ? "Station changed"
                            : ""}
                  </small>
                  <p>
                    {r.pit
                      ? r.pit.join(" / ")
                      : metrics
                          .map(
                            (k) =>
                              labels[k] +
                              " " +
                              (summary([r], r.num)[k].mean ?? "—"),
                          )
                          .join(" · ")}
                  </p>
                  <small>{[r.start, r.end, ...r.flags].join(" · ")}</small>
                  {r.notes && <p>{r.notes}</p>}
                  <div className="row">
                    {!trashed && (
                      <>
                        {(!session || r.owner === user.id) && !r.superseded && (
                          <button onClick={() => edit(r)}>Edit</button>
                        )}
                        <button
                          onClick={async () => {
                            try {
                              showQR(
                                await QR.toDataURL(JSON.stringify(r), {
                                  width: 512,
                                  errorCorrectionLevel: "L",
                                }),
                              );
                              modal.current?.scrollTo(0, 0);
                            } catch {
                              alert(
                                "Report too large for QR. Export CSV instead.",
                              );
                            }
                          }}
                        >
                          QR
                        </button>
                        {!r.approved &&
                          !r.superseded &&
                          user.role === "lead" && (
                            <button
                              onClick={async () => {
                                try {
                                  await approve(r);
                                  await send();
                                  await reload();
                                } catch (e) {
                                  alert(String(e));
                                }
                              }}
                            >
                              Approve this report
                            </button>
                          )}
                      </>
                    )}
                    {(!session ||
                      user.role === "lead" ||
                      (r.owner === user.id &&
                        (!trashed || r.deletedBy === user.id))) && (
                      <button
                        disabled={changing || (!!session && !online)}
                        className={trashed ? "primary" : "trash-action"}
                        onClick={() =>
                          moveRecord(r, trashed ? "restore" : "delete")
                        }
                      >
                        {trashed ? "Restore" : "Delete"}
                      </button>
                    )}
                    {trashed &&
                      (!session || user.role === "lead") &&
                      (confirmPurge?.id === r.id &&
                      confirmPurge.deletedAt === r.deletedAt ? (
                        <div className="danger-zone">
                          <b>
                            Delete {r.match.toUpperCase()} · Team {r.num} and
                            all revisions forever?
                          </b>
                          <div className="row">
                            <button onClick={() => arm(undefined)}>
                              Cancel
                            </button>
                            <button
                              className="danger"
                              disabled={changing || (!!session && !online)}
                              onClick={() => moveRecord(r, "purge")}
                            >
                              Delete forever
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          className="trash-action"
                          disabled={changing || (!!session && !online)}
                          onClick={() => arm(r)}
                        >
                          Permanently delete
                        </button>
                      ))}
                  </div>
                </section>
              ))}
          </>
        )}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Shell />);
if ("serviceWorker" in navigator && import.meta.env.PROD)
  navigator.serviceWorker.register("/sw.js");
