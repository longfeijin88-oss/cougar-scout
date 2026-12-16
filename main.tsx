import "@fontsource-variable/manrope/index.css";
import "./style.css";
import { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ClipboardPenLine,
  ChartColumn,
  Columns3,
  CalendarDays,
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
const tabs = ["Scout", "Team Averages", "Compare", "Matches"];
const icons = [ClipboardPenLine, ChartColumn, Columns3, CalendarDays];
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
      Assigned scout{" "}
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
        className="card welcome"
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
        <img width="64" src="/icon192.png" alt="" />
        <h1>Cougar Scout</h1>
        <p>Oakton Cougar Robotics · 623</p>
        <input
          required
          name="id"
          placeholder="Scout ID"
          aria-label="Scout ID"
        />
        <input
          type="password"
          required
          name="password"
          placeholder="Password"
          aria-label="Password"
        />
        <button className="primary">Sign in</button>
        {err}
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
  const [trashed, showTrash] = state(false);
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
  const trash = store?.trash || [];
  const visible = trashed ? trash : all;
  async function moveRecord(r: Row) {
    if (lock.current) return alert("Syncing. Try again in a moment.");
    const action = trashed ? "restore" : "delete";
    const label = r.match.toUpperCase() + " · Team " + r.num + " · " + r.owner;
    const message = trashed
      ? "Restore " + label + "? Conflicting reports will need lead review."
      : "Move " +
        label +
        " to Trash? This removes it from averages, charts and exports.";
    if (!confirm(message)) return;
    lock.current = true;
    setChanging(true);
    try {
      await changeState(r, action);
      await reload();
      showQR("");
    } catch (e) {
      alert(String(e));
    } finally {
      lock.current = false;
      setChanging(false);
    }
  }
  const rows = filter(all, level, windowSize);
  const changed = (x: Row) => {
    const assigned = data.matches.find((m) => m.key === x.match)?.teams[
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
      edit({ match, station, num, name: names.get(num) || "" }),
  };
  const pending = store?.queue.length || 0;
  const profile = panel === "Team profile",
    stats = summary(rows, num);
  return (
    <>
      <aside>
        <div className="brand">
          <img src="/icon192.png" width="48" alt="" />
          <div>
            Cougar Scout<small>OAKTON · FRC 623</small>
          </div>
        </div>
        <nav>
          {tabs.map((v, i) => {
            const Icon = icons[i];
            return (
              <button
                key={v}
                aria-current={tab === i ? "page" : undefined}
                onClick={() => go(i)}
              >
                <Icon size={21} />
                {v}
              </button>
            );
          })}
        </nav>
        <div className="foot">
          Oakton Cougar Robotics
          <br />
          Team 623
        </div>
      </aside>
      <main>
        <header>
          <button className="context" onClick={() => open("Event settings")}>
            <Settings2 size={18} />
            {event.slice(0, 4)} · {event.slice(4).toUpperCase()}
            <ChevronDown size={16} />
          </button>
          <button className="status" onClick={() => open("Records")}>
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
        <div className="body">
          <div className="heading">
            <h1>{tabs[tab]}</h1>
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
          {tab !== 0 && (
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
              save={save}
            />
          ) : tab === 1 ? (
            <Averages {...props} />
          ) : tab === 2 ? (
            <Compare {...props} />
          ) : (
            <Matches {...props} update={update} refresh={refresh} />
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
              <TeamAccess user={user} pending={pending} />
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
                <p>
                  {session
                    ? "Signed in as " + user.id
                    : "Saved on this device. Shared sync requires server setup."}
                </p>
                <label>
                  Import QR image
                  <input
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
                </label>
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
            {!visible.some((r) => !profile || r.num === num) && (
              <p>{trashed ? "Trash is empty." : "No active reports."}</p>
            )}
            {visible
              .filter((r) => !profile || r.num === num)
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
                  <p>{r.notes}</p>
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
                        onClick={() => moveRecord(r)}
                      >
                        {trashed ? "Restore" : "Delete"}
                      </button>
                    )}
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
