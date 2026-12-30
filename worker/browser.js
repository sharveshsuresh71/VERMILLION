// Real browser execution (Playwright). Every request the page makes is checked against the
// browser allowlist; anything else is aborted. Screenshots are taken after every step.
import { chromium } from "playwright-core";
import { RejectedError, UnknownOutcomeError } from "./errors.js";
import { PRIVATE_HOST } from "./connectors.js";

const NAV_TIMEOUT = Number(process.env.BROWSER_TIMEOUT_MS || 15000);
const GATED_CLICKS = ["submit", "pay", "send", "delete", "confirm"];

export function checkBrowserUrl(raw, { allowedHosts, allowInsecureForTests = false }) {
  let u;
  try { u = new URL(raw); } catch { throw new RejectedError(`not a valid URL: ${raw}`); }
  const schemeOk = u.protocol === "https:" || (allowInsecureForTests && u.protocol === "http:");
  if (!schemeOk) throw new RejectedError(`browser URL must be https: ${raw}`);
  if (!allowedHosts.includes(u.hostname.toLowerCase())) throw new RejectedError(`host not allowlisted for the browser: ${u.hostname}`);
  if (!allowInsecureForTests && PRIVATE_HOST.test(u.hostname)) throw new RejectedError(`private host blocked: ${u.hostname}`);
  return u;
}

export class BrowserSession {
  constructor({ allowedHosts, allowInsecureForTests = false, executablePath = process.env.CHROME_PATH } = {}) {
    this.allowedHosts = allowedHosts.map(h => h.toLowerCase());
    this.allowInsecureForTests = allowInsecureForTests;
    this.executablePath = executablePath;
    this.browser = null;
    this.page = null;
    this.uploadPath = null;
    this.tempDirs = [];
  }

  async start() {
    this.browser = await chromium.launch({ executablePath: this.executablePath, headless: true, args: ["--no-sandbox"] });
    const context = await this.browser.newContext({
      acceptDownloads: false, serviceWorkers: "block",
      // Test-only: a local self-signed HTTPS server. Never enabled in production (see index.js guard).
      ignoreHTTPSErrors: this.allowInsecureForTests,
    });
    // Every request from the page, including redirects and subresources, must stay on the allowlist.
    await context.route("**/*", route => {
      const url = route.request().url();
      if (url.startsWith("data:") || url.startsWith("blob:")) return route.continue();
      try {
        checkBrowserUrl(url, { allowedHosts: this.allowedHosts, allowInsecureForTests: this.allowInsecureForTests });
        return route.continue();
      } catch {
        return route.abort("blockedbyclient");
      }
    });
    this.page = await context.newPage();
    this.page.setDefaultTimeout(NAV_TIMEOUT);
  }

  // After a restart the browser is fresh. Re-open the last page visited before the resume point.
  async reopenFor(steps, startIndex) {
    for (let i = startIndex - 1; i >= 0; i--) {
      if (steps[i].action === "open") {
        await this.perform(steps[i], undefined, async () => {});
        return;
      }
    }
  }

  async locate(selector) {
    const loc = this.page.locator(selector).first();
    try {
      await loc.waitFor({ state: "visible", timeout: NAV_TIMEOUT });
    } catch {
      throw new RejectedError(`element not found: ${selector}`);
    }
    return loc;
  }

  // Returns { status: "verified", detail }. Throws RejectedError (nothing applied) or UnknownOutcomeError.
  async perform(step, value, onScreenshot) {
    let detail;
    switch (step.action) {
      case "open": {
        const u = checkBrowserUrl(step.target, { allowedHosts: this.allowedHosts, allowInsecureForTests: this.allowInsecureForTests });
        try {
          await this.page.goto(u.href, { waitUntil: "domcontentloaded" });
        } catch (e) {
          throw new RejectedError(`could not open ${u.hostname}: ${e.message.split("\n")[0]}`);
        }
        detail = `opened ${u.hostname}`;
        break;
      }
      case "fill": {
        const loc = await this.locate(step.target);
        await loc.fill(value ?? "");
        detail = `filled ${step.target}`;
        break;
      }
      case "select": {
        const loc = await this.locate(step.target);
        await loc.selectOption(String(value ?? ""));
        detail = `selected on ${step.target}`;
        break;
      }
      case "expect": {
        const loc = await this.locate(step.target);
        const text = (await loc.textContent()) ?? "";
        if (!text.includes(String(value ?? ""))) throw new RejectedError(`expected "${value}" in ${step.target}`);
        detail = `verified text in ${step.target}`;
        break;
      }
      case "upload": {
        // The value is a file id. The worker has already written the bytes to a local path (filePath).
        const loc = await this.locate(step.target);
        if (!this.uploadPath) throw new RejectedError("no file was prepared for this upload");
        try {
          await loc.setInputFiles(this.uploadPath);
        } catch (e) {
          throw new RejectedError(`could not attach file to ${step.target}: ${e.message.split("\n")[0]}`);
        }
        detail = `attached file to ${step.target}`;
        this.uploadPath = null;
        break;
      }
      case "click":
      case "submit":
      case "pay":
      case "send":
      case "delete":
      case "confirm": {
        const loc = await this.locate(step.target);       // element missing: nothing was clicked
        try {
          await loc.click();
          // A submit navigates. Let the navigation and its request finish before this step counts as done;
          // closing the browser earlier cancels the request, and the server never receives it.
          await this.page.waitForTimeout(500);
          await this.page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
        } catch (e) {
          // The click may have gone through even though we did not see it finish.
          throw new UnknownOutcomeError(`click on ${step.target} did not confirm: ${e.message.split("\n")[0]}`);
        }
        detail = `clicked ${step.target}`;
        break;
      }
      default:
        throw new RejectedError(`unsupported browser action: ${step.action}`);
    }
    if (onScreenshot) await onScreenshot(await this.page.screenshot({ type: "png" }));
    return { status: "verified", detail };
  }

  async close() {
    await this.browser?.close().catch(() => {});
    const { rm } = await import("node:fs/promises");
    for (const dir of this.tempDirs) await rm(dir, { recursive: true, force: true }).catch(() => {});
    this.tempDirs = [];
    this.browser = null;
    this.page = null;
  }
}
