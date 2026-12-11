// Drives headless Chrome through every generated program: stream, settle, visit all five phases,
// tap a hot zone, fail a step. Records onError calls, page errors and what rendered.
import { chromium } from "playwright-core";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { complaintFamilies } from "./families.mjs";
import { regexSpeeds } from "./speed-regex.mjs";
const dir = process.argv[2] || "gen", URL = "http://127.0.0.1:5327/" + (process.env.HOODTAP_LIB === "v2" ? "?lib=v2" : "");
const only = process.argv[3];
const slugs = readdirSync(dir).filter((f) => f.endsWith(".oui")).map((f) => f.replace(".oui", "")).sort().filter((s) => !only || s.startsWith(only));
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
const results = {};
for (const slug of slugs) {
  const d = JSON.parse(readFileSync(`data/${slug}.json`));
  const rows = d.complaints.map((c) => ({ odi: String(c.odiNumber), date: c.dateOfIncident, summary: String(c.summary ?? "").slice(0, 300), mph: regexSpeeds(c.summary)[0] ?? null, crash: !!c.crash, fire: !!c.fire, comps: String(c.components ?? ""), fams: [...complaintFamilies(c.components)] }));
  const recalls = d.recalls.map((r) => ({ campaign: r.NHTSACampaignNumber, component: r.Component, summary: String(r.Summary ?? "").slice(0, 300), remedy: String(r.Remedy ?? "").slice(0, 200) }));
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [], consoleErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e.message).slice(0, 200)));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200)); });
  await page.goto(URL);
  await page.waitForFunction(() => typeof window.__load === "function");
  const program = readFileSync(`${dir}/${slug}.oui`, "utf8");
  await page.evaluate((job) => window.__load(job), { program, rows, recalls });
  await page.waitForFunction(() => window.__log.some((l) => l.kind === "stream-end"), null, { timeout: 60000 });
  await page.waitForTimeout(600);
  const snap = async (label) => page.evaluate((label) => {
    const q = (s) => document.querySelectorAll(s).length;
    return { label, app: q('[data-testid="app"]'), phase: q('[data-testid="phase"]'), steps: q('[data-testid="step"]'), lamps: q('[data-testid="dashlamp"]'), bands: q('[data-testid="symptomband"]'), zones: q("[data-zone]"), recallTags: q('[data-testid="recalltag"]'), offer: q('[data-testid="offermeter"]'), walk: q('[data-testid="walkaway"]'), complaints: document.querySelector('[data-testid="complaintlist"]')?.children.length ?? 0, title: document.querySelector('[data-testid="phase"] h2')?.textContent ?? null };
  }, label);
  const views = [await snap("scan")];
  for (const id of ["outside", "inside", "drive", "deal", "scan"]) {
    const b = await page.$(`[data-phase="${id}"]`);
    if (!b) { views.push({ label: id, missingTab: true }); continue; }
    await b.click(); await page.waitForTimeout(250); views.push(await snap(id));
  }
  // Tap the second hot zone (re-queries complaints with no model call), then fail the first step.
  const zones = await page.$$("[data-zone]");
  if (zones[1]) { await zones[1].click(); await page.waitForTimeout(300); }
  const afterZone = await snap("after-zone");
  await (await page.$('[data-phase="outside"]'))?.click(); await page.waitForTimeout(200);
  const failBtn = await page.$('[data-v="fail"]');
  if (failBtn) { await failBtn.click(); await page.waitForTimeout(200); }
  await (await page.$('[data-phase="deal"]'))?.click(); await page.waitForTimeout(200);
  const walkText = await page.evaluate(() => document.querySelector('[data-testid="walkaway"]')?.textContent?.slice(0, 40) ?? null);
  const logs = await page.evaluate(() => ({ log: window.__log, tools: window.__toolCalls }));
  const onErr = logs.log.filter((l) => l.kind === "onError");
  const errs = onErr.flatMap((l) => l.data.errs.map((e) => ({ ...e, streaming: l.data.streaming })));
  results[slug] = { onErrorCalls: onErr.length, errors: errs.filter((e) => e.severity !== "warning"), warnings: errs.filter((e) => e.severity === "warning"),
    pageErrors, consoleErrors: consoleErrors.slice(0, 5), views, afterZone, walkText, toolCalls: logs.tools, actions: logs.log.filter((l) => l.kind === "action").length };
  const v = results[slug];
  console.log(slug, "onError", v.onErrorCalls, "errors", v.errors.length, "warn", v.warnings.length, "pageErr", pageErrors.length, "app", views[0].app, "steps(out/in)", views[1]?.steps, views[2]?.steps, "tools", JSON.stringify(v.toolCalls), "walk", JSON.stringify(walkText));
  await page.close();
}
await browser.close();
writeFileSync(`${dir}/_render${only ? "-" + only : ""}.json`, JSON.stringify(results, null, 1));
