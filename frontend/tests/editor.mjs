import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const vite = await preview({
  preview: {
    port: 5181,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:58010" },
  },
});
const browser = await chromium.launch({ channel: "msedge" });
try {
  const ctx = await browser.newContext({
    baseURL: "http://localhost:5181",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const a = await ctx.newPage();
  const errors = [];
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
  a.on("pageerror", (e) => errors.push(e.message));
  a.setDefaultTimeout(6500);
  await a.goto("/admin");
  await a.locator("[name=email]").fill("local@example.org");
  await a.locator("[name=password]").fill("preview");
  await a.getByText("Sign in").click();
  const button = (name) => a.getByRole("button", { name, exact: true });
  const tab = async (n) =>
    a.locator("aside").getByText(n, { exact: true }).click();
  const fill = async (k, v) => a.getByLabel(k, { exact: true }).fill(v);
  async function commit(name = "Save") {
    const [response] = await Promise.all([
      a.waitForResponse(
        (r) =>
          r.request().method() === "PUT" && r.url().endsWith("/admin/site"),
      ),
      button(name).first().click(),
    ]);
    assert.equal(response.status(), 200);
    await a.getByText("Saved", { exact: true }).waitFor();
  }
  await tab("Profile");
  await fill("name", "Editor QA");
  await a.getByLabel("Upload photo").setInputFiles("public/kasif-profile.jpeg");
  await a.getByLabel("Zoom").waitFor();
  await a.waitForTimeout(450);
  await button("Use portrait").click();
  await a.getByText(/Upload complete/).waitFor();
  await commit();
  await ctx.route("https://example.org/clip.webm", (route) =>
    route.fulfill({ path: process.argv[2], contentType: "video/webm" }),
  );
  const p = await ctx.newPage();
  p.setDefaultTimeout(16000);
  await p.goto("/");
  await p
    .getByText(/Editor QA/)
    .first()
    .waitFor();
  await p.locator(".portrait").evaluate((i) => i.decode());
  for (const [kind, title] of [
    ["Experience", "Example Role"],
    ["Certifications", "Certificate"],
    ["Blog", "Article"],
    ["Projects", "Demo"],
    ["Education", "School"],
    ["Skills", "Tools"],
  ]) {
    await tab(kind);
    await button("Add entry").click();
    await fill("title", title);
    if (kind === "Experience" || kind === "Education") {
      await fill("organization", "Example");
      await a
        .getByLabel("Upload logo")
        .setInputFiles("public/institutions/dtu.png");
      await a.getByText(/Logo ready|Upload complete/).waitFor();
    }
    if (kind === "Blog")
      await fill("markdown", "## Demo\n\n~~~js\nconst x=1\n~~~");
    if (kind === "Projects") {
      await fill("repository", "https://github.com/example/repo");
      await fill("demo", "https://example.org/");
      await a.getByLabel("Upload video").setInputFiles(process.argv[2]);
      await a.getByText(/Upload complete/).waitFor();
    }
    if (kind === "Certifications") {
      await a
        .getByLabel("Upload image")
        .setInputFiles("public/institutions/dtu.png");
      await a.getByText(/Upload complete/).waitFor();
      await fill("verification", "https://example.org/certificate");
    }
    await a.locator("form input[type=checkbox]").check();
    await commit();
    console.log(kind, "saved");
  }
  await tab("Skills");
  await commit("Move down");
  await button("Edit").first().click();
  await fill("title", "Updated tools");
  await commit();
  a.once("dialog", (d) => d.accept());
  await commit("Delete");
  await tab("Media");
  await a.getByText("Download file 1").waitFor();
  await tab("Analytics");
  await a.getByText("Resume downloads").waitFor();
  await tab("Settings");
  await a.getByLabel("Skills", { exact: true }).uncheck();
  await commit();
  await p.bringToFront();
  await p.locator("#Blog").waitFor();
  await p.locator("#Skills").waitFor({ state: "detached" });
  await p.locator("#Projects").scrollIntoViewIfNeeded();
  assert.equal(
    await p.getByText("GitHub Source Code").getAttribute("href"),
    "https://github.com/example/repo",
  );
  assert.equal(
    await p.getByText("Live Demo").getAttribute("href"),
    "https://example.org/",
  );
  await p.getByText("Preview certificate").click();
  await p.locator("dialog img").evaluate((i) => i.decode());
  await p.keyboard.press("Escape");
  await p.locator("dialog").waitFor({ state: "detached" });
  for (const width of [320, 768, 1101, 1250, 1440]) {
    for (const page of [p, a]) {
      await page.setViewportSize({ width, height: 850 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      assert.equal(overflow, 0, page.url() + " @ " + width);
    }
  }
  await p.getByText("Read article", { exact: false }).click();
  await p.getByText("Copy code").click();
  await p.getByText("Copied").waitFor();
  await a.bringToFront();
  await button("Log out").click();
  await button("Sign in").waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await vite.close();
}
