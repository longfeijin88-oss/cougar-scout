import { makeApp } from "../server.js";
import { once } from "node:events";
const server = makeApp(null).listen(0, "127.0.0.1");
await once(server, "listening");
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
});
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e);
    console.error(e);
  });
  const dialogs = [];
  p.on("dialog", (d) => {
    dialogs.push(d.message());
    d.accept();
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const fit = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await p.goto("http://127.0.0.1:" + server.address().port);
  await p.getByLabel("Team number").fill("623");
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.keyboard.press("Tab");
  await fit();
  await click("Auto points +10");
  await click("Teleop points +10");
  await click("Undo Auto points");
  assert.equal(
    await p.getByLabel("Teleop points", { exact: true }).inputValue(),
    "10",
  );
  await click("Auto points +10");
  await p.getByLabel("Teleop points", { exact: true }).fill("30");
  await ctx.setOffline(true);
  await p.reload();
  await click("Review report");
  await click("Save report");
  await click("Next match");
  await p.getByLabel("Team number").fill("623");
  await p.getByLabel("Auto points", { exact: true }).fill("20");
  await p.getByLabel("Teleop points", { exact: true }).fill("50");
  await p
    .getByRole("group", { name: "Defense" })
    .getByText("8", { exact: true })
    .click();
  await click("Review report");
  await click("Save report");
  await p.getByText("Saved on this device", { exact: true }).waitFor();
  await p.reload();
  await click("Team Averages");
  await fit();
  const t = await p.locator("main").innerText();
  for (const v of ["15.0", "40.0", "55.0", "8.0"]) assert(t.includes(v), t);
  console.log("Offline, counters, defense and averages passed");
  await p.getByRole("button", { name: /Records/ }).click();
  await button("QR").first().click();
  const src = await p.getByAltText("Report QR").getAttribute("src");
  await p.locator("input[type=file]").setInputFiles({
    name: "qr.png",
    mimeType: "image/png",
    buffer: Buffer.from(src.split(",")[1], "base64"),
  });
  await p.waitForTimeout(500);
  assert(
    dialogs.some((s) => s.startsWith("Import ")),
    dialogs.join(" / "),
  );
  assert.equal(await p.locator(".record").count(), 2);
  await click("Close");
  await p.getByRole("button", { name: /Records/ }).click();
  const dialogCount = dialogs.length;
  await button("Delete").first().click();
  await button("Trash (1)").waitFor();
  await p.reload();
  await p.getByRole("button", { name: /Records/ }).click();
  await click("Trash (1)");
  await click("Restore");
  await button("Active (2)").waitFor();
  await click("Close");
  await click("Team Averages");
  assert((await p.locator("main").innerText()).includes("55.0"));
  await ctx.setOffline(false);
  await click("Matches");
  await fit();
  await click("+ Manual match");
  await p.locator("[name=key]").fill("qm3");
  const seats = ["R1", "R2", "R3", "B1", "B2", "B3"];
  for (const [i, s] of seats.entries())
    await p.locator("[name=" + s + "]").fill(i === 4 ? "623" : String(i + 100));
  await click("Add match");
  await button("Compare all six").waitFor();
  assert.equal(await p.locator(".match-team a").count(), 6);
  await fit();
  await click("Compare all six");
  assert.equal(await p.locator(".aPlot").count(), 7);
  for (const view of [
    "Trends",
    "Distribution",
    "Mean uncertainty",
    "Averages",
  ]) {
    await click(view);
    if (view === "Mean uncertainty") {
      assert.equal(await p.locator(".aPlot .box-mark").count(), 3);
      assert.equal(await p.locator(".aPlot .mean-interval").count(), 3);
    }
    assert(
      await p
        .locator(".number-axis span")
        .evaluateAll((ticks) => ticks.every((t) => t.clientHeight < 30)),
    );
    await fit();
  }
  await fit();
  await p.setViewportSize({ width: 1366, height: 900 });
  await fit();
  await click("Scout");
  await fit();
  await p.getByRole("button", { name: /Records/ }).click();
  await button("Delete").first().click();
  await click("Trash (1)");
  await click("Permanently delete");
  await click("Cancel");
  await click("Permanently delete");
  await click("Delete forever");
  await button("Trash (0)").waitFor();
  assert.equal(dialogs.length, dialogCount);
  assert.equal(errors.length, 0);
  console.log("QR import, manual match, compare, phone and desktop passed");
} finally {
  server.close();
  await browser.close();
}
