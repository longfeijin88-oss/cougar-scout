import express from "express";
import pg from "pg";
import dotenv from "dotenv";
import { readFileSync } from "node:fs";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify, isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

const derive = promisify(scrypt);
const secret = () => randomBytes(32).toString("hex");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const validEvent = (key) =>
  typeof key === "string" && /^[\w-]{1,60}$/.test(key);
const error = (status, message) =>
  Object.assign(new Error(message), { status });
export const migration = readFileSync(
  new URL("./migrations/001.sql", import.meta.url),
  "utf8",
);

async function transaction(pool, work) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}

export async function provision(pool, id, role, password, createOnly = false) {
  if (
    !pool ||
    typeof id !== "string" ||
    typeof password !== "string" ||
    !/^[\w.-]{1,40}$/.test(id || "") ||
    !["lead", "scout", "strategist"].includes(role) ||
    !password ||
    password.length < 12 ||
    password.length > 256
  )
    throw Error(
      "Set DATABASE_URL, COUGAR_PASSWORD (12–256 characters), username and role.",
    );
  const salt = secret();
  const digest = (await derive(password, salt, 64)).toString("hex");
  await transaction(pool, async (db) => {
    if (createOnly) {
      const inserted = await db.query(
        "INSERT INTO scouts VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING RETURNING id",
        [id, role, salt, digest],
      );
      if (!inserted.rows.length)
        throw error(409, "That scout ID is already in use.");
      return;
    }
    await db.query(
      "INSERT INTO scouts VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET role=$2,salt=$3,digest=$4",
      [id, role, salt, digest],
    );
    await db.query("DELETE FROM sessions WHERE owner=$1", [id]);
  });
}

export async function firstLead(pool, password) {
  if (!password) return;
  if ((await pool.query("SELECT id FROM scouts LIMIT 1")).rows.length) return;
  try {
    await provision(pool, "lead", "lead", password, true);
  } catch (e) {
    if (e.status !== 409) throw e;
  }
}

function valid(r, event, user) {
  const str = (s, max = 2000) =>
    typeof s === "string" && s.length <= max && !s.includes("\0");
  const list = (a) =>
    Array.isArray(a) && a.length <= 20 && a.every((s) => str(s));
  return (
    r &&
    r.event === event &&
    r.owner === user.id &&
    str(r.id, 100) &&
    /^[\w-]+$/.test(r.id) &&
    Number.isSafeInteger(r.rev) &&
    r.rev >= 1 &&
    r.rev < 2147483647 &&
    Number.isSafeInteger(r.at) &&
    str(r.num, 6) &&
    /^[1-9]\d*$/.test(r.num) &&
    str(r.match, 40) &&
    /^[a-z0-9_-]+$/.test(r.match) &&
    (r.match === "pit"
      ? list(r.pit)
      : r.station === "Unknown" || /^[RB][123]$/.test(r.station)) &&
    [r.start, r.end, r.name, r.notes].every((s) => str(s)) &&
    list(r.flags) &&
    [r.auto, r.tele].every(
      (n) => n === null || (Number.isSafeInteger(n) && n >= 0),
    ) &&
    [r.speed, r.accuracy, r.driver, r.defense].every(
      (n) => n === null || (Number.isInteger(n) && n >= 1 && n <= 10),
    )
  );
}

