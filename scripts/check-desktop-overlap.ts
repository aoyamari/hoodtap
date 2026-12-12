// Quick check: scan phase layout at desktop — no overlap between .ht-thermal and other cards.
import { chromium } from "@playwright/test";

const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 1024, height: 768 }];

async function main() {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({ viewport: vp });
    page.on("pageerror", (e) => console.error(`PAGE ERROR [${vp.width}x${vp.height}]:`, e.message.slice(0, 200)));
    await page.goto("http://127.0.0.1:5331/");
    await page.click('[data-preset="2015-honda-cr-v"]');
    await page.waitForSelector('[data-testid="carthermal"]', { timeout: 40_000 });
    await page.waitForTimeout(3000); // let 3D init

    // Navigate to scan phase
    await page.click('[data-phase="scan"]');
    await page.waitForTimeout(500);

    const overlap = await page.evaluate(() => {
      const thermal = document.querySelector(".ht-thermal");
      const ct = document.querySelector('[data-testid="carthermal"]');
      if (!thermal || !ct) return "missing .ht-thermal or data-testid";

      const tRect = thermal.getBoundingClientRect();

      // Find all sibling cards: RecallTag, ComplaintList, Note, ScanSummary
      const cards = [...document.querySelectorAll(".ht-phase > .ht-recall, .ht-phase > .ht-complaints, .ht-phase > .ht-note, .ht-phase > .ht-summary")];
      
      const overlaps: string[] = [];
      for (const card of cards) {
        const cRect = card.getBoundingClientRect();
        // Check overlap: not (tRect.right <= cRect.left || cRect.right <= tRect.left || ...)
        const hOverlap = tRect.left < cRect.right && cRect.left < tRect.right;
        const vOverlap = tRect.top < cRect.bottom && cRect.top < tRect.bottom;
        if (hOverlap && vOverlap) {
          const cls = card.className.split(" ")[0];
          overlaps.push(`${cls}: thermal(${tRect.left.toFixed(0)},${tRect.right.toFixed(0)}) vs card(${cRect.left.toFixed(0)},${cRect.right.toFixed(0)}) x=${Math.max(0, Math.min(tRect.right, cRect.right) - Math.max(tRect.left, cRect.left)).toFixed(0)}px y=${Math.max(0, Math.min(tRect.bottom, cRect.bottom) - Math.max(tRect.top, cRect.top)).toFixed(0)}px`);
        }
      }
      
      // Also check horizontal overflow
      const body = document.body;
      const overflowX = body.scrollWidth - body.clientWidth;

      return { overlaps, overflowX, thermalRight: tRect.right, cardsRight: Math.max(...cards.map(c => c.getBoundingClientRect().right)) };
    });

    console.log(`\n=== ${vp.width}x${vp.height} ===`);
    console.log(`overlap:`, overlap);

    if (typeof overlap === "object" && Array.isArray(overlap.overlaps) && overlap.overlaps.length === 0) {
      console.log("✓ 0 overlap — clean");
    } else {
      console.log("✗ OVERLAP DETECTED");
      process.exitCode = 1;
    }

    if (typeof overlap === "object" && overlap.overflowX > 0) {
      console.log(`✗ horizontal overflow: ${overlap.overflowX}px`);
      process.exitCode = 1;
    } else {
      console.log("✓ no horizontal overflow");
    }

    await page.close();
  }
  await browser.close();
}

main().catch((e) => { console.error(e.message); process.exit(2); });