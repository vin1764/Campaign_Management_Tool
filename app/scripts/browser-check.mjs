// Real-browser check of step 1 (needs Playwright + Chromium; run against `npm run build && npx vite preview --port 4173`):
//   node scripts/browser-check.mjs [baseUrl] [screenshotDir]
// Loads the app, uploads the generated 2026 workbook, checks the numbers change, survives reload, resets,
// makes data edits, reloads again, resets edits. Saves screenshots. Exits non-zero on any failed check.
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? 'http://localhost:4173';
const SHOTS = process.argv[3] ?? path.join(here, '../../docs/screenshots');
const XLSX = path.join(here, '../src/engine/__tests__/fixtures/generated-2026.xlsx');
mkdirSync(SHOTS, { recursive: true });

// pick, from the original source, a CONFIRMED registration whose person has exactly one verified admission
const src = JSON.parse(readFileSync(path.join(here, '../public/data/source.json'), 'utf8'));
const rows = t => src[t].rows.map(r => Object.fromEntries(src[t].columns.map((c, i) => [c, r[i]])));
const hist = rows('regHistory').sort((a, b) => Date.parse(a.effective_at) - Date.parse(b.effective_at) || String(a.history_id).localeCompare(String(b.history_id)));
const latest = new Map(); for (const h of hist) latest.set(h.registration_id, h.status);
const adm = new Map(); for (const c of rows('checkins')) if (c.result === 'admitted' && c.verification === 'verified') adm.set(c.person_id, new Set([...(adm.get(c.person_id) ?? []), c.event_id]));
const target = rows('registrations').find(r => latest.get(r.registration_id) === 'confirmed' && adm.get(r.person_id)?.size === 1);

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };
const num = s => Number(String(s).replace(/[^\d.-]/g, ''));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('dialog', d => d.accept());

const kpi = async id => num((await page.locator(`[data-testid="${id}"] .v`).innerText()).replace(/[DA]$/, ''));
const badge = () => page.locator('[data-testid="dataset-badge"]').innerText();
const funnelHas = t => page.locator('[data-testid="funnel"]').innerText().then(x => x.includes(t));

await page.goto(`${BASE}/#/overview`);
await page.waitForSelector('[data-testid="kpi-visitors"]');
check('original dataset loads; verified visitors = 2,050', (await kpi('kpi-visitors')) === 2050, String(await kpi('kpi-visitors')));
check('badge says Original dataset', (await badge()).includes('Original dataset'));
check('save status shows Offline (this browser only) with no keys', (await page.locator('[data-testid="save-status"]').innerText()).includes('Offline (this browser only)'));
check('as-of range comes from the data', (await page.locator('[data-testid="asof"]').getAttribute('max')) === '2025-04-20');
await page.screenshot({ path: path.join(SHOTS, '01-overview-original.png') });

// ---- upload the generated 2026 workbook
await page.setInputFiles('[data-testid="upload-input"]', XLSX);
await page.waitForSelector('[data-testid="upload-dialog"]', { timeout: 30000 });
check('upload dialog shows the validator result', (await page.locator('[data-testid="upload-dialog"]').innerText()).includes('passed validation'));
await page.screenshot({ path: path.join(SHOTS, '02-upload-dialog.png') });
await page.click('[data-testid="upload-accept"]');
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Uploaded'));
const v26 = await kpi('kpi-visitors');
check('numbers recompute for the upload (visitors 1,089 at its latest date)', v26 === 1089, String(v26));
check('as-of range follows the uploaded dataset', (await page.locator('[data-testid="asof"]').getAttribute('max')) === '2026-03-10');
await page.screenshot({ path: path.join(SHOTS, '03-overview-uploaded-2026.png') });

await page.reload();
await page.waitForSelector('[data-testid="kpi-visitors"]');
check('uploaded dataset survives a reload (IndexedDB)', (await badge()).includes('Uploaded') && (await kpi('kpi-visitors')) === 1089);

await page.getByRole('button', { name: 'Reset to original' }).click();
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Original dataset'));
check('Reset to original restores 2,050', (await kpi('kpi-visitors')) === 2050);

// ---- data edits: cancel a confirmed registration, remove that visitor's only admission
await page.goto(`${BASE}/#/manage/edits`);
await page.waitForSelector('[data-testid="edit-status"]');
await page.fill('[data-testid="status-search"]', target.registration_id);
await page.selectOption('[data-testid="status-new"]', 'cancelled');
await page.click('[data-testid="status-apply"]');
await page.fill('[data-testid="checkin-search"]', target.person_id);
await page.locator('[data-testid="edit-checkins"] [data-testid="checkin-delete"]').first().click();
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('2 edits'));
check('edit log records both edits', (await page.locator('[data-testid="edit-log"] tbody tr').count()) === 2);
await page.locator('[data-testid="edit-log"]').scrollIntoViewIfNeeded();
await page.screenshot({ path: path.join(SHOTS, '04-manage-data-edits.png'), fullPage: true });

await page.goto(`${BASE}/#/overview`);
await page.waitForSelector('[data-testid="kpi-visitors"]');
check('cancel lowers confirmed in the funnel (2,500 → 2,499)', await funnelHas('2,499'));
check('removing the only admission lowers visitors (2,050 → 2,049)', (await kpi('kpi-visitors')) === 2049);
await page.waitForTimeout(800); // let the debounced save run
await page.reload();
await page.waitForSelector('[data-testid="kpi-visitors"]');
check('edits survive a reload', (await kpi('kpi-visitors')) === 2049 && (await badge()).includes('2 edits'));

// ---- tasks: create one, it persists; seeded ones carry the Sample label
await page.goto(`${BASE}/#/manage/tasks`);
await page.waitForSelector('[data-testid="tasks-table"]');
check('seeded tasks show the Sample label', (await page.locator('[data-testid="tasks-table"] .badge.sample').count()) > 0);
await page.click('[data-testid="new-task"]');
await page.locator('[data-testid="task-form"] input').first().fill('Browser-check task');
await page.click('[data-testid="task-save"]');
await page.waitForTimeout(800);
await page.reload();
await page.waitForSelector('[data-testid="tasks-table"]');
check('a new task survives a reload', (await page.locator('[data-testid="tasks-table"]').innerText()).includes('Browser-check task'));
await page.screenshot({ path: path.join(SHOTS, '05-manage-tasks.png') });

// ---- reset edits
await page.goto(`${BASE}/#/manage/edits`);
await page.click('[data-testid="reset-edits"]');
await page.goto(`${BASE}/#/overview`);
await page.waitForSelector('[data-testid="kpi-visitors"]');
check('Reset all edits restores 2,050', (await kpi('kpi-visitors')) === 2050);

check('no errors in the browser console', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
