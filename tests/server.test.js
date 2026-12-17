import { test } from "node:test";
import assert from "node:assert/strict";
import { makeApp, proxy, migration, provision } from "../server.js";
import { once } from "node:events";

async function start(t, app) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return async (path, body, token = "", method = body ? "POST" : "GET") => {
    const result = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      },
    );
    return { code: result.status, ...(await result.json()) };
  };
}

test("proxy validates cache and normalizes TBA keys", async (t) => {
  let count = 0;
  const getter = proxy("test", async (url, { headers }) => {
    count++;
    assert.equal(headers["X-TBA-Auth-Key"], "test");
    if (count === 1)
      return Response.json([], {
        headers: { ETag: "v1", "Cache-Control": "max-age=0" },
      });
    assert.equal(headers["If-None-Match"], "v1");
    return new Response(null, {
      status: 304,
      headers: { "Cache-Control": "max-age=60" },
    });
  });
  const call = await start(
    t,
    makeApp(null, (path) =>
      path.endsWith("/matches")
        ? [
            {
              key: "2026test_sf1m1",
              alliances: {
                red: { team_keys: ["frc623"], score: 0 },
                blue: { team_keys: ["frc2"], score: 0 },
              },
            },
          ]
        : path.endsWith("simple")
          ? []
          : { timezone: "America/New_York" },
    ),
  );
  for (let i = 0; i < 3; i++) assert.deepEqual(await getter("/test"), []);
  assert.equal(count, 2);
  const { matches } = await call("event/2026test");
  assert.equal(matches[0].key, "sf1m1");
  assert.equal(matches[0].red, 0);
  assert.deepEqual(matches[0].teams, ["623", "2"]);
  assert.equal((await call("sync", {})).code, 503);
});

