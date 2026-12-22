import { chromium } from "playwright";
import { preview } from "vite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const vite = await preview({
  preview: {
    port: 5181,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:58009" },
  },
});

const browser = await chromium.launch({ channel: "msedge" });
try {
  const context = await browser.newContext({
    baseURL: "http://localhost:5181",
  });
  const a = await context.newPage();
  a.setDefaultTimeout(15000);
  await a.goto("/admin");
  await a.locator("[name=email]").fill("local@example.org");
  await a.locator("[name=password]").fill("preview");
  await a.getByText("Sign in").click();
  await a.getByRole("button", { name: "Resume", exact: true }).click();
  const p = await context.newPage();
  p.setDefaultTimeout(16000);
  await p.goto("/");
  await p.waitForSelector("h1");
  const button = p.locator(".floatingResume");
  assert.equal(await button.count(), 0);
  await a.locator("input[type=file]").setInputFiles(process.argv[2]);
  await a.getByText("Unpublish").waitFor();
  const preview = await a.getByText("Preview PDF").getAttribute("href");
  const response = await context.request.get(preview);
  assert.match(response.headers()["content-disposition"], /inline/);
  assert.deepEqual(await response.body(), readFileSync(process.argv[2]));
  await p.bringToFront();
  await button.waitFor();
  await button.hover();
  await p.waitForTimeout(400);
  assert((await button.boundingBox()).width > 100);
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    button.click(),
  ]);
  assert.deepEqual(
    readFileSync(await download.path()),
    readFileSync(process.argv[2]),
  );
  await a.bringToFront();
  await a.locator("[name=label]").fill("Download CV");
  await a.locator("[name=position]").selectOption("middle-left");
  await a.getByText("Save settings").click();
  await a.getByText(/1 total downloads/).waitFor();
  await p.bringToFront();
  await p.locator('.middle-left[aria-label="Download CV"]').waitFor();
  await p.setViewportSize({ width: 320, height: 640 });
  await p.mouse.move(300, 10);
  await p.waitForTimeout(450);
  assert((await button.boundingBox()).width <= 50);
  await p.screenshot({ path: "resume-mobile.png" });
  await a.getByText("Unpublish").click();
  await button.waitFor({ state: "hidden" });
  assert.equal(await p.locator("a[download]").count(), 0);
} finally {
  await browser.close();
  await vite.close();
}
