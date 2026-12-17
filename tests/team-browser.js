import { chromium } from "@playwright/test";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { makeApp, firstLead, migration } from "../server.js";
const { PGlite } = await import(
  process.env.TEST_PGLITE || "@electric-sql/pglite"
);
const db = new PGlite();
await db.exec(migration);
const pool = {
  connect: async () => pool,
  query: db.query.bind(db),
  release() {},
};
const password = randomUUID();
await firstLead(pool, password);
await firstLead(pool, randomUUID());
const server = makeApp(pool).listen(0, "127.0.0.1");
await once(server, "listening");
const url = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
});
try {
  const button = (p, name) => p.getByRole("button", { name, exact: true });
  async function login(id) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 840 },
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    await p.goto(url);
    await p.getByLabel("Scout ID", { exact: true }).fill(id);
    await p.getByLabel("Password", { exact: true }).fill(password);
    await button(p, "Sign in").click();
    await p
      .locator(".status")
      .getByText("Synced")
      .or(p.locator(".status").filter({ hasText: "Synced" }))
      .first()
      .waitFor();
    return p;
  }
  assert.equal((await fetch(url + "/healthz")).status, 200);
  const lead = await login("lead");
  await lead.locator(".context").click();
  await lead.getByText("Add a teammate").click();
  await lead.getByLabel("New scout ID").fill("scout07");
  await lead.getByLabel("Password", { exact: true }).fill(password);
  await button(lead, "Create account").click();
  await lead.getByText(/Created scout account/).waitFor();
  await button(lead, "Close").click();
  const scout = await login("scout07");
  const token = await scout.evaluate(
    () => JSON.parse(localStorage.session623).token,
  );
  const request = (path, token, body) =>
    fetch(url + "/api/" + path, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  assert.equal(
    (await request("members", token, { id: "other", role: "scout", password }))
      .status,
    403,
  );
  const admin = await lead.evaluate(
    () => JSON.parse(localStorage.session623).token,
  );
  assert.equal(
    (
      await request("members", admin, {
        id: "scout07",
        role: "strategist",
        password,
      })
    ).status,
    409,
  );
  await scout.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await scout.context().setOffline(true);
  await scout.getByLabel("Team number").fill("623");
  await button(scout, "Auto points +10").click();
  await scout.getByLabel("Teleop points", { exact: true }).fill("30");
  await button(scout, "Review report").click();
  await button(scout, "Save report").click();
  await scout.locator(".status").filter({ hasText: "1 pending" }).waitFor();
  await scout.reload();
  await scout.locator(".status").filter({ hasText: "1 pending" }).waitFor();
  await scout.context().setOffline(false);
  await scout.locator(".status").filter({ hasText: "Synced" }).waitFor();
  await lead.reload();
  await lead.locator(".status").filter({ hasText: "Synced" }).waitFor();
  await button(lead, "Team Averages").click();
  assert((await lead.locator("main").innerText()).includes("40.0"));
  assert.equal((await db.query("select * from reports")).rows.length, 1);
  await lead.getByRole("button", { name: /Records/ }).click();
  const popups = [];
  lead.on("dialog", (d) => {
    popups.push(d.message());
    d.accept();
  });
  await button(lead, "Delete").click();
  await button(lead, "Trash (1)").waitFor();
  assert(!(await lead.locator("main").innerText()).includes("40.0"));
  await scout.reload();
  await scout.locator(".status").filter({ hasText: "Synced" }).waitFor();
  await scout.getByRole("button", { name: /Records/ }).click();
  await button(scout, "Trash (1)").click();
  assert.equal(await button(scout, "Restore").count(), 0);
  await button(scout, "Close").click();
  await button(lead, "Trash (1)").click();
  assert.equal(await button(lead, "Permanently delete").count(), 1);
  await button(lead, "Restore").click();
  await button(lead, "Active (1)").waitFor();
  assert((await lead.locator("main").innerText()).includes("40.0"));
  await button(lead, "Import data").click();
  await lead.getByLabel("Choose data file").setInputFiles({
    name: "new.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Team,Match,Auto,Teleop\n623,1,10,30\n623,2,20,50"),
  });
  assert.deepEqual(popups, []);
  const saved = lead.waitForResponse(
    (r) =>
      r.url().endsWith("/api/sync") &&
      r.request().postDataJSON().rows?.length === 1,
  );
  await button(lead, "Save 1 ready reports").click();
  assert.deepEqual((await (await saved).json()).rejected, []);
  await scout.reload();
  await scout.locator(".status").filter({ hasText: "Synced" }).waitFor();
  await button(scout, "Team Averages").click();
  assert((await scout.locator("main").innerText()).includes("55.0"));
  await button(lead, "Active (2)").click();
  await lead
    .locator(".record")
    .filter({ hasText: "QM2" })
    .getByText("Delete", { exact: true })
    .click();
  await button(lead, "Trash (1)").click();
  await button(lead, "Permanently delete").click();
  await button(lead, "Delete forever").click();
  await button(lead, "Trash (0)").waitFor();
  await scout.reload();
  await scout.locator(".status").filter({ hasText: "Synced" }).waitFor();
  await scout.getByRole("button", { name: /Records/ }).click();
  await button(scout, "Active (1)").waitFor();
  await button(scout, "Trash (0)").waitFor();
  await button(scout, "Close").click();
  await button(lead, "Close").click();
  await button(lead, "Matches").click();
  await button(lead, "+ Manual match").click();
  await lead.locator("[name=key]").fill("qm42");
  for (const [j, station] of ["R1", "R2", "R3", "B1", "B2", "B3"].entries()) {
    await lead
      .locator("[name=" + station + "]")
      .fill(["623", "1727", "5338", "4419", "2781", "8024"][j]);
  }
  await button(lead, "Add match").click();
  await button(lead, "B2 Team 2781").click();
  await button(lead, "Scout 2781 →").waitFor();
  await button(lead, "Coverage").click();
  await button(lead, "Preview rotation").click();
  await lead.getByLabel("Scout for R1").selectOption("");
  await lead.getByLabel("Scout for B2").selectOption("scout07");
  assert(
    await lead
      .getByLabel("Scout for R1")
      .locator("option[value=scout07]")
      .isDisabled(),
  );
  await button(lead, "Publish assignments").click();
  await lead.getByText("Assignments published.").waitFor();
  await button(scout, "Coverage").click();
  await scout.getByText("QM42 · 1 of 6 assigned").waitFor();
  assert.equal(await button(scout, "Preview rotation").count(), 0);
  await scout.getByText(/Event coverage/).click();
  await scout.getByLabel("Filter coverage").selectOption("Mine");
  await scout
    .locator(".overview-list button")
    .filter({ hasText: "B2" })
    .click();
  await scout.context().setOffline(true);
  await scout.reload();
  await scout
    .getByRole("button", { name: /Your next assignment · QM42 · B2/ })
    .click();
  assert.equal(await scout.getByLabel("Team number").inputValue(), "2781");
  await button(scout, "Auto points observed zero").click();
  await button(scout, "Teleop points +10").click();
  await button(scout, "Review report").click();
  await button(scout, "Save report").click();
  await scout.locator(".status").filter({ hasText: "1 pending" }).waitFor();
  await button(scout, "Coverage").click();
  await scout.getByText("Queued", { exact: true }).waitFor();
  await scout.context().setOffline(false);
  await scout.getByText("Reported", { exact: true }).waitFor();
  await lead.reload();
  await lead.locator(".status").filter({ hasText: "Synced" }).waitFor();
  await button(lead, "Coverage").click();
  await lead.getByText("Reported", { exact: true }).waitFor();
  console.log("Shared match assignment, offline scoring and coverage passed");
  await scout.locator(".context").click();
  await button(scout, "Sign out · scout07").click();
  await button(scout, "Sign in").waitFor();
  assert.equal(
    (await request("sync", token, { event: "2026local", rows: [] })).status,
    401,
  );
  console.log(
    "Passed lead setup, account permissions, offline reload, cross-device sync, logout and session revocation",
  );
} finally {
  server.close();
  await browser.close();
  await db.close();
}