test(
  "auth, idempotency, edits, conflicts and role permissions",
  { skip: !process.env.TEST_PGLITE },
  async (t) => {
    const { PGlite } = await import(process.env.TEST_PGLITE);
    const db = new PGlite();
    t.after(() => db.close());
    await db.exec(migration);
    const pool = {
      connect: async () => pool,
      query: db.query.bind(db),
      release() {},
    };
    const call = await start(t, makeApp(pool));
    const password = "sample-passphrase";
    async function login(id) {
      await provision(pool, id, id, password);
      return (await call("login", { id, password })).token;
    }
    const scout = await login("scout"),
      lead = await login("lead"),
      strategist = await login("strategist");
    const event = "2026test";
    const r = {
      id: "1",
      num: "623",
      owner: "scout",
      rev: 1,
      at: 234,
      event,
      match: "qm1",
      station: "R1",
      name: "Cougars",
      start: "",
      end: "",
      notes: "",
      flags: [],
      auto: 0,
      tele: 20,
      speed: null,
      defense: null,
      accuracy: null,
      driver: null,
    };
    const sync = (rows, token = scout) => call("sync", { event, rows }, token);
    assert.equal((await sync([], "")).code, 401);
    assert.deepEqual((await sync([r], lead)).rejected, ["1"]);
    assert.equal((await sync([r, r])).rows.length, 1);
    assert.equal(
      (await sync([{ ...r, rev: 2, auto: 10 }, r])).rows[0].auto,
      10,
    );
    assert.deepEqual((await sync([{ ...r, rev: 2, auto: 12 }])).rejected, [
      "1",
    ]);
    const r2 = { ...r, id: "2", owner: "lead" };
    assert.deepEqual(
      (await sync([r2], lead)).rows.map((r) => r.approved),
      [false, false],
    );
    assert.equal((await call("approve", { event, id: "1" }, scout)).code, 403);
    assert.equal((await call("approve", { event, id: "1" }, lead)).code, 200);
    assert.equal(
      (await sync([r2], lead)).rows.filter((r) => r.approved).length,
      1,
    );
    const move = (action, token, id = "1", rev = 2, scope = event) =>
      call("report-state", { action, event: scope, id, rev }, token);
    assert.equal((await move("delete", strategist)).code, 403);
    assert.equal((await move("delete", scout, "1", 1)).code, 409);
    assert.equal((await move("delete", lead, "1", 2, "other")).code, 404);
    assert.equal((await move("delete", scout)).trash.length, 1);
    assert.equal((await move("delete", scout)).trash.length, 1);
    assert.equal((await call("approve", { event, id: "1" }, lead)).code, 404);
    assert.equal(
      (await sync([r])).rows.some((x) => x.id === "1"),
      false,
    );
    assert.deepEqual((await sync([{ ...r, rev: 3 }])).rejected, ["1"]);
    assert.equal(
      (await move("restore", scout)).rows.find((x) => x.id === "1").approved,
      true,
    );
    assert.equal((await move("delete", lead)).code, 200);
    assert.equal((await move("restore", scout)).code, 403);
    const replacement = { ...r, id: "replacement" };
    assert.equal(
      (await sync([replacement])).rows.find((x) => x.id === "replacement")
        .approved,
      true,
    );
    const restored = await move("restore", lead);
    assert.equal(restored.trash.length, 0);
    assert.equal(restored.rows.filter((x) => x.approved).length, 0);
    assert.equal((await call("approve", { event, id: "1" }, lead)).code, 200);
    assert.equal((await sync([])).rows.filter((x) => x.approved).length, 1);
    const purge = (token, deletedAt) =>
      call(
        "report-state",
        { event, id: "1", rev: 2, deletedAt, action: "purge" },
        token,
      );
    assert.equal((await purge(lead)).code, 409);
    const { deletedAt } = (await move("delete", scout)).trash[0];
    assert.equal((await purge(scout, deletedAt)).code, 403);
    assert.equal((await purge(lead, "stale")).code, 409);
    assert.deepEqual((await purge(lead, deletedAt)).purged, ["1"]);
    assert.equal((await move("restore", lead)).code, 404);
    const replay = await sync([{ ...r, rev: 3 }]);
    assert.equal(replay.rows.length, 2);
    assert.equal(replay.trash.length, 0);
    assert.deepEqual(replay.purged, ["1"]);
    for (const table of ["reports", "revisions", "decisions", "report_trash"])
      assert.equal(
        (await db.query("SELECT id FROM " + table + " WHERE id=$1", ["1"])).rows
          .length,
        0,
      );
    const route = "coverage/" + event;
    const slot = {
      key: "qm42",
      teams: ["1", "2", "3", "4", "5", "623"],
      owners: ["scout", "", "", "", "", "lead"],
    };
    const publish = (token, version, slots) =>
      call(route, { version, slots }, token, "PUT");
    assert.equal((await publish(scout, 0, [slot])).code, 403);
    assert.equal((await publish(strategist, 0, [slot])).code, 403);
    assert.equal((await publish(lead, 0, [slot, slot])).code, 400);
    for (const id of ["scout", "unknown"]) {
      assert.equal(
        (
          await publish(lead, 0, [
            { ...slot, owners: ["scout", id, "", "", "", ""] },
          ])
        ).code,
        400,
      );
    }
    const plan = await publish(lead, 0, [slot]);
    assert.equal(plan.version, 1);
    assert.equal(plan.roster.length, 3);
    assert.equal((await publish(lead, 0, [])).code, 409);
    const view = await call(route, undefined, scout);
    assert.deepEqual(view.slots, [slot]);
    assert.deepEqual(view.roster, []);
    assert.equal((await call("coverage/other", undefined, lead)).version, 0);
    const path = "plan/" + event + "/picklist";
    assert.equal((await call(path, { value: "623" }, scout, "PUT")).code, 403);
    assert.equal(
      (await call(path, { value: "623" }, strategist, "PUT")).code,
      200,
    );
    assert.equal((await call(path, undefined, lead)).value, "623");
    assert.equal((await call(path, undefined, scout)).code, 403);
  },
);
