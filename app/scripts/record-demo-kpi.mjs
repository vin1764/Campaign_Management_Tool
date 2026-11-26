// Segment B of the demo video, recorded WITHOUT any model call (every /api/chat POST is refused here): turn the top
// problem into a task, see its KPI baseline, make a data edit, see "now" move. Spliced between the live-copilot parts.
// Usage: node scripts/record-demo-kpi.mjs <outDir> [baseUrl]
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2]; const BASE = process.argv[3] ?? 'https://campaignmanagementtool.vercel.app';
mkdirSync(path.join(OUT, 'frames'), { recursive: true });
const src = JSON.parse(readFileSync(path.join(here, '../public/data/source.json'), 'utf8'));
const rows = t => src[t].rows.map(r => Object.fromEntries(src[t].columns.map((c, i) => [c, r[i]])));
const hist = rows('regHistory').sort((a, b) => Date.parse(a.effective_at) - Date.parse(b.effective_at) || String(a.history_id).localeCompare(String(b.history_id)));
const latest = new Map(); for (const h of hist) latest.set(h.registration_id, h.status);
const adm = new Map(); for (const c of rows('checkins')) if (c.result === 'admitted' && c.verification === 'verified') adm.set(c.person_id, new Set([...(adm.get(c.person_id) ?? []), c.event_id]));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: OUT, size: { width: 1440, height: 900 } } });
const page = await ctx.newPage();
page.on('dialog', d => d.accept());
await page.route('**/api/chat', r => (r.request().method() === 'POST' ? r.fulfill({ status: 503, json: { error: 'not used in this segment' } }) : r.continue()));
const wait = ms => page.waitForTimeout(ms);
const caption = t => page.evaluate(text => {
  let el = document.getElementById('demo-caption');
  if (!el) { el = document.createElement('div'); el.id = 'demo-caption'; Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', zIndex: 9999, background: 'rgba(16,24,40,.88)', color: '#fff', padding: '12px 20px', borderRadius: '10px', font: '500 18px/1.4 system-ui, sans-serif', maxWidth: '900px', textAlign: 'center', boxShadow: '0 8px 24px rgba(0,0,0,.25)', pointerEvents: 'none' }); document.body.appendChild(el); }
  el.textContent = text;
}, t);
const go = async (hash, sel) => { await page.goto(`${BASE}/#/${hash}`); await page.waitForSelector(sel, { timeout: 30000 }); await wait(800); };
try {
  await page.goto(BASE); await page.evaluate(() => localStorage.clear()); await page.reload();
  await go('diagnose', '[data-testid="problem-list"]');
  await caption('Turn the top problem into a task: owner, deadline and the KPI are pre-filled from the data.'); await wait(4500);
  await page.locator('[data-testid="problem-task"]').first().click();
  await page.waitForSelector('[data-testid="task-form"]'); await wait(3500);
  const title = (await page.locator('[data-testid="task-title"]').inputValue()).trim();
  const cid = await page.locator('[data-testid="task-campaign"]').inputValue();
  await page.click('[data-testid="task-save"]'); await wait(1500);
  await go('manage/tasks', '[data-testid="tasks-table"]');
  await caption('Manage → Tasks: one line per task. Open it to see the KPI.'); await wait(3500);
  await page.locator('[data-testid="task-row"][data-by="user"]', { hasText: title }).first().click();
  await page.waitForSelector('[data-testid="kpi-progress"]'); await wait(800);
  await caption('The task stores its KPI when it was created (baseline). "Now" is recomputed from the data.'); await wait(6000);
  await page.screenshot({ path: path.join(OUT, 'frames', '05-task-kpi.png') });
  await page.click('[data-testid="drawer-close"]');
  const v = rows('registrations').find(r => r.campaign_id === cid && latest.get(r.registration_id) === 'confirmed' && adm.get(r.person_id)?.size === 1);
  await go('manage/edits', '[data-testid="edit-log"]');
  await page.click('[data-testid="new-edit"]'); await page.click('[data-testid="edit-kind-checkins"]');
  await page.fill('[data-testid="checkin-search"]', v.person_id); await wait(1000);
  await caption('A data edit: remove the admission of one confirmed registrant of that campaign (logged, can be undone).'); await wait(4500);
  await page.locator('[data-testid="edit-checkins"] tbody tr', { hasText: 'admitted' }).locator('[data-testid="checkin-delete"]').first().click(); await wait(1500);
  await page.click('[data-testid="drawer-close"]');
  await go('manage/tasks', '[data-testid="tasks-table"]');
  await page.locator('[data-testid="task-row"][data-by="user"]', { hasText: title }).first().click();
  await page.waitForSelector('[data-testid="kpi-progress"]'); await wait(800);
  await caption('The KPI moved: one more confirmed person did not come. "Now" changed; the baseline did not.'); await wait(6500);
  await page.screenshot({ path: path.join(OUT, 'frames', '06-kpi-moved.png') });
  await page.click('[data-testid="drawer-close"]');
  await go('overview', '[data-testid="kpi-visitors"]');
  await caption('Every screen follows the same data: Overview, Channels and the copilot move together.'); await wait(4500);
} finally {
  await ctx.close(); await browser.close();
  const webm = readdirSync(OUT).filter(f => f.endsWith('.webm')).map(f => path.join(OUT, f)).at(-1);
  if (webm) renameSync(webm, path.join(OUT, 'segment-b.webm'));
}
