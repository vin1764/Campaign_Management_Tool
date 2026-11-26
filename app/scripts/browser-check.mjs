// Real-browser check (needs Playwright + Chromium; run against `npm run build && npx vite preview --port 4173`):
//   node scripts/browser-check.mjs [baseUrl] [screenshotDir]
// Covers every screen on BOTH the original dataset and the generated 2026 workbook (expected 2026 numbers come
// from the independent Python reference output). Exits non-zero on any failed check.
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
const EXP26 = JSON.parse(readFileSync(path.join(here, '../src/engine/__tests__/fixtures/generated-2026.expected.json'), 'utf8'));
const D26 = Object.keys(EXP26.as_of).sort();
const E26 = EXP26.as_of[D26[D26.length - 1]];
mkdirSync(SHOTS, { recursive: true });

// pick, from the original source, a CONFIRMED registration whose person has exactly one verified admission
const src = JSON.parse(readFileSync(path.join(here, '../public/data/source.json'), 'utf8'));
const rows = t => src[t].rows.map(r => Object.fromEntries(src[t].columns.map((c, i) => [c, r[i]])));
const hist = rows('regHistory').sort((a, b) => Date.parse(a.effective_at) - Date.parse(b.effective_at) || String(a.history_id).localeCompare(String(b.history_id)));
const latest = new Map(); for (const h of hist) latest.set(h.registration_id, h.status);
const adm = new Map(); for (const c of rows('checkins')) if (c.result === 'admitted' && c.verification === 'verified') adm.set(c.person_id, new Set([...(adm.get(c.person_id) ?? []), c.event_id]));
const target = rows('registrations').find(r => latest.get(r.registration_id) === 'confirmed' && adm.get(r.person_id)?.size === 1);
const campaigns25 = rows('campaigns');
const lastTarget25 = rows('targets').sort((a, b) => Date.parse(a.effective_at) - Date.parse(b.effective_at)).at(-1);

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

const text = sel => page.locator(sel).first().innerText();
const kpi = async id => num((await page.locator(`[data-testid="${id}"] .v`).innerText()).replace(/[DA]\s*$/, ''));
const badge = () => text('[data-testid="dataset-badge"]');
const shot = (name, full = false) => page.screenshot({ path: path.join(SHOTS, name), fullPage: full });
const go = async (hash, sel) => { await page.goto(`${BASE}/#/${hash}`); await page.waitForSelector(sel); };
/** numbers in the side-bucket panel: admitted, 3 buckets, total */
const sideNumbers = async () => (await page.locator('[data-testid="side-buckets"] td.r').allInnerTexts()).map(t => num(t.replace(/[DA]\s*$/, '')));

