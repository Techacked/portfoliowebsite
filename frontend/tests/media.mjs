import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage({ baseURL: "http://localhost:5173" });
  p.setDefaultTimeout(20000);
  let site = null;
  await p.route("**/api/**", (route) =>
    route.fulfill({
      json: route.request().url().endsWith("/site") ? site : {},
    }),
  );
  await p.goto("/");
  await p.waitForSelector("h1");
  const { execFileSync } = await import("node:child_process");
  const python =
    process.platform === "win32"
      ? "../backend/.venv/Scripts/python.exe"
      : "../backend/.venv/bin/python";
  const raw = execFileSync(
    python,
    [
      "-c",
      "from test_audit import video;import sys;sys.stdout.buffer.write(video('webm',96))",
    ],
    { cwd: "../backend" },
  );
  const url = "data:video/webm;base64," + raw.toString("base64");
  site = await p.evaluate(async (url) => {
    const { profile } = await import("/src/data.ts");
    return {
      profile,
      hidden: [],
      media: [],
      entries: [
        {
          id: "demo",
          kind: "Projects",
          published: true,
          fields: { title: "Test", video: url },
        },
      ],
    };
  }, url);
  await p.reload();
  await p.locator("#Projects").scrollIntoViewIfNeeded();
  const v = p.locator("video");
  await v.focus();
  await p.waitForTimeout(700);
  p.on("pageerror", console.log);
  await v.press("Space");
  console.log(
    await v.evaluate((el) => [
      el.paused,
      el.currentTime,
      el.readyState,
      document.activeElement.tagName,
      !!document.fullscreenElement,
    ]),
  );
  await p.waitForFunction(
    () => document.querySelector("video").currentTime > 0.2,
  );
  assert(await v.evaluate((el) => !el.paused));
  await v.press("m");
  assert(await v.evaluate((el) => el.muted));
  await v.press("f");
  console.log(
    await v.evaluate((el) => [
      el.paused,
      el.currentTime,
      el.readyState,
      document.activeElement.tagName,
      !!document.fullscreenElement,
    ]),
  );
  await p.waitForFunction(() => !!document.fullscreenElement);
  await p.evaluate(() => document.exitFullscreen());
  await v.press("Space");
  assert(await v.evaluate((el) => el.paused));
  console.log("Playback, mute, fullscreen and pause passed");
} finally {
  await browser.close();
}
