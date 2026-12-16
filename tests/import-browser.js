import { makeApp } from "../server.js";
import { once } from "node:events";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const server = makeApp(null).listen(0, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
});
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => console.log(e));
  p.on("dialog", (d) => d.accept());
  const button = (name) => p.getByRole("button", { name, exact: true });
  await p.goto("http://127.0.0.1:" + server.address().port);
  await p.getByRole("button", { name: /Records/ }).click();
  await button("Import data").click();
  const input = p.getByLabel("Choose data file");
  if (process.env.SAMPLE_EMAIL) {
    await input.setInputFiles(process.env.SAMPLE_EMAIL);
    await button("Save 62 ready reports").waitFor();
    await p.getByLabel(/Keep estimates/).check();
    await button("Save 70 ready reports").waitFor();
    await p.getByLabel("Search all columns").fill("623");
    await p.getByRole("button", { name: /D · Team Number/ }).click();
    assert(
      await p.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth),
    );
    console.log(
      "Email preview, estimated scores, search, sorting and mobile layout passed",
    );
  }
  if (process.env.SAMPLE_XLSX) {
    await input.setInputFiles(process.env.SAMPLE_XLSX);
    await button("Save 2 ready reports").waitFor();
    console.log("XLSX preview passed");
  }
  await input.setInputFiles({
    name: "test.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Team,Match,Auto,Teleop,Defense\n623,1,10,30,\n623,2,20,50,8",
    ),
  });
  await button("Save 2 ready reports").click();
  await button("Active (2)").waitFor();
  await button("Close").click();
  await button("Team Averages").click();
  assert((await p.locator("main").innerText()).includes("55.0"));
  console.log("CSV import and team averages passed");
} finally {
  await browser.close();
  server.close();
}