/** Overview + Channels checks, shared by both datasets */
async function checkScreens(label, exp) {
  await go('overview', '[data-testid="kpi-visitors"]');
  check(`[${label}] overview: verified visitors`, (await kpi('kpi-visitors')) === exp.visitors, String(await kpi('kpi-visitors')));
  check(`[${label}] overview: registrations`, (await kpi('kpi-registered')) === exp.registrations);
  check(`[${label}] overview: identified`, (await kpi('kpi-identified')) === exp.identified);
  check(`[${label}] overview: phase badge`, (await page.locator('[data-testid="phase"]').textContent()) === exp.phase);
  check(`[${label}] overview: target version in force`, (await text('[data-testid="target-version"]')) === exp.targetVersion);
  const side = await sideNumbers();
  check(`[${label}] overview: admitted + side buckets = verified visitors`, side.length === 5 && side[0] + side[1] + side[2] + side[3] === side[4] && side[4] === exp.visitors, side.join(','));
  check(`[${label}] overview: nested admitted / side buckets match the reference`, side[0] === exp.admitted && side[1] === exp.awc && side[2] === exp.awr && side[3] === exp.walkIns, side.join(','));
  check(`[${label}] overview: funnel labels events vs people`, (await text('[data-testid="funnel"]')).includes('events, not people'));
  check(`[${label}] overview: trend charts render`, (await page.locator('[data-testid="trend-regs"] svg .recharts-line').count()) >= 2 && (await page.locator('[data-testid="trend-spend"] svg .recharts-line').count()) >= 2);
  check(`[${label}] overview: target versions listed`, (await page.locator('[data-testid="target-versions"] tbody tr').count()) === exp.versions);

  await go('channels', '[data-testid="channels-table"]');
  check(`[${label}] channels: one row per campaign`, (await page.locator('[data-testid="channels-table"] tbody tr[data-testid^="row-"]').count()) === exp.campaigns);
  check(`[${label}] channels: every row has a decision badge`, (await page.locator('[data-testid="decision"]').count()) === exp.campaigns);
  await page.locator('[data-testid="channels-table"] tbody tr[data-testid^="row-"]').first().click();
  check(`[${label}] channels: row expands to show the reasons`, (await text('tr.expand')).includes('Why'));
  if (exp.zeroSpendId) check(`[${label}] channels: zero-spend campaign shows "n/a — no spend"`, (await text(`[data-testid="row-${exp.zeroSpendId}"]`)).includes('n/a — no spend'));
  await page.locator('[data-testid="channels-table"] th.sortable', { hasText: 'Visitors' }).click();
  check(`[${label}] channels: sortable`, (await page.locator('[data-testid="channels-table"] th.sortable', { hasText: 'Visitors' }).innerText()).match(/[▲▼]/) != null);
  check(`[${label}] channels: share chart renders`, (await page.locator('[data-testid="share-chart"] .recharts-bar-rectangle').count()) > 0);
  check(`[${label}] channels: simulator shows a net estimate marked as assumption`, (await text('[data-testid="sim-result"]')).includes('Net') && (await page.locator('[data-testid="sim-result"] .mk-assumption').count()) > 0);
  await page.click('[data-testid="view-personas"]');
  await page.waitForSelector('[data-testid="persona-table"]');
  const names = (await page.locator('[data-testid="persona-table"] tbody td:first-child b').allInnerTexts()).map(x => x.trim());
  const pt = await text('[data-testid="persona-table"] tbody');
  check(`[${label}] channels: persona view ${exp.unmapped ? 'shows Unmapped' : 'has no Unmapped'}`, exp.unmapped ? names.includes('Unmapped') && pt.includes(exp.unmapped) : !names.includes('Unmapped'), names.join(','));

  // ---- Diagnose
  await go('diagnose', '[data-testid="bottleneck"]');
  check(`[${label}] diagnose: weakest bottleneck step highlighted`, (await page.locator('[data-testid="weakest-step"]').count()) >= 1);
  check(`[${label}] diagnose: flags listed with evidence`, (await page.locator('[data-testid="flags"] tbody tr').count()) > 0);
  check(`[${label}] diagnose: leak cards`, (await page.locator('[data-testid="leaks"] > .panel').count()) >= 5);
  check(`[${label}] diagnose: show-up signal lifts table`, (await page.locator('[data-testid="signals"] tbody tr').count()) > 0);
  const leakWithPeople = page.locator('[data-testid="leaks"] > .panel').filter({ has: page.locator('[data-testid="leak-people"]') }).first();
  await leakWithPeople.locator('[data-testid="leak-people"]').click();
  const shown = await leakWithPeople.locator('tbody tr').count();
  check(`[${label}] diagnose: affected people listed, paged (≤ 20 per page)`, shown > 0 && shown <= 20, String(shown));
  const asOf = await page.locator('[data-testid="asof"]').inputValue();
  const plus7 = new Date(Date.parse(asOf + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10);
  await leakWithPeople.locator('[data-testid="leak-task"]').click();
  await page.waitForSelector('[data-testid="task-form"]');
  const title = await page.locator('[data-testid="task-title"]').inputValue();
  check(`[${label}] diagnose: Create task pre-fills owner, campaign, KPI and deadline = as-of + 7`,
    (await page.locator('[data-testid="task-owner"]').inputValue()).length > 0 && (await page.locator('[data-testid="task-due"]').inputValue()) === plus7
    && (await page.locator('[data-testid="task-kpi"]').inputValue()).length > 0 && title.length > 0, `${title} / due ${await page.locator('[data-testid="task-due"]').inputValue()}`);
  await page.click('[data-testid="task-save"]');
  await page.waitForSelector('[data-testid="task-created"]');
  await go('manage/tasks', '[data-testid="tasks-table"]');
  const row = page.locator('[data-testid="tasks-table"] tbody tr', { hasText: title }).first();
  check(`[${label}] diagnose → task appears in Manage, created_by user`, (await row.count()) === 1 && (await row.locator('.badge.user').count()) === 1);
}

await page.goto(`${BASE}/#/overview`);
await page.waitForSelector('[data-testid="kpi-visitors"]');
check('original dataset loads; badge + offline save status', (await badge()).includes('Original dataset') && (await text('[data-testid="save-status"]')).includes('Offline (this browser only)'));
check('as-of range comes from the data', (await page.locator('[data-testid="asof"]').getAttribute('max')) === '2025-04-20');

await checkScreens('2025', { visitors: 2050, registrations: 2800, identified: 3625, phase: 'Post-event', targetVersion: lastTarget25.target_version,
  admitted: 1925, awc: 0, awr: 0, walkIns: 125, versions: 2, campaigns: campaigns25.length, unmapped: null });
await go('overview', '[data-testid="kpi-visitors"]');
await shot('01-overview-2025.png', true);
await go('channels', '[data-testid="channels-table"]');
await page.locator('[data-testid="channels-table"] tbody tr[data-testid^="row-"]').first().click();
await shot('02-channels-2025.png', true);
await go('diagnose', '[data-testid="bottleneck"]');
await shot('02b-diagnose-2025.png', true);

// ---- replay history: pre-event has no visitors and a projected basis
await go('overview', '[data-testid="kpi-visitors"]');
await page.getByRole('button', { name: 'Pre-event' }).click();
await page.waitForFunction(() => document.querySelector('[data-testid="phase"]')?.textContent === 'Pre-event');
check('as-of replay: pre-event shows 0 visitors and a projected basis', (await kpi('kpi-visitors')) === 0 && (await text('[data-testid="projection"]')).includes('projected'));
await shot('03-overview-2025-pre-event.png', true);
await page.getByRole('button', { name: 'Latest' }).click();

// ---- upload the generated 2026 workbook
await page.setInputFiles('[data-testid="upload-input"]', XLSX);
await page.waitForSelector('[data-testid="upload-dialog"]', { timeout: 30000 });
check('upload dialog shows the validator result', (await text('[data-testid="upload-dialog"]')).includes('passed validation'));
await shot('04-upload-dialog.png');
await page.click('[data-testid="upload-accept"]');
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Uploaded'));
check('as-of range follows the uploaded dataset', (await page.locator('[data-testid="asof"]').getAttribute('max')) === D26[D26.length - 1]);
await checkScreens('2026', { visitors: E26.visitors, registrations: E26.registrations, identified: E26.identified_external, phase: 'Post-event', targetVersion: E26.target_version,
  admitted: E26.funnel.admitted, awc: E26.side.attended_without_confirming, awr: E26.side.attended_without_registering, walkIns: E26.side.walk_ins,
  versions: 3, campaigns: Object.keys(E26.per_campaign).length, zeroSpendId: Object.entries(E26.per_campaign).find(([, v]) => v.spend === 0)?.[0], unmapped: 'radio' });
await shot('05-channels-personas-2026.png', true);
await go('settings', '[data-testid="settings-personas"]');
await page.click('[data-testid="persona-0-radio"]');
await page.click('[data-testid="settings-save"]');
await page.waitForSelector('[data-testid="settings-msg"]');
await go('channels', '[data-testid="channels-table"]');
await page.click('[data-testid="view-personas"]');
const namesAfter = (await page.locator('[data-testid="persona-table"] tbody td:first-child b').allInnerTexts()).map(x => x.trim());
check('[2026] settings: mapping the new radio channel to a persona removes "Unmapped" (no code change)', !namesAfter.includes('Unmapped'), namesAfter.join(','));
await go('settings', '[data-testid="settings-reset"]');
await page.click('[data-testid="settings-reset"]');
await go('channels', '[data-testid="channels-table"]');
await page.click('[data-testid="view-personas"]');
check('[2026] settings: Reset to defaults brings "Unmapped" back', (await page.locator('[data-testid="persona-table"] tbody td:first-child b').allInnerTexts()).map(x => x.trim()).includes('Unmapped'));
await go('overview', '[data-testid="kpi-visitors"]');
await shot('06-overview-2026.png', true);
await go('diagnose', '[data-testid="bottleneck"]');
await shot('06b-diagnose-2026.png', true);

await page.reload();
await go('overview', '[data-testid="kpi-visitors"]');
check('uploaded dataset survives a reload (IndexedDB)', (await badge()).includes('Uploaded') && (await kpi('kpi-visitors')) === E26.visitors);
await page.getByRole('button', { name: 'Reset to original' }).click();
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Original dataset'));
check('Reset to original restores 2,050', (await kpi('kpi-visitors')) === 2050);

// ---- data edits: cancel a confirmed registration, remove that visitor's only admission
await go('manage/edits', '[data-testid="edit-status"]');
await page.fill('[data-testid="status-search"]', target.registration_id);
await page.selectOption('[data-testid="status-new"]', 'cancelled');
await page.click('[data-testid="status-apply"]');
await page.fill('[data-testid="checkin-search"]', target.person_id);
await page.locator('[data-testid="edit-checkins"] [data-testid="checkin-delete"]').first().click();
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('2 edits'));
check('edit log records both edits', (await page.locator('[data-testid="edit-log"] tbody tr').count()) === 2);
await page.locator('[data-testid="edit-log"]').scrollIntoViewIfNeeded();
await shot('07-manage-data-edits.png');
await go('overview', '[data-testid="kpi-visitors"]');
const sideAfter = await sideNumbers();
check('cancel moves the person from admitted to "attended without confirming"; removing the admission lowers visitors', sideAfter[0] === 1924 && (await kpi('kpi-visitors')) === 2049, sideAfter.join(','));
await page.reload();
await page.waitForSelector('[data-testid="kpi-visitors"]');
check('edits survive a reload', (await kpi('kpi-visitors')) === 2049 && (await badge()).includes('2 edits'));

