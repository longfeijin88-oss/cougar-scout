import { useEffect, useState, useRef } from "react";
import { api, session } from "./plans";
import type { Board, Slot } from "./rotation";

export function useCoverage(event: string, id: string) {
  const path = "coverage/" + event,
    cache = JSON.stringify(["stations", session?.user.id || null, event]);
  const empty: Board = {
    version: 0,
    slots: [],
    roster: session ? [] : [{ id, role: "lead" }],
  };
  function cached(): Board {
    const saved = JSON.parse(localStorage.getItem(cache) || "null") || empty;
    if (!session && !saved.roster.some((r: { id: string }) => r.id === id))
      saved.roster.push({ id, role: "lead" });
    return saved;
  }
  const [board, set] = useState(cached),
    [message, tell] = useState(""),
    generation = useRef(0);
  function receive(b: Board) {
    set((prev) => (prev.version > b.version ? prev : b));
    tell("");
    try {
      if (cached().version <= b.version)
        localStorage.setItem(cache, JSON.stringify(b));
    } catch {
      tell("This device could not cache assignments.");
    }
  }
  async function refresh() {
    const token = ++generation.current;
    if (!session) {
      set(cached());
      return;
    }
    if (!navigator.onLine) {
      tell("Offline · Showing saved assignments.");
      return;
    }
    try {
      const next = await api(path);
      if (token === generation.current) receive(next);
    } catch (e) {
      if (token === generation.current)
        tell("Could not refresh assignments. " + String(e));
    }
  }
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 15000);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      generation.current++;
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, [cache]);
  async function publish(version: number, slots: Slot[]) {
    let result: Board;
    if (session) {
      try {
        result = await api(path, { version, slots }, "PUT");
      } catch (e) {
        await refresh();
        throw e;
      }
    } else {
      if (cached().version !== version) {
        await refresh();
        throw Error("Plan changed in another tab.");
      }
      result = { version: version + 1, slots, roster: board.roster };
      localStorage.setItem(cache, JSON.stringify(result));
    }
    generation.current++;
    receive(result);
  }
  return { board, refresh, publish, message };
}
