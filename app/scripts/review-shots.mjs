// 1440×900 viewport screenshots of every screen on the original and 2026 datasets, for the clutter-budget review.
// Usage: node scripts/review-shots.mjs <outDir> [screens comma-separated] [baseUrl]
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? path.join(here, '../../docs/screenshots/review');
const SCREENS = (process.argv[3] ?? 'overview,channels,diagnose,manage,settings').split(',');
const BASE = process.argv[4] ?? 'http://localhost:4173';
const XLSX = path.join(here, '../src/engine/__tests__/fixtures/generated-2026.xlsx');
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const shoot = async label => {
  for (const s of SCREENS) {
    await page.goto(`${BASE}/#/${s}`); await page.waitForSelector('main'); await page.mouse.move(0, 0); await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, `${s.replace(/\//g, "-")}-${label}.png`) });
    // <main> scrolls inside the window: grow the viewport to its full height for the whole-page shot
    const h = await page.evaluate(() => { const m = document.querySelector('main'); return m ? m.scrollHeight + m.getBoundingClientRect().top + 16 : 900; });
    await page.setViewportSize({ width: 1440, height: Math.max(900, Math.ceil(h)) }); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${s.replace(/\//g, "-")}-${label}-full.png`) });
    await page.setViewportSize({ width: 1440, height: 900 });
  }
};
await page.goto(BASE); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector('main');
await shoot('2025');
await page.setInputFiles('[data-testid="upload-input"]', XLSX);
await page.waitForSelector('[data-testid="upload-dialog"]', { timeout: 30000 });
await page.click('[data-testid="upload-accept"]');
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Uploaded'));
await shoot('2026');
await browser.close();
console.log('shots in', OUT);