// ---- tasks
await go('manage/tasks', '[data-testid="tasks-table"]');
check('seeded tasks show the Sample label', (await page.locator('[data-testid="tasks-table"] .badge.sample').count()) > 0);
await page.click('[data-testid="new-task"]');
await page.locator('[data-testid="task-form"] input').first().fill('Browser-check task');
await page.click('[data-testid="task-save"]');
await page.reload();
await page.waitForSelector('[data-testid="tasks-table"]');
check('a new task survives a reload', (await text('[data-testid="tasks-table"]')).includes('Browser-check task'));
await shot('08-manage-tasks.png');

await go('manage/edits', '[data-testid="reset-edits"]');
await page.click('[data-testid="reset-edits"]');
await go('overview', '[data-testid="kpi-visitors"]');
check('Reset all edits restores 2,050', (await kpi('kpi-visitors')) === 2050);

// ---- Settings: a stricter STOP rule changes decisions; reset restores them
const stops = async () => { await go('channels', '[data-testid="channels-table"]'); return (await page.locator('[data-testid="decision"]', { hasText: 'STOP' }).count()); };
const stopsBefore = await stops();
await go('settings', '[data-testid="settings-save"]');
await page.fill('[data-testid="set-thresholds.stopCostRatio"]', '1.5');
await page.click('[data-testid="settings-save"]');
await page.waitForSelector('[data-testid="settings-msg"]');
await shot('09-settings.png');
const stopsAfter = await stops();
check('settings: lowering the STOP cost ratio adds STOP decisions', stopsAfter > stopsBefore, `${stopsBefore} → ${stopsAfter}`);
await page.reload();
check('settings: survive a reload', (await stops()) === stopsAfter);
await go('settings', '[data-testid="settings-reset"]');
await page.click('[data-testid="settings-reset"]');
check('settings: Reset to defaults restores the decisions', (await stops()) === stopsBefore);