// Serialize writers per event. A replay never reopens a resolved conflict.
export async function sync(db, event, user, rows) {
  const rejected = [];
  if (rows.length)
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [event]);
  const purged = new Set(
    (
      await db.query("SELECT id FROM purged_reports WHERE event=$1", [event])
    ).rows.map((x) => x.id),
  );
  for (const raw of rows) {
    if (purged.has(raw?.id)) continue;
    if (!valid(raw, event, user)) {
      rejected.push(raw?.id);
      continue;
    }
    const { approved, superseded, deletedBy, deletedAt, ...r } = raw;
    const old = (await db.query("SELECT body FROM reports WHERE id=$1", [r.id]))
      .rows[0]?.body;
    if (old) {
      if (
        old.owner !== r.owner ||
        old.event !== event ||
        old.num !== r.num ||
        old.match !== r.match
      ) {
        rejected.push(r.id);
        continue;
      }
      if (old.rev >= r.rev) {
        const prev = (
          await db.query("SELECT body FROM revisions WHERE id=$1 AND rev=$2", [
            r.id,
            r.rev,
          ])
        ).rows[0]?.body;
        if (!isDeepStrictEqual(prev, r)) rejected.push(r.id);
        continue;
      }
      if (
        (await db.query("SELECT id FROM report_trash WHERE id=$1", [r.id])).rows
          .length
      ) {
        rejected.push(r.id);
        continue;
      }
      await db.query("UPDATE reports SET body=$2 WHERE id=$1", [r.id, r]);
    } else {
      const others = await db.query(
        "UPDATE reports SET status='pending' WHERE event=$1 AND robot=$2 AND match_key=$3 AND status!='superseded' RETURNING id",
        [event, r.num, r.match],
      );
      await db.query("INSERT INTO reports VALUES($1,$2,$3,$4,$5,$6,$7)", [
        r.id,
        event,
        r.num,
        r.match,
        r.owner,
        r,
        others.rows.length ? "pending" : "approved",
      ]);
    }
    await db.query("INSERT INTO revisions(id,rev,body) VALUES($1,$2,$3)", [
      r.id,
      r.rev,
      r,
    ]);
  }
  const result = await db.query(
    "SELECT body,status,actor,removed_at FROM reports LEFT JOIN report_trash USING(id) WHERE event=$1",
    [event],
  );
  return {
    trash: result.rows
      .filter((x) => x.actor)
      .map(({ body, actor, removed_at }) => ({
        ...body,
        deletedBy: actor,
        deletedAt: removed_at,
      })),
    rows: result.rows
      .filter((x) => !x.actor)
      .map(({ body, status }) => ({
        ...body,
        approved: status === "approved",
        superseded: status === "superseded",
      })),
    purged: [...purged],
    rejected,
  };
}

