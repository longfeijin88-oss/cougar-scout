import { bySchedule, status } from "./match.ts";
import type { Match, User } from "./model.ts";
import type { Row } from "./records.ts";
export type Slot = Pick<Match, "key" | "teams" | "time"> & { owners: string[] };
export type Board = { slots: Slot[]; version: number; roster: User[] };
export function lineup(m: Match, owners = Array<string>(6).fill("")): Slot {
  return {
    key: m.key,
    teams: m.teams,
    time: m.predicted_time || m.time,
    owners,
  };
}
export function changed(m: Match, s?: Slot) {
  return !!s && s.teams.some((n, i) => m.teams[i] !== n);
}
export function reportStatus(rows: Row[], m: Match, i: number) {
  const reports = rows.filter(
    (r) => !r.superseded && r.match === m.key && r.num === m.teams[i],
  );
  if (!reports.length) return "Missing";
  if (
    reports.length > 1 ||
    !reports[0].approved ||
    (/^[RB][123]$/.test(reports[0].station) &&
      reports[0].station !== "RB"[Math.floor(i / 3)] + ((i % 3) + 1))
  )
    return "Review";
  return "Reported";
}
export function validLineup(m: Match) {
  return (
    m.teams.length === 6 &&
    new Set(m.teams).size === 6 &&
    m.teams.every((n) => /^[1-9]\d{0,4}$/.test(n))
  );
}
// Fill open, unreported stations only. Prefer the least-loaded teammate,
// rotating ties to avoid always giving one person the same station.
export function rotate(
  matches: Match[],
  slots: Slot[],
  pool: string[],
  rows: Row[],
) {
  if (!pool.length) return slots;
  const load = new Map(pool.map((id) => [id, 0]));
  const plan = new Map(slots.map((s) => [s.key, s]));
  for (const s of slots)
    for (const id of s.owners)
      if (load.has(id)) load.set(id, load.get(id)! + 1);
  for (const [j, m] of matches.entries()) {
    const old = plan.get(m.key);
    if (status(m) !== "Upcoming" || !validLineup(m) || changed(m, old))
      continue;
    const owners = old?.owners.slice() || lineup(m).owners;
    const order = pool
      .slice(j % pool.length)
      .concat(pool.slice(0, j % pool.length));
    for (let k = 0; k < 6; k++) {
      const i = pool.length >= 6 ? k : (k + j) % 6;
      if (owners[i] || reportStatus(rows, m, i) !== "Missing") continue;
      const id = order
        .filter((n) => !owners.includes(n))
        .sort((a, b) => load.get(a)! - load.get(b)!)[0];
      if (!id) break;
      owners[i] = id;
      load.set(id, load.get(id)! + 1);
    }
    if (owners.some(Boolean)) plan.set(m.key, lineup(m, owners));
  }
  return [...plan.values()];
}
export function myJobs(
  matches: Match[],
  slots: Slot[],
  user: string,
  rows: Row[],
) {
  return slots
    .flatMap((s) => {
      const i = s.owners.indexOf(user),
        m = matches.find((m) => m.key === s.key) || s;
      if (i < 0 || changed(m, s) || reportStatus(rows, m, i) !== "Missing")
        return [];
      return [{ m, i }];
    })
    .sort(
      (a, b) =>
        Number(status(a.m) !== "Upcoming") -
          Number(status(b.m) !== "Upcoming") || bySchedule(a.m, b.m),
    );
}