// ---- Bets: two Sample drafts; a new running bet shows its live KPI and a suggestion
await go('manage/bets', '[data-testid="bets"]');
check('bets: two placeholder drafts marked Sample', (await page.locator('[data-testid="bet-card"] .badge.sample').count()) === 2);
await page.click('[data-testid="new-bet"]');
await page.fill('[data-testid="bet-name"]', 'Browser-check bet');
await page.selectOption('[data-testid="bet-kpi"]', 'show_up_rate');
await page.selectOption('[data-testid="bet-form"] select >> nth=0', 'running');
await page.fill('[data-testid="bet-scale"]', '90');
await page.fill('[data-testid="bet-change"]', '70');
await page.fill('[data-testid="bet-stop"]', '50');
await page.click('[data-testid="bet-save"]');
const card = page.locator('[data-testid="bet-card"]', { hasText: 'Browser-check bet' });
check('bets: running bet shows the KPI value from the engine', /\d+(\.\d)?%/.test(await card.locator('[data-testid="bet-kpi-now"]').innerText()), await card.locator('[data-testid="bet-kpi-now"]').innerText());
check('bets: running bet shows a suggested status', /Suggested: (scale|change|stop|keep running)/.test(await card.locator('[data-testid="bet-suggestion"]').innerText()), await card.locator('[data-testid="bet-suggestion"]').innerText());
await card.scrollIntoViewIfNeeded();
await shot('10-manage-bets.png');

check('no errors in the browser console', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
