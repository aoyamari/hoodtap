// Renders programs in headless Chrome through the real library (harness.html on a Vite dev server
// at 127.0.0.1:5332), with the live rhythm, then visits all five phases, taps a hot zone and fails a
// step. A program "renders" when the app mounts, every phase tab opens a phase, and no render or
// page error remains once the stream has settled.
import { chromium, type Browser } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";
import type { Snapshot } from "../../src/domain/evidence";

const PORT = 5332;
const PHASES = ["scan", "outside", "inside", "drive", "deal"];

export type RenderResult = {
  ok: boolean;
  why: string[];
  errors: { code: string; message: string }[];
  pageErrors: string[];
  views: Record<string, { phase: number; steps: number; hidden: number; lamps: number; bands: number; zones: number; recallTags: number; offer: number; walk: number }>;
  toolCalls: Record<string, number>;
  zoneTapChangedList: boolean | null;
  walkTriggeredAfterFail: boolean | null;
};

export class RenderChecker {
  private server?: ViteDevServer;
  private browser?: Browser;
  async start() {
    this.server = await createServer({ configFile: new URL("../../vite.config.ts", import.meta.url).pathname, logLevel: "error", server: { host: "127.0.0.1", port: PORT, strictPort: true } });
    await this.server.listen();
    this.browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
  }
  async stop() {
    await this.browser?.close();
    await this.server?.close();
  }
  async check(program: string, snapshot: Snapshot): Promise<RenderResult> {
    const page = await this.browser!.newPage({ viewport: { width: 390, height: 844 } });
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(String(e.message).slice(0, 200)));
    // The harness must not reach the network beyond the dev server (no NHTSA, no model).
    await page.route((url) => !url.href.startsWith(`http://127.0.0.1:${PORT}/`), (r) => r.abort());
    try {
      await page.goto(`http://127.0.0.1:${PORT}/harness.html`);
      await page.waitForFunction(() => typeof window.__load === "function");
      await page.evaluate((job) => window.__load!(job), { program, snapshot });
      await page.waitForFunction(() => window.__log.some((l) => l.kind === "stream-end"), null, { timeout: 60_000 });
      await page.waitForTimeout(500);
      // A string, not a function: tsx wraps named helpers in __name(), which the page does not have.
      const snap = () => page.evaluate(`(() => {
        const q = (s) => document.querySelectorAll(s).length;
        return { phase: q('[data-testid="phase"]'), steps: q('[data-testid="step"]'), hidden: q('[data-testid="step-hidden"]'), lamps: q('[data-testid="dashlamp"]'), bands: q('[data-testid="symptomband"]'), zones: q("[data-zone]"), recallTags: q('[data-testid="recalltag"]'), offer: q('[data-testid="offermeter"]'), walk: q('[data-testid="walkaway"]') };
      })()`) as Promise<RenderResult["views"][string]>;
      const why: string[] = [];
      const app = await page.locator('[data-testid="app"]').count();
      if (app !== 1) why.push("app did not mount");
      const views: RenderResult["views"] = {};
      for (const id of PHASES) {
        const tab = page.locator(`[data-phase="${id}"]`);
        if ((await tab.count()) === 0) { why.push(`no ${id} tab`); continue; }
        await tab.first().click();
        await page.waitForTimeout(150);
        views[id] = await snap();
        if (views[id].phase !== 1) why.push(`${id} tab shows no phase`);
      }
      // scan: tap the second hot zone; the complaint list re-queries locally
      let zoneTapChangedList: boolean | null = null;
      await page.locator('[data-phase="scan"]').first().click().catch(() => {});
      const zones = page.locator("button[data-zone]");
      if ((await zones.count()) > 1) {
        const before = await page.locator('[data-testid="complaintlist"]').first().innerText().catch(() => "");
        await zones.nth(1).click();
        await page.waitForTimeout(300);
        const after = await page.locator('[data-testid="complaintlist"]').first().innerText().catch(() => "");
        zoneTapChangedList = before !== after;
      }
      // fail every high-risk step on walk-around and cabin, then look at the stamp
      let walkTriggeredAfterFail: boolean | null = null;
      let nFail = 0;
      for (const phase of ["outside", "inside"]) {
        await page.locator(`[data-phase="${phase}"]`).first().click().catch(() => {});
        await page.waitForTimeout(150);
        const fails = page.locator('.sev-high [data-v="fail"]');
        const cnt = await fails.count();
        for (let i = 0; i < cnt; i++) await fails.nth(i).click();
        nFail += cnt;
      }
      await page.locator('[data-phase="deal"]').first().click().catch(() => {});
      await page.waitForTimeout(200);
      if (nFail > 0 && (await page.locator('[data-testid="walkaway"]').count()) > 0) walkTriggeredAfterFail = (await page.locator('[data-testid="walkaway"]').first().getAttribute("data-triggered")) === "true";
      const logs = await page.evaluate(() => ({ log: window.__log, tools: window.__toolCalls }));
      const lastErr = [...logs.log].reverse().find((l) => l.kind === "onError") as { data: { errs: { code: string; message: string; severity: string }[] } } | undefined;
      const errors = (lastErr?.data.errs ?? []).filter((e) => e.severity !== "warning").map(({ code, message }) => ({ code, message }));
      if (errors.length) why.push(`${errors.length} render errors after settle`);
      if (pageErrors.length) why.push(`${pageErrors.length} page errors`);
      return { ok: why.length === 0, why, errors, pageErrors, views, toolCalls: logs.tools, zoneTapChangedList, walkTriggeredAfterFail };
    } finally {
      await page.close();
    }
  }
}
