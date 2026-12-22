import { chromium } from "playwright";
import { preview } from "vite";
const vite = await preview({
  preview: {
    port: 5181,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:58008" },
  },
});

const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage({ baseURL: "http://localhost:5181" });
  p.setDefaultTimeout(18000);
  await p.goto("/");
  for (const [key, value] of Object.entries({
    Name: "Visitor",
    Email: "visitor@example.com",
    Company: "Studio",
    Subject: "Local SMTP workflow",
    Message: "Checking the portfolio inbox.",
  }))
    await p.locator('[name="' + key + '"]').fill(value);
  await p.getByText("Send Message").click();
  await p.getByText(/Message sent/).waitFor();
  await p.goto("/admin");
  await p.locator("[name=email]").fill("local@example.org");
  await p.locator("[name=password]").fill("preview");
  await p.getByText("Sign in").click();
  await p.getByRole("button", { name: "Inbox", exact: true }).click();
  await p.getByText("Local SMTP workflow").waitFor();
  await p.getByText("Retry notification").click();
  await p.getByText(/Notification .*accepted/).waitFor();
  await p.getByText("Mark read").click();
  await p.getByText("Mark unread").click();
  await p.getByRole("button", { name: "Archive", exact: true }).click();
  await p.getByLabel("Message filter").selectOption("Archived");
  await p.getByText("Restore").click();
  await p.getByLabel("Message filter").selectOption("Inbox");
  p.once("dialog", (dialog) => dialog.accept());
  await p.getByRole("button", { name: "Delete", exact: true }).click();
  await p.getByLabel("Message filter").selectOption("Deleted");
  await p.getByText("Local SMTP workflow").waitFor();
} finally {
  await browser.close();
  await vite.close();
}