export function proxy(key, fetchFn = fetch) {
  const cache = new Map();
  return async (path) => {
    if (!key)
      throw error(503, "Set TBA_AUTH_KEY on the server to download events.");
    const old = cache.get(path);
    if (old?.until > Date.now()) return old.value;
    const headers = { "X-TBA-Auth-Key": key };
    if (old?.etag) headers["If-None-Match"] = old.etag;
    const res = await fetchFn("https://www.thebluealliance.com/api/v3" + path, {
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok && !(res.status === 304 && old))
      throw error(
        502,
        "The Blue Alliance returned " +
          res.status +
          ". Check the event and server key.",
      );
    const value = res.status === 304 ? old.value : await res.json();
    const cc =
      res.headers.get("cache-control") ?? (res.status === 304 ? old.cc : "");
    const ttl = /no-cache/i.test(cc)
      ? 0
      : Number(cc.match(/max-age=(\d+)/i)?.[1] || 0);
    const until =
      Date.now() + 1000 * (ttl - Number(res.headers.get("age") || 0));
    cache.delete(path);
    if (cache.size >= 250) cache.delete(cache.keys().next().value);
    if (!/no-store/i.test(cc))
      cache.set(path, {
        value,
        until,
        cc,
        etag: res.headers.get("etag") ?? (res.status === 304 ? old.etag : null),
      });
    return value;
  };
}

export function makeApp(pool, tba = proxy(process.env.TBA_AUTH_KEY)) {
  const app = express(),
    attempts = new Map(),
    shared = !!pool;
  app.disable("x-powered-by");
  app.use(
    "/api",
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
    express.json({ limit: "2mb" }),
  );
  app.get("/healthz", async (req, res) => {
    if (shared) await pool.query("SELECT 1");
    res.json({ ok: true });
  });
  app.get("/api/config", (req, res) => res.json({ shared }));
  app.post("/api/login", async (req, res) => {
    const { id, password } = req.body || {};
    if (
      !shared ||
      typeof id !== "string" ||
      typeof password !== "string" ||
      password.length > 256
    )
      throw error(400, "Invalid sign-in.");
    const now = Date.now();
    for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k);
    const bucket = attempts.get(req.ip) || { until: now + 60000, count: 0 };
    attempts.set(req.ip, bucket);
    if (++bucket.count > 30) throw error(429, "Retry in one minute.");
    const account = (await pool.query("SELECT * FROM scouts WHERE id=$1", [id]))
      .rows[0];
    const check = await derive(password, account?.salt || secret(), 64);
    if (!account || !timingSafeEqual(check, Buffer.from(account.digest, "hex")))
      throw error(401, "Invalid credentials.");
    const token = secret();
    await pool.query("INSERT INTO sessions(token_hash,owner) VALUES($1,$2)", [
      hash(token),
      id,
    ]);
    res.json({ token, user: { id, role: account.role } });
  });
  app.use("/api", async (req, res, next) => {
    if (!shared) {
      if (req.method === "GET" && req.path.startsWith("/event")) return next();
      throw error(503, "Shared database disabled.");
    }
    const token = req.get("Authorization")?.match(/^Bearer (\w+)$/)?.[1];
    const user =
      token &&
      (
        await pool.query(
          "SELECT id,role FROM sessions JOIN scouts ON owner=id WHERE token_hash=$1 AND expires>now()",
          [hash(token)],
        )
      ).rows[0];
    if (!user) throw error(401, "Sign in again.");
    req.user = user;
    next();
  });
  app.post("/api/logout", async (req, res) => {
    await pool.query("DELETE FROM sessions WHERE token_hash=$1", [
      hash(req.get("Authorization").slice(7)),
    ]);
    res.json({ ok: true });
  });
  app.post("/api/members", async (req, res) => {
    if (req.user.role !== "lead")
      throw error(403, "Only leads can create accounts.");
    const { id, role, password } = req.body || {};
    if (
      typeof id !== "string" ||
      !/^[a-zA-Z0-9_.-]{1,40}$/.test(id) ||
      !["scout", "strategist"].includes(role) ||
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 256
    )
      throw error(
        400,
        "Choose a valid ID, a scout or strategist role, and a password of 12 to 256 characters.",
      );
    await provision(pool, id, role, password, true);
    res.status(201).json({ id, role });
  });
  app.get("/api/events/:year", async (req, res) => {
    if (!/^\d{4}$/.test(req.params.year)) throw error(400, "Invalid year.");
    const events = await tba("/team/frc623/events/" + req.params.year);
    res.json(
      events.map((e) => ({ key: e.key, name: e.name, zone: e.timezone })),
    );
  });
  app.get("/api/event/:key", async (req, res) => {
    const key = req.params.key;
    if (!validEvent(key)) throw error(400, "Invalid event.");
    const path = "/event/" + key;
    const [info, teams, matches] = await Promise.all([
      tba(path),
      tba(path + "/teams/simple"),
      tba(path + "/matches"),
    ]);
    res.json({
      zone: info.timezone || "UTC",
      updated: Date.now(),
      teams: teams.map((t) => ({
        num: String(t.team_number),
        name: t.nickname || "",
      })),
      matches: matches.map(
        ({
          key: k,
          time,
          predicted_time,
          actual_time,
          alliances: { red, blue },
        }) => ({
          key: k.slice(key.length + 1),
          time,
          predicted_time,
          actual_time,
          red: red.score,
          blue: blue.score,
          teams: [...red.team_keys, ...blue.team_keys].map((t) =>
            t.replace(/^frc/, ""),
          ),
        }),
      ),
    });
  });
  app.post("/api/sync", async (req, res) => {
    const { event, rows } = req.body || {};
    if (!validEvent(event) || !Array.isArray(rows))
      throw error(400, "Invalid payload.");
    res.json(await transaction(pool, (db) => sync(db, event, req.user, rows)));
  });
  app.post("/api/report-state", async (req, res) => {
    const { event, id, rev, action } = req.body || {};
    if (
      !validEvent(event) ||
      typeof id !== "string" ||
      !Number.isSafeInteger(rev) ||
      !["delete", "restore", "purge"].includes(action)
    )
      throw error(400, "Invalid record action.");
    const result = await transaction(pool, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [event]);
      const row = (
        await db.query(
          "SELECT owner,robot,match_key,body,status,actor,removed_at,previous_status FROM reports LEFT JOIN report_trash USING(id) WHERE event=$1 AND id=$2",
          [event, id],
        )
      ).rows[0];
      if (!row) throw error(404, "Unknown record. Sync and retry.");
      if (
        req.user.role !== "lead" &&
        (row.owner !== req.user.id || (row.actor && row.actor !== req.user.id))
      )
        throw error(
          403,
          "Only the owner or a lead can change this record. Lead deletions require lead restoration.",
        );
      if (row.body.rev !== rev)
        throw error(
          409,
          "Report changed. Sync and review the new version first.",
        );
      if (action === "purge") {
        if (req.user.role !== "lead")
          throw error(403, "Only leads can permanently delete reports.");
        if (
          !row.actor ||
          new Date(row.removed_at).toISOString() !== req.body.deletedAt
        )
          throw error(409, "Trash changed. Sync and review the report again.");
        await db.query("INSERT INTO purged_reports(event,id) VALUES($1,$2)", [
          event,
          id,
        ]);
        await db.query("DELETE FROM decisions WHERE id=$1", [id]);
        await db.query("DELETE FROM revisions WHERE id=$1", [id]);
        await db.query("DELETE FROM report_trash WHERE id=$1", [id]);
        await db.query("DELETE FROM reports WHERE id=$1", [id]);
      } else if (action === "delete" && !row.actor) {
        await db.query(
          "INSERT INTO report_trash(id,actor,previous_status) VALUES($1,$2,$3)",
          [id, req.user.id, row.status],
        );
        await db.query("UPDATE reports SET status='superseded' WHERE id=$1", [
          id,
        ]);
      } else if (action === "restore" && row.actor) {
        const others = await db.query(
          "SELECT id FROM reports WHERE event=$1 AND robot=$2 AND match_key=$3 AND id<>$4 AND status!='superseded'",
          [event, row.robot, row.match_key, id],
        );
        let status = row.previous_status;
        if (others.rows.length && status !== "superseded") {
          await db.query(
            "UPDATE reports SET status='pending' WHERE event=$1 AND robot=$2 AND match_key=$3 AND status='approved'",
            [event, row.robot, row.match_key],
          );
          status = "pending";
        }
        await db.query("UPDATE reports SET status=$2 WHERE id=$1", [
          id,
          status,
        ]);
        await db.query("DELETE FROM report_trash WHERE id=$1", [id]);
      }
      return sync(db, event, req.user, []);
    });
    res.json(result);
  });
  app.post("/api/approve", async (req, res) => {
    const { event, id } = req.body || {};
    if (req.user.role !== "lead") throw error(403, "Lead role required.");
    if (!validEvent(event) || typeof id !== "string")
      throw error(400, "Invalid selection.");
    await transaction(pool, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [event]);
      const row = (
        await db.query(
          "SELECT robot,match_key FROM reports WHERE event=$1 AND id=$2 AND NOT EXISTS (SELECT 1 FROM report_trash WHERE id=$2)",
          [event, id],
        )
      ).rows[0];
      if (!row) throw error(404, "Unknown record.");
      await db.query(
        "UPDATE reports SET status='superseded' WHERE event=$1 AND robot=$2 AND match_key=$3",
        [event, row.robot, row.match_key],
      );
      await db.query("UPDATE reports SET status='approved' WHERE id=$1", [id]);
      await db.query("INSERT INTO decisions(id,reviewer) VALUES($1,$2)", [
        id,
        req.user.id,
      ]);
    });
    res.json({ ok: true });
  });
  // Treat a multi-match rotation as one versioned plan. Never let stale
  // browser tabs overwrite another lead's published assignments.
  app.all("/api/coverage/:event", async (req, res) => {
    const { event } = req.params;
    if (!validEvent(event)) throw error(400, "Invalid event.");
    const editing = req.method === "PUT",
      lead = req.user.role === "lead";
    if (!editing && req.method !== "GET") throw error(405, "Invalid method.");
    if (editing && !lead) throw error(403, "Only leads can publish coverage.");
    const result = await transaction(pool, async (db) => {
      if (editing)
        await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [event]);
      const roster = lead
        ? (await db.query("SELECT id,role FROM scouts ORDER BY id")).rows
        : [];
      const args = [event, "coverage", "stations"];
      const stored = (
        await db.query(
          "SELECT body FROM planning WHERE event=$1 AND kind=$2 AND item=$3",
          args,
        )
      ).rows[0]?.body || { version: 0, slots: [] };
      if (!editing) return { ...stored, roster };
      const { version, slots } = req.body || {};
      if (version !== stored.version)
        throw error(
          409,
          "Coverage changed. Reload the published plan before editing.",
        );
      if (!Array.isArray(slots) || slots.length > 1000)
        throw error(400, "Invalid coverage plan.");
      const seen = new Set(),
        ids = new Set(roster.map((u) => u.id));
      const clean = slots.map((slot) => {
        const { key, teams, owners, time } = slot || {};
        if (
          typeof key !== "string" ||
          key.length > 40 ||
          !/^(?:qm|pm|(?:ef|qf|sf|f)[1-9]\d*m)[1-9]\d*$/.test(key) ||
          seen.has(key) ||
          !Array.isArray(teams) ||
          teams.length !== 6 ||
          new Set(teams).size !== 6 ||
          !teams.every(
            (n) => typeof n === "string" && /^[1-9]\d{0,4}$/.test(n),
          ) ||
          !Array.isArray(owners) ||
          owners.length !== 6 ||
          !owners.every((n) => n === "" || ids.has(n)) ||
          new Set(owners.filter(Boolean)).size !== owners.filter(Boolean).length
        )
          throw error(
            400,
            "Each match needs six distinct robots and each scout can cover only one station. Check the roster.",
          );
        seen.add(key);
        return {
          key,
          teams,
          owners,
          ...(Number.isSafeInteger(time) && time > 0 && time < 1e11
            ? { time }
            : {}),
        };
      });
      const plan = { slots: clean, version: version + 1 };
      await db.query(
        "INSERT INTO planning VALUES($1,$2,$3,$4,$5) ON CONFLICT(event,kind,item) DO UPDATE SET body=$4,updated_by=$5",
        [...args, plan, req.user.id],
      );
      return { ...plan, roster };
    });
    res.json(result);
  });
  app.all("/api/plan/:event/:key", async (req, res) => {
    const { event, key } = req.params;
    if (!validEvent(event) || key.length > 200)
      throw error(400, "Invalid plan.");
    const assignment = key.startsWith("assignment-");
    const privileged =
      req.user.role === "lead" ||
      (!assignment && req.user.role === "strategist");
    if (!privileged && !(assignment && req.method === "GET"))
      throw error(403, "Permission denied.");
    const args = [event, assignment ? "assignment" : "strategy", key];
    if (req.method === "GET") {
      const data = await pool.query(
        "SELECT body FROM planning WHERE event=$1 AND kind=$2 AND item=$3",
        args,
      );
      return res.json(data.rows[0]?.body || { value: null });
    }
    if (req.method !== "PUT" || typeof req.body?.value !== "string")
      throw error(400, "Invalid plan.");
    await pool.query(
      "INSERT INTO planning VALUES($1,$2,$3,$4,$5) ON CONFLICT(event,kind,item) DO UPDATE SET body=$4,updated_by=$5",
      [...args, { value: req.body.value }, req.user.id],
    );
    res.json({ ok: true });
  });
  app.use(express.static("dist", { dotfiles: "deny" }));
  app.use((e, req, res, next) => {
    const code = e.status || 500;
    res.status(code).json({
      error:
        code === 500
          ? "Server unavailable. Retry later."
          : e.type
            ? "Invalid request body."
            : e.message,
    });
  });
  return app;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  dotenv.config({ quiet: true });
  const pool = process.env.DATABASE_URL
    ? new pg.Pool({ connectionString: process.env.DATABASE_URL })
    : null;
  if (
    !pool &&
    (process.env.REQUIRE_SHARED === "true" ||
      !["localhost", "127.0.0.1", "::1"].includes(
        process.env.HOST || "127.0.0.1",
      ))
  )
    throw Error(
      "A shared server requires DATABASE_URL. Use 127.0.0.1 for local mode.",
    );
  if (pool) {
    await pool.query(migration);
    if (process.argv[2] !== "user") {
      await firstLead(pool, process.env.FIRST_LEAD_PASSWORD);
      if (
        process.env.REQUIRE_SHARED === "true" &&
        !(await pool.query("SELECT id FROM scouts WHERE role='lead' LIMIT 1"))
          .rows.length
      )
        throw Error("Create a lead or set FIRST_LEAD_PASSWORD before launch.");
    }
  }
  if (process.argv[2] === "user") {
    await provision(
      pool,
      process.argv[3],
      process.argv[4],
      process.env.COUGAR_PASSWORD,
    );
    await pool.end();
  } else {
    const host = process.env.HOST || "127.0.0.1",
      port = Number(process.env.PORT || 3000);
    makeApp(pool).listen(port, host, () =>
      console.log("Cougar Scout listening on " + host + ":" + port),
    );
  }
}
