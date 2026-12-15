import { useEffect, useState } from "react";
import type { User } from "./model";
export const session: { user: User; token: string } | null = JSON.parse(
  globalThis.localStorage?.session623 || "null",
);
export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const response = await fetch("/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (session?.token || ""),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => null))?.error ||
        "Request failed " + response.status,
    );
  return response.json();
}
export function usePlan(
  event: string,
  key: string,
  initial: string,
): [string, (s: string) => void] {
  const path = "plan/" + event + "/" + key,
    id = (session?.user.id || "local") + ":" + path;
  const [value, write] = useState<string>(localStorage.getItem(id) ?? initial);
  useEffect(() => {
    let live = true,
      busy = false;
    async function run() {
      if (!session || busy || !navigator.onLine) return;
      busy = true;
      const pending = localStorage.getItem(id + "-pending");
      try {
        if (pending !== null) {
          await flushPlans();
        } else {
          const result = await api(path);
          if (
            live &&
            typeof result.value === "string" &&
            localStorage.getItem(id + "-pending") === null
          ) {
            localStorage.setItem(id, result.value);
            write(result.value);
          }
        }
      } catch {
      } finally {
        busy = false;
      }
    }
    const timer = setTimeout(run, 350),
      interval = setInterval(run, 12000);
    return () => {
      live = false;
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [id, value]);
  return [
    value,
    (s) => {
      localStorage.setItem(id, s);
      if (session) localStorage.setItem(id + "-pending", s);
      write(s);
    },
  ];
}

let flushing = false;
export async function flushPlans() {
  if (!session || flushing || !navigator.onLine) return;
  flushing = true;
  const prefix = session.user.id + ":",
    suffix = "-pending";
  try {
    for (const id of Object.keys(localStorage).filter(
      (k) => k.startsWith(prefix + "plan/") && k.endsWith(suffix),
    )) {
      const value = localStorage.getItem(id);
      if (value === null) continue;
      await api(id.slice(prefix.length, -suffix.length), { value }, "PUT");
      if (localStorage.getItem(id) === value) localStorage.removeItem(id);
    }
  } finally {
    flushing = false;
  }
}
