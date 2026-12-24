import assert from "node:assert/strict";
import { preview } from "vite";
import { chromium } from "playwright";
const server = await preview({
  preview: { host: "127.0.0.1", port: 5196, strictPort: true },
});
const browser = await chromium.launch({ channel: "msedge" });
try {
  for (const mobile of [false, true])
    for (const delay of [150, 4000]) {
      const page = await browser.newPage({
        viewport: mobile
          ? { width: 390, height: 844 }
          : { width: 1440, height: 900 },
        isMobile: mobile,
        deviceScaleFactor: mobile ? 2 : 1,
      });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", {
        rate: mobile ? 4 : 1,
      });
      await page.addInitScript(() =>
        new PerformanceObserver((l) => {
          for (const e of l.getEntries())
            window.lcp = [e.startTime, e.element?.tagName];
        }).observe({ type: "largest-contentful-paint", buffered: true }),
      );
      const requests = [];
      await page.route("**/api/**", async (r) => {
        requests.push([r.request().url().split("/").pop(), Date.now() - start]);
        await new Promise((done) => setTimeout(done, delay));
        await r.fulfill({ json: null });
      });
      page.on("pageerror", (e) => console.log(e.message));
      const start = Date.now();
      await page.goto("http://127.0.0.1:5196/");
      await page.waitForSelector("#Home h1", { timeout: 12000 });
      const hero = Date.now() - start;
      await page.waitForTimeout(Math.max(1400, delay + 1600 - hero));
      console.log({
        mobile,
        delay,
        hero,
        requests,
        ...(await page.evaluate(() => ({
          lcp: window.lcp,
          fcp: performance.getEntriesByName("first-contentful-paint")[0]
            ?.startTime,
          js: performance
            .getEntriesByType("resource")
            .filter((e) => e.name.endsWith(".js"))
            .reduce((n, e) => n + e.decodedBodySize, 0),
        }))),
      });
      await page.context().close();
    }
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  let mode = "hang";
  const site = {
    profile: {
      name: "Live profile",
      role: "Developer",
      photo: "/kasif-profile.jpeg",
    },
    hidden: ["Skills"],
    media: [],
    entries: [
      {
        id: "a",
        published: true,
        kind: "Projects",
        fields: {
          title: "Live project",
          image: "/projects/talk-with-friend.jpg",
          video: "/projects/talk-with-friend.mp4",
          tags: "React",
        },
      },
    ],
  };
  await page.route("**/api/**", async (route) => {
    if (route.request().url().endsWith("/resume"))
      return route.fulfill({ json: { download: "/resume/download" } });
    if (mode === "hang") return;
    if (mode === "fail") return route.fulfill({ status: 503 });
    return route.fulfill({ json: site });
  });
  await page.goto("http://127.0.0.1:5196/");
  await page.locator("#Projects [role=status]").waitFor();
  await page.locator("#Home a[download]").waitFor();
  await page.getByText("Talk With Friend", { exact: true }).first().waitFor();
  mode = "live";
  await page.reload();
  await page.getByText("Live project", { exact: true }).first().waitFor();
  assert.equal(await page.locator("#Skills").count(), 0);
  assert.equal(await page.locator("video").count(), 0);
  mode = "fail";
  await page.reload();
  await page.getByText("Live project", { exact: true }).first().waitFor();
  await page.locator("#Projects").scrollIntoViewIfNeeded();
  await page.locator("video").waitFor();
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.getByText("Talk With Friend", { exact: true }).first().waitFor();
  console.log(
    "Timeout, independent resume, live content, cache, lazy video and 503 fallback passed",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
