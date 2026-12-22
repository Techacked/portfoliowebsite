import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const server = await preview({
  preview: {
    port: 5184,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:8000" },
  },
});
const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage({
    baseURL: "http://localhost:5184",
    deviceScaleFactor: 0.65,
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 90));
  });
  p.on("response", (r) => {
    if (r.status() >= 400) console.log(new URL(r.url()).host, r.status());
  });
  p.setDefaultTimeout(10000);
  await p.goto("/");
  await p.waitForSelector("h1");
  assert(
    !/[\u00c2\u00c3\u00e2\ufffd]/u.test(await p.locator("body").innerText()),
  );
  const widths = [320, 375, 768, 1024, 1101, 1280, 1440, 1920];
  for (const width of widths) {
    await p.setViewportSize({ width, height: 900 });
    await p.waitForTimeout(300);
    await p.locator(".portrait").evaluate((i) => i.decode());
    const stats = await p.evaluate(() => [
      document.documentElement.scrollWidth,
      document.querySelector("header .wrap").scrollWidth -
        document.querySelector("header .wrap").clientWidth,
    ]);
    console.log(width, stats);
    if (width === 1440 || width === 375)
      await p.screenshot({ path: "audit" + width + ".png" });
    assert.equal(stats[0], width);
  }
  await p.getByRole("button", { name: "Toggle theme" }).click();
  assert(await p.locator("html.dark").count());
  await p.getByRole("button", { name: "Toggle theme" }).click();
  await p.locator(".floatingResume").hover();
  await p.waitForTimeout(350);
  assert((await p.locator(".floatingResume").boundingBox()).width > 100);
  for (const id of await p
    .locator("nav a")
    .evaluateAll((list) => list.map((a) => a.hash.slice(1)))) {
    await p.locator('nav a[href="#' + id + '"]').click();
    await p.waitForTimeout(900);
    assert.equal(new URL(p.url()).hash, "#" + id);
  }
  console.log(
    "unloaded images",
    await p
      .locator("img")
      .evaluateAll((images) =>
        images.filter((i) => !i.naturalWidth).map((i) => i.alt),
      ),
  );
  await p.locator('[aria-label="Back to top"]').click();
  await p.waitForTimeout(900);
  await p.keyboard.press("Control+k");
  await p.locator("dialog input").fill("Education");
  await p.keyboard.press("Enter");
  await p.waitForTimeout(900);
  assert.equal(new URL(p.url()).hash, "#Education");
  await p.goto("/#Skills");
  await p.waitForTimeout(1400);
  console.log(
    "skills position",
    await p.locator("#Skills").evaluate((e) => e.getBoundingClientRect().top),
  );
  await p.goto("/not-found");
  await p.getByText("Return home").click();
  await p.waitForSelector("h1");
  await p.goto("/admin");
  await p.getByText("Sign in").waitFor();
  console.log("errors", errors);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
