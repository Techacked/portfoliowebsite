import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage({
    baseURL: "http://localhost:5173",
    deviceScaleFactor: 0.65,
  });
  p.setDefaultTimeout(30000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 150));
  });
  p.on("pageerror", console.error);
  p.on("console", (m) => console.log(m.text().slice(0, 160)));
  await p.route("**/api/**", (route) =>
    route.fulfill({
      json: route.request().url().endsWith("/site") ? null : { saved: true },
    }),
  );
  await p.goto("/");
  await p.waitForSelector("h1");
  for (const width of [1440, 1024, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 900 });
    await p.waitForTimeout(600);
    console.log(
      width,
      await p.evaluate(() => document.documentElement.scrollWidth),
    );
    await p.screenshot({ path: width + ".png" });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await p.getByLabel("Menu", { exact: true }).click();
  await p.locator('nav a[href="#Projects"]').click();
  await p.waitForTimeout(900);
  await p.keyboard.press("Control+k");
  await p.locator("dialog input").fill("theme");
  await p.keyboard.press("Enter");
  assert(await p.locator("html.dark").count());
  await p.locator("#Contact").scrollIntoViewIfNeeded();
  await p.getByText("Send Message").click();
  await p.getByText("Required", { exact: false }).first().waitFor();
  await p.setViewportSize({ width: 1200, height: 860 });
  for (const id of [
    "Home",
    "About",
    "Education",
    "Projects",
    "Skills",
    "Contact",
  ]) {
    await p.locator('nav a[href="#' + id + '"]').click();
    await p.waitForTimeout(1100);
    assert.equal(new URL(p.url()).hash, "#" + id);
    await p.screenshot({ path: id + ".png" });
  }
  for (const [field, value] of Object.entries({
    Name: "Test",
    Email: "example@example.com",
    Subject: "Test",
    Message: "Test",
  }))
    await p.locator('[name="' + field + '"]').fill(value);
  await p.getByText("Send Message").click();
  await p.getByText(/Message sent/).waitFor();
  console.log(errors);
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}
