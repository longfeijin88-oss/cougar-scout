import type { Match } from "./model";

export const home = "623";

export function status(m: Match, now = Date.now() / 1000) {
  const played = m.actual_time && m.actual_time > 0 && m.actual_time <= now;
  const posted = (m.red ?? -1) >= 0 && (m.blue ?? -1) >= 0;
  // Actual play overrides a stale schedule. Without it, suppress future scores.
  const start = m.actual_time || m.predicted_time || m.time;
  if (posted && (!start || start <= now)) return "Completed";
  return played ? "Awaiting results" : "Upcoming";
}

export function bySchedule(a: Match, b: Match) {
  const ta = a.predicted_time || a.time,
    tb = b.predicted_time || b.time;
  if (ta && tb && ta !== tb) return ta - tb;
  if (!!ta !== !!tb) return ta ? -1 : 1;
  const rounds = ["pm", "qm", "ef", "qf", "sf", "f"];
  const order = (m: Match) =>
    rounds.findIndex((prefix) => m.key.startsWith(prefix));
  return (
    order(a) - order(b) || a.key.localeCompare(b.key, "en", { numeric: true })
  );
}

export function nextMatch(matches: Match[]): Match | undefined {
  return matches
    .filter(
      (m) =>
        m.key.startsWith("qm") &&
        m.teams.includes(home) &&
        status(m) === "Upcoming",
    )
    .sort(bySchedule)[0];
}

export function sides(teams: string[]) {
  const seat = teams.indexOf(home);
  if (seat < 0) return null;
  const red = teams.slice(0, 3),
    blue = teams.slice(3);
  return {
    partners: (seat < 3 ? red : blue).filter((n) => n !== home),
    opponents: seat < 3 ? blue : red,
    red: seat < 3,
  };
}

export function manualMatch(input: string, nums: string[]): Match {
  const key = input.trim().toLowerCase();
  if (!/^(?:qm|pm|(?:ef|qf|sf|f)[1-9]\d*m)[1-9]\d*$/.test(key))
    throw Error("Enter a match ID like qm8, sf2m1 or f1m2.");
  const teams = nums.map((n) => n.trim().replace(/^frc/i, ""));
  if (
    teams.length !== 6 ||
    new Set(teams).size !== 6 ||
    teams.some((n) => !/^[1-9]\d{0,4}$/.test(n))
  )
    throw Error("Enter six distinct team numbers.");
  return { key, teams };
}
