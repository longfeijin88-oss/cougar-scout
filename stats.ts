import type { Report } from "./model.ts";
// @ts-ignore jstat ships JavaScript without declarations
import jStat from "jstat";
export const labels = {
  auto: "Auto",
  tele: "Teleop",
  total: "Total",
  speed: "Speed",
  accuracy: "Accuracy",
  defense: "Defense",
  driver: "Driver skill",
};
export type Metric = keyof typeof labels;
export const metrics = Object.keys(labels) as Metric[];
export function value(r: Report, k: Metric) {
  if (r.match === "pit" || r.flags.includes("No-show")) return null;
  if (k === "total")
    return r.auto != null && r.tele != null ? r.auto + r.tele : null;
  return r[k] ?? null;
}
export function mean(x: number[]) {
  return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null;
}
export function summary(
  rows: Report[],
  num: string,
): Record<string, { mean: number | null; n: number }> {
  const team = rows.filter((r) => r.num === num && r.match !== "pit");
  return Object.fromEntries(
    metrics.map((k) => {
      const x = team.map((r) => value(r, k)).filter((v) => v != null);
      return [k, { mean: mean(x), n: x.length }];
    }),
  );
}
export function margin(x: number[]): number | null {
  return x.length < 2
    ? null
    : (jStat.studentt.inv(0.975, x.length - 1) * jStat.stdev(x, true)) /
        Math.sqrt(x.length);
}
export function box(x: number[], minimum: 2 | 5 = 5) {
  if (x.length < minimum) return null;
  const a = x.slice().sort((a, b) => a - b);
  function quantile(p: number) {
    const i = p * (a.length - 1),
      lo = Math.floor(i);
    return a[lo] + (i - lo) * (a[Math.ceil(i)] - a[lo]);
  }
  const q1 = quantile(0.25),
    q3 = quantile(0.75),
    fence = 1.5 * (q3 - q1);
  const inner = a.filter((v) => v >= q1 - fence && v <= q3 + fence);
  return {
    q1,
    q3,
    median: quantile(0.5),
    low: inner[0],
    high: inner[inner.length - 1],
  };
}
