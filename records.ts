import { get, update } from "idb-keyval";
import type { Report } from "./model";
import { session, api } from "./plans.ts";
export type Row = Report & { superseded?: boolean };
type Store = { rows: Row[]; queue: Row[]; history: Row[] };
const blank = (): Store => ({ rows: [], queue: [], history: [] });
const key = (event: string) =>
  "623-" + (session?.user.id || "local") + "-" + event;
export const load = async (event: string): Promise<Store> =>
  (await get(key(event))) || blank();
const group = (a: Report, b: Report) => a.match === b.match && a.num === b.num;
export function merge(s: Store, r: Row, shared: boolean) {
  const old = s.rows.find((x) => x.id === r.id);
  if (old && old.rev >= r.rev) return s;
  if (old && (old.owner !== r.owner || !group(old, r)))
    throw Error("Robot, match and owner cannot change during edits.");
  const rows = s.rows.filter((x) => x.id !== r.id);
  const conflict = rows.some((x) => group(x, r) && !x.superseded);
  if (conflict) for (const x of rows) if (group(x, r)) x.approved = false;
  rows.push({ ...r, approved: !conflict, superseded: false });
  return {
    rows,
    queue: shared ? [...s.queue, r] : [],
    history: [...s.history, r],
  };
}
export function saveRecord(r: Row) {
  return update<Store>(key(r.event), (s) => merge(s || blank(), r, !!session));
}
export async function approve(r: Row) {
  if (session) {
    await api("approve", { event: r.event, id: r.id });
    return;
  }
  await update<Store>(key(r.event), (s) => ({
    ...s!,
    rows: s!.rows.map((x) =>
      group(x, r)
        ? { ...x, approved: x.id === r.id, superseded: x.id !== r.id }
        : x,
    ),
  }));
}
export async function sync(event: string) {
  const snapshot = await load(event);
  const sent = snapshot.queue.slice(0, 50);
  const result: { rows: Row[]; rejected: string[] } = await api("sync", {
    event,
    rows: sent,
  });
  await update<Store>(key(event), (current) => {
    const s = current || blank();
    const queue = s.queue.filter(
      (r) =>
        !sent.some(
          (x) =>
            x.id === r.id && x.rev === r.rev && !result.rejected.includes(x.id),
        ),
    );
    const remote = { ...s, rows: result.rows, queue };
    for (const r of queue) {
      remote.rows = remote.rows.filter((x) => x.id !== r.id);
      const conflict = remote.rows.some((x) => group(r, x) && !x.superseded);
      if (conflict)
        for (const x of remote.rows) if (group(x, r)) x.approved = false;
      remote.rows.push({
        ...r,
        approved: !conflict && !result.rejected.includes(r.id),
      });
    }
    return remote;
  });
  if (result.rejected.length)
    throw Error("Upload rejected. Check account and revision in Records.");
}
export function filter(rows: Row[], level: string, size: number) {
  const list = rows.filter(
    (x) =>
      x.approved &&
      !x.superseded &&
      (x.match === "pit" ||
        (level === "Playoffs"
          ? /^(ef|qf|sf|f)/.test(x.match)
          : level === "Practice"
            ? x.match.startsWith("p")
            : level === "Qualifications"
              ? x.match.startsWith("qm")
              : !x.match.startsWith("p"))),
  );
  const order = (r: Row) =>
    ["pm", "qm", "ef", "qf", "sf", "f"].indexOf(r.match.replace(/\d.*/, ""));
  list.sort(
    (a, b) =>
      order(a) - order(b) ||
      a.match.localeCompare(b.match, "en", { numeric: true }),
  );
  return size
    ? list.filter(
        (r, i) =>
          r.match === "pit" ||
          list.slice(i + 1).filter((x) => x.num === r.num && x.match !== "pit")
            .length < size,
      )
    : list;
}
