import { get, update } from "idb-keyval";
import type { Report } from "./model";
import { session, api } from "./plans.ts";
export type Row = Report & {
  superseded?: boolean;
  deletedBy?: string;
  deletedAt?: string;
};
type Action = "delete" | "restore" | "purge";
type Store = {
  purged?: string[];
  trash?: Row[];
  rows: Row[];
  queue: Row[];
  history: Row[];
};
const blank = (): Store => ({ rows: [], queue: [], history: [] });
const key = (event: string) =>
  "623-" + (session?.user.id || "local") + "-" + event;
export const load = async (event: string): Promise<Store> =>
  (await get(key(event))) || blank();
const group = (a: Report, b: Report) => a.match === b.match && a.num === b.num;
export function merge(s: Store, r: Row, shared: boolean) {
  if (s.purged?.includes(r.id)) throw Error("Report permanently deleted.");
  if (s.trash?.some((x) => x.id === r.id))
    throw Error("Report is in Trash. Restore it first.");
  const old = s.rows.find((x) => x.id === r.id);
  if (old && old.rev >= r.rev) return s;
  if (old && (old.owner !== r.owner || !group(old, r)))
    throw Error("Robot, match and owner cannot change during edits.");
  const rows = s.rows.filter((x) => x.id !== r.id);
  const conflict = rows.some((x) => group(x, r) && !x.superseded);
  if (conflict) for (const x of rows) if (group(x, r)) x.approved = false;
  rows.push({ ...r, approved: !conflict, superseded: false });
  return {
    ...s,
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
function forget(s: Store, ids: string[]): Store {
  if (!ids.length) return s;
  const gone = new Set([...(s.purged || []), ...ids]);
  const keep = (r: Row) => !gone.has(r.id);
  return {
    purged: [...gone],
    queue: s.queue.filter(keep),
    history: s.history.filter(keep),
    rows: s.rows.filter(keep),
    trash: s.trash?.filter(keep),
  };
}
function removeDrafts(event: string, ids: string[]) {
  if (!ids.length) return;
  const gone = new Set(ids);
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith('["draft",')) continue;
      const [, scope, , , id] = JSON.parse(k);
      if (scope === event && gone.has(id)) localStorage.removeItem(k);
    }
  } catch {
    /* Storage can be disabled in private browsing. */
  }
}
export function localState(s: Store, r: Row, action: Action): Store {
  const trash = s.trash || [];
  const item = (action === "delete" ? s.rows : trash).find(
    (x) => x.id === r.id,
  );
  if (!item || item.rev !== r.rev)
    throw Error("Record changed. Reopen Records.");
  if (action === "purge") {
    if (!r.deletedAt || item.deletedAt !== r.deletedAt)
      throw Error("Trash changed. Reopen Records.");
    return forget(s, [item.id]);
  }
  if (action === "delete")
    return {
      ...s,
      rows: s.rows.filter((x) => x.id !== r.id),
      trash: [
        ...trash,
        { ...item, deletedBy: "Local", deletedAt: new Date().toISOString() },
      ],
    };
  const { deletedBy, deletedAt, ...restored } = item;
  const conflict =
    !restored.superseded && s.rows.some((x) => group(x, r) && !x.superseded);
  const rows = s.rows.map((x) =>
    conflict && group(x, r) ? { ...x, approved: false } : x,
  );
  return {
    ...s,
    trash: trash.filter((x) => x.id !== r.id),
    rows: [...rows, { ...restored, approved: !conflict && restored.approved }],
  };
}
export async function changeState(r: Row, action: Action) {
  if (!session) {
    await update<Store>(key(r.event), (s) =>
      localState(s || blank(), r, action),
    );
    if (action === "purge") removeDrafts(r.event, [r.id]);
    return;
  }
  if (!navigator.onLine) throw Error("Reconnect to change shared records.");
  if ((await load(r.event)).queue.some((x) => x.id === r.id))
    throw Error("Sync this report before deleting it.");
  const result = await api("report-state", {
    event: r.event,
    id: r.id,
    rev: r.rev,
    deletedAt: r.deletedAt,
    action,
  });
  await reconcile(r.event, [], result);
}
export async function sync(event: string) {
  const snapshot = await load(event);
  const sent = snapshot.queue.slice(0, 50);
  const result: { rows: Row[]; rejected: string[] } = await api("sync", {
    event,
    rows: sent,
  });
  await reconcile(event, sent, result);
}
async function reconcile(
  event: string,
  sent: Row[],
  result: { purged?: string[]; rows: Row[]; trash?: Row[]; rejected: string[] },
) {
  const trash = result.trash || [];
  await update<Store>(key(event), (current) => {
    const s = forget(current || blank(), result.purged || []);
    const queue = s.queue.filter(
      (r) =>
        !trash.some((x) => x.id === r.id) &&
        !sent.some(
          (x) =>
            x.id === r.id && x.rev === r.rev && !result.rejected.includes(x.id),
        ),
    );
    const remote = { ...s, trash, rows: result.rows, queue };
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
    return forget(remote, s.purged || []);
  });
  removeDrafts(event, result.purged || []);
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

// Recheck the IndexedDB snapshot inside one transaction before committing the batch.
export function saveBatch(event: string, batch: Report[]) {
  return update<Store>(key(event), (current) => {
    const s = current || blank();
    const seen = new Set(
      [...s.rows, ...(s.trash || [])].map((r) => r.num + "/" + r.match),
    );
    const rows = batch.map((r) => {
      const k = r.num + "/" + r.match;
      if (r.event !== event || seen.has(k))
        throw Error("Records changed. Reopen the preview to check duplicates.");
      seen.add(k);
      return { ...r, id: crypto.randomUUID(), at: Date.now(), approved: true };
    });
    return {
      ...s,
      rows: [...s.rows, ...rows],
      history: [...s.history, ...rows],
      queue: session ? [...s.queue, ...rows] : s.queue,
    };
  });
}
