// Real-browser check (needs Playwright + Chromium; run against `npm run build && npx vite preview --port 4173`):
//   node scripts/browser-check.mjs [baseUrl] [screenshotDir]
// Covers every screen on BOTH the original dataset and the generated 2026 workbook (expected 2026 numbers come
// from the independent Python reference output). Exits non-zero on any failed check.
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { fakeModel } from './fake-model.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? 'http://localhost:4173';
const SHOTS = process.argv[3] ?? path.join(here, '../../docs/screenshots');
const XLSX = path.join(here, '../src/engine/__tests__/fixtures/generated-2026.xlsx');
const ODD = path.join(here, '../src/engine/__tests__/fixtures/odd-valid.xlsx');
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
// count writes of the saved document (opening a page must not write; one edit = one write)
await page.addInitScript(() => {
  const set = Storage.prototype.setItem;
  window.__docWrites = 0;
  Storage.prototype.setItem = function (k, v) { if (k === 'risa-growth-center:doc:v1') window.__docWrites++; return set.call(this, k, v); };
});
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('dialog', d => d.accept());

const text = sel => page.locator(sel).first().innerText();
const kpi = async id => num((await page.locator(`[data-testid="${id}"] .v`).innerText()).replace(/[DA]\s*$/, ''));
const badge = () => text('[data-testid="dataset-badge"]');
const shot = async (name, full = false) => { if (full) await page.evaluate(() => { const m = document.querySelector('main'); if (m) m.scrollTop = 0; }); return page.screenshot({ path: path.join(SHOTS, name), fullPage: full }); };
const go = async (hash, sel) => { await page.goto(`${BASE}/#/${hash}`); await page.waitForSelector(sel); };
/** numbers in the side-bucket panel: admitted, 3 buckets, total */
// collapsed "Details" sections render their content only when opened; the Data menu groups Upload / Download / Reset
const openDetails = async () => { for (let i = 0; i < 60 && (await page.locator('details.more:not([open]) > summary:visible').count()); i++) { const sm = page.locator('details.more:not([open]) > summary:visible').first(); await sm.scrollIntoViewIfNeeded(); await sm.click(); await page.waitForTimeout(30); } };
const closeDetails = async () => { for (let i = 0; i < 60 && (await page.locator('details.more[open] > summary:visible').count()); i++) await page.locator('details.more[open] > summary:visible').last().click(); await page.evaluate(() => { const m = document.querySelector('main'); if (m) m.scrollTop = 0; }); };
const dataMenu = async () => { if (!(await page.locator('[data-testid="data-menu-list"]').count())) await page.click('[data-testid="data-menu"]'); };
const resetOriginal = async () => { await dataMenu(); await page.click('[data-testid="reset-original"]'); };
const sideNumbers = async () => (await openDetails(), await page.locator('[data-testid="side-buckets"] td.r').allInnerTexts()).map(t => num(t.replace(/[DA]\s*$/, '')));
// ---- copilot helpers. The scripted model is TEST-ONLY and reaches the app only through this request interception.
let fakeBusy = 0; // > 0: the next N POSTs answer like the live overload (503 after the server's own retries)
const OVERLOADED = '{"error":{"code":503,"message":"This model is currently experiencing high demand... Please try again later.","status":"UNAVAILABLE"}}';
const installFakeModel = () => page.route('**/api/chat', async route => {
  const req = route.request();
  if (req.method() === 'GET') return route.fulfill({ json: { configured: true, model: 'scripted-fake (browser check only)' } });
  if (fakeBusy > 0) { fakeBusy--; return route.fulfill({ status: 503, json: { error: 'model busy', retryable: true, detail: OVERLOADED } }); }
  return route.fulfill({ json: { content: fakeModel(req.postDataJSON()), model: 'scripted-fake' } });
});
const openCopilot = async () => {
  if ((await page.locator('[data-testid="copilot"]').getAttribute('class')).includes('closed')) await page.click('[data-testid="copilot-toggle"]');
};
const copilotReady = () => page.waitForSelector('[data-testid="copilot-input"]:not([disabled])', { timeout: 15000 });
const ask = async q => {
  await page.evaluate(() => localStorage.removeItem('growth-center:copilot-asks')); // the long scripted flow would hit the per-browser limit
  const n = await page.locator('[data-testid="turn"]').count();
  await page.fill('[data-testid="copilot-input"]', q);
  await page.click('[data-testid="copilot-send"]');
  await page.waitForFunction(k => document.querySelectorAll('[data-testid="turn"]').length > k, n, { timeout: 30000 });
  return page.locator('[data-testid="turn"]').last();
};
// "Sources" toggle under each answer: plain-language tools + model; the raw tool calls are one level deeper
const workingText = async t => {
  if (!(await t.locator('[data-testid="sources"]').count())) await t.locator('[data-testid="sources-toggle"]').click();
  if (await t.locator('details.raw').count() && !(await t.locator('details.raw[open]').count())) await t.locator('details.raw > summary').click();
  return t.locator('[data-testid="sources"]').innerText();
};
const SHOWUP_Q = 'Which campaign has the worst show-up problem, and what should we do?';
const showUpIn = txt => Number((/show-up (\d+(?:\.\d+)?)%/.exec(txt) ?? [])[1]);


/** Layout audit: in every ActionRow list the buttons' right edges line up (±1px) and each button is vertically centred
 * on its row (±2px), on every screen at 1280 / 1440 / 1920 px. */
async function alignAudit(label) {
  const bad = []; let rowsSeen = 0;
  for (const w of [1280, 1440, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    for (const p of ['overview', 'channels', 'diagnose', 'manage/tasks', 'manage/edits', 'settings']) {
      await page.evaluate(h => { location.hash = '/' + h; }, p);
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const out = []; let n = 0;
        document.querySelectorAll('.action-list').forEach((list, li) => {
          const rows = [...list.querySelectorAll('.action-row')].filter(x => x.querySelector('.ar-actions .btn'));
          n += rows.length;
          const rights = rows.map(x => x.querySelector('.ar-actions').getBoundingClientRect().right);
          if (rights.length > 1 && Math.max(...rights) - Math.min(...rights) > 1) out.push(`list ${li}: right edges ${Math.min(...rights).toFixed(1)}–${Math.max(...rights).toFixed(1)}`);
          rows.forEach((row, ri) => {
            const rb = row.getBoundingClientRect(), c = rb.top + rb.height / 2;
            row.querySelectorAll('.ar-actions .btn').forEach(b => { const bb = b.getBoundingClientRect(); const d = bb.top + bb.height / 2 - c; if (Math.abs(d) > 2) out.push(`list ${li} row ${ri}: button off-centre ${d.toFixed(1)}px`); });
          });
        });
        return { out, n };
      });
      rowsSeen += r.n;
      if (r.out.length) bad.push(`${w}px ${p}: ${r.out.slice(0, 2).join('; ')}`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  check(`[${label}] layout: action buttons line up on the right (±1px) and sit centred in their rows (±2px) at 1280/1440/1920 (${rowsSeen} rows)`, bad.length === 0 && rowsSeen > 0, bad.slice(0, 3).join(' | '));
}

/** Manage → Data edits: open the "New data edit" drawer on one editor */
const openEditor = async kind => { await go('manage/edits', '[data-testid="edit-log"]'); await page.click('[data-testid="new-edit"]'); await page.click(`[data-testid="edit-kind-${kind}"]`); await page.waitForSelector(`[data-testid="edit-${kind === 'targets' ? 'target' : kind}"]`); };
/** Diagnose: the text of one problem's ⋯ → Details (opening "Show all" if it is not among the first 5) */
const problemDetail = async key => {
  await go('diagnose', '[data-testid="problem-list"]');
  if (!(await page.locator(`[data-testid="problem-${key}"]`).count()) && (await page.locator('[data-testid="problems-all"]').count())) await page.click('[data-testid="problems-all"]');
  const row = page.locator(`[data-testid="problem-${key}"]`);
  await row.locator('[data-testid="problem-menu"]').click(); await row.locator('[data-testid="problem-details"]').click();
  return row.locator('[data-testid="problem-detail"]').innerText();
};
/** Overview + Channels checks, shared by both datasets */
async function checkScreens(label, exp) {
  await go('overview', '[data-testid="kpi-visitors"]');
  check(`[${label}] overview: verified visitors`, (await kpi('kpi-visitors')) === exp.visitors, String(await kpi('kpi-visitors')));
  check(`[${label}] overview: registrations`, (await kpi('kpi-registered')) === exp.registrations);
  check(`[${label}] overview: one computed verdict line and at most 4 tiles`, (await page.locator('[data-testid="verdict"]').count()) === 1 && (await page.locator('.tiles > .tile').count()) <= 4 && !/NaN|undefined/.test(await text('[data-testid="verdict"]')), await text('[data-testid="verdict"]'));
  check(`[${label}] overview: the funnel highlights exactly one step (the biggest win) in red; its explanation is in the "i" tooltip, not page text`, (await page.locator('[data-testid="funnel"] tr.hot').count()) === 1 && !(await text('[data-testid="funnel"]')).includes('Highlighted =') && ((await page.locator('[data-testid="funnel"] .card-header .info-i').getAttribute('title')) ?? '').includes('Highlighted = the step where matching our best channel would add the most visitors'));
  check(`[${label}] overview: clutter budget — 1 verdict, no subtitles, card titles ≤ 8 words, no verdict date/phase pill`, (await page.locator('.ch-sub, .page-head p, .verdict .when').count()) === 0
    && (await page.locator('main .card-header h3').allInnerTexts()).every(t => t.trim().split(/\s+/).length <= 8), (await page.locator('main .card-header h3').allInnerTexts()).join(' | '));
  check(`[${label}] overview: no "D" badges; "A" only on assumptions`, (await page.locator('main .mk-data').count()) === 0);
  await openDetails();
  const acts = await page.locator('[data-testid="week-action"] .ar-title').allInnerTexts();
  check(`[${label}] overview: "Do this week" = up to 3 computed actions, no goal-gap / status item`, acts.length > 0 && acts.length <= 3 && !acts.some(a => /goal/i.test(a)), acts.map(a => a.split('\n')[0]).join(' | '));
  check(`[${label}] overview: after the fest the actions card is "Fix for next edition"`, (await text('[data-testid="actions-card"] h3')).startsWith('Fix for next edition:'), await text('[data-testid="actions-card"] h3'));
  check(`[${label}] overview: no "Targets in force" line and no You picker in the top bar`, !(await text('.page-head')).includes('Targets in force') && (await page.locator('.topbar select').count()) === 0);
  if (label === '2025') check('[2025] overview: the first action is a plain action merged across the flagged campaigns; no cost action (the money card shows the decision)', acts[0] === 'Send show-up reminders to confirmed people'
    && (await page.locator('[data-testid="week-action"] .ar-sub').first().innerText()) === 'Most in Paid Social (240) and Creator Partners (115)' && !acts.some(a => /^Stop or cut|^Cut the cost/.test(a)), acts.join(' | '));
  // ---- 0d content-width cards: half-width pairs at ≥ 1280px, stacked below
  {
    const box = async sel => page.locator(sel).boundingBox();
    const f = await box('[data-testid="funnel"]'), pc = await box('[data-testid="pace-card"]'), mc = await box('[data-testid="money-card"]'), ac = await box('[data-testid="actions-card"]');
    const main = await box('main .tiles');
    const half = b => Math.abs(b.width - (main.width - 16) / 2) <= 4;
    check(`[${label}] layout 0d: "Where we lose people" is half width beside "2026 plan: forecast vs pace"; money and actions are a half-width pair`,
      half(f) && half(pc) && Math.abs(f.y - pc.y) < 2 && pc.x > f.x && half(mc) && half(ac) && Math.abs(mc.y - ac.y) < 2, `${Math.round(f.width)} / ${Math.round(pc.width)} of ${Math.round(main.width)}`);
    check(`[${label}] layout 0d: the funnel has 3 columns (Step | Lost · % | Could gain) and a quiet "Diagnose →" link`, (await page.locator('[data-testid="funnel"] thead th').count()) === 3 && (await text('[data-testid="to-diagnose"]')).trim() === 'Diagnose →'
      && /\d · \d+\.\d%/.test(await text('[data-testid="funnel"] tbody tr')));
    await page.setViewportSize({ width: 1200, height: 900 }); await page.waitForTimeout(300);
    const f2 = await box('[data-testid="funnel"]'), p2 = await box('[data-testid="pace-card"]');
    check(`[${label}] layout 0d: below 1280px the cards stack`, p2.y > f2.y + f2.height - 2 && Math.abs(p2.x - f2.x) < 2);
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(200);
  }
  // ---- the 2026 plan layer (Part 1): plan values labelled, last edition computed, pace and guardrails
  check(`[${label}] overview plan: "2026 plan" card labelled "Plan (Part 1)" with the estimate marker; the actual row is computed; plan tiers or one pending line`,
    (await page.locator('[data-testid="plan-cards"] .section-head [data-testid="plan-badge"] .mk-assumption').count()) === 1 && (await page.locator('[data-testid="tier-actual"]').count()) === 1 && (await page.locator('[data-testid="plan-tiers"] tbody tr').count()) >= 2
    && (await text('[data-testid="tier-actual"]')).includes(exp.visitors.toLocaleString('en-IN')), await text('[data-testid="plan-tiers"]'));
  check(`[${label}] overview plan: tiers not in the plan file are named in ONE line that says why (never guessed)`, /^Base, Expected, Stretch, Ceiling: pending$/.test((await text('[data-testid="tiers-pending"]')).trim()) && /Part 1 hand-off/.test((await page.locator('[data-testid="tiers-pending"] td').getAttribute('title')) ?? ''), await text('[data-testid="plan-tiers"]'));
  check(`[${label}] overview plan: pace chart with base, stretch and confirmed lines; the status states the plan rule`, (await page.locator('[data-testid="pace-chart"] .recharts-line').count()) === 3
    && /^(Behind base|Ahead of stretch|On pace|Ended (behind base|ahead of stretch))/.test((await text('[data-testid="pace-status"]')).trim()), await text('[data-testid="pace-status"]'));
  check(`[${label}] overview plan: three guardrails (busiest day, spend vs plan, ₹ per visitor)`, (await page.locator('[data-testid="guardrails"] .guard').count()) === 3);
  if (label === '2025') {
    check('[2025] overview plan: after the fest the replay says it ended behind base (no advice that can no longer be acted on)', (await text('[data-testid="pace-status"]')).includes('Ended behind base') && (await page.locator('[data-testid="pace-action"]').count()) === 0
      && (await text('[data-testid="guard-busiest-day"]')).includes('1,430') && (await text('[data-testid="verdict"] p')).includes('Plan: behind on confirmed people.'), await text('[data-testid="pace-status"]'));
    await page.fill('[data-testid="asof"]', '2025-03-01'); await page.waitForTimeout(600);
    check('[2025] overview plan: six weeks out the replay is behind base and the footer gives the plan rule (spend the reserve) with Create task', (await text('[data-testid="pace-status"]')).includes('Behind base') && /reserve/.test(await text('[data-testid="pace-action"]'))
      && (await page.locator('[data-testid="pace-task"]').count()) === 1 && (await text('[data-testid="verdict"] p')).includes('Plan: behind on confirmed people by now'), `${await text('[data-testid="pace-status"]')} | ${await text('[data-testid="verdict"] p')} | tasks ${await page.locator('[data-testid="pace-task"]').count()}`);
    await page.fill('[data-testid="asof"]', '2025-04-20'); await page.waitForTimeout(600);
  }
  check(`[${label}] overview: action rows ≤ 60 characters`, acts.every(a => a.length <= 60), acts.join(' | '));
  check(`[${label}] overview: identified counts only people identified by the deadline`, (await kpi('target-identified')) === exp.identified, String(await kpi('target-identified')));
  if (exp.identifiedAfter) check(`[${label}] overview: identified card shows the deadline split with walk-ins`, (await text('[data-testid="split-identified"]')).replace(/[DA]/g, '').includes(`+${exp.identifiedAfter.toLocaleString('en-IN')} walk-ins at the gate`), await text('[data-testid="split-identified"]'));
  check(`[${label}] overview: funnel uses the plain step names, no jargon, no People column (the tiles show the totals)`, (await text('[data-testid="funnel"]')).includes('Confirmed → Came') && !(await text('[data-testid="funnel"] thead')).includes('People') && !/strictly nested|recoverable|upper bound/i.test(await text('main')));
  check(`[${label}] overview: phase shown once, as plain text in the top bar`, (await page.locator('[data-testid="phase"]').textContent()) === exp.phase && (await page.locator('.topbar [data-testid="phase"]').count()) === 1);
  check(`[${label}] overview: target version in force`, (await text('[data-testid="target-version"]')) === exp.targetVersion);
  const side = await sideNumbers();
  check(`[${label}] overview: admitted + side buckets = verified visitors`, side.length === 5 && side[0] + side[1] + side[2] + side[3] === side[4] && side[4] === exp.visitors, side.join(','));
  check(`[${label}] overview: nested admitted / side buckets match the reference`, side[0] === exp.admitted && side[1] === exp.awc && side[2] === exp.awr && side[3] === exp.walkIns, side.join(','));
  check(`[${label}] overview: event stages (in More detail) are labelled events vs people`, (await text('[data-testid="overview-details"]')).includes('events, not people'));
  check(`[${label}] overview: trend charts render`, (await page.locator('[data-testid="trend-regs"] svg .recharts-line').count()) >= 2 && (await page.locator('[data-testid="trend-spend"] svg .recharts-line').count()) >= 2);
  check(`[${label}] overview: target versions listed`, (await page.locator('[data-testid="target-versions"] tbody tr').count()) === exp.versions);

  await go('channels', '[data-testid="channels-table"]');
  check(`[${label}] channels: default order is decision severity, then cost (said in the "i" tooltip)`, ((await page.locator('[data-testid="default-sort"]').getAttribute('title')) ?? '').includes('decision severity'));
  const decs = await page.locator('[data-testid="decision"]').allInnerTexts();
  const sev = decs.map(d => ['Stop', 'Fix', 'Keep', 'Invest more'].indexOf(d.trim()));
  check(`[${label}] channels: rows go Stop → Fix → Keep → Invest more (plain labels)`, sev.every(v => v >= 0) && sev.every((v, i) => i === 0 || v >= sev[i - 1]), decs.join(','));
  check(`[${label}] channels: one row per campaign`, (await page.locator('[data-testid="channels-table"] tbody tr[data-testid^="row-"]').count()) === exp.campaigns);
  check(`[${label}] channels: every row has a decision badge`, (await page.locator('[data-testid="decision"]').count()) === exp.campaigns);
  await page.locator('[data-testid="channels-table"] tbody tr[data-testid^="row-"]').first().click();
  check(`[${label}] channels: row expands to show the reasons`, (await text('tr.expand')).includes('Why'));
  if (exp.zeroSpendId) check(`[${label}] channels: zero-spend campaign shows "n/a — no spend"`, (await text(`[data-testid="row-${exp.zeroSpendId}"]`)).includes('n/a — no spend'));
  await page.locator('[data-testid="channels-table"] th.sortable', { hasText: 'Visitors' }).click();
  check(`[${label}] channels: sortable`, (await page.locator('[data-testid="channels-table"] th.sortable', { hasText: 'Visitors' }).innerText()).match(/[▲▼]/) != null);
  check(`[${label}] channels: verdict + lead scatter (benchmark line, one bubble per costed campaign)`, (await page.locator('[data-testid="verdict"]').count()) === 1 && (await page.locator('[data-testid="cost-scatter"] .recharts-scatter-symbol').count()) > 0 && (await page.locator('[data-testid="cost-scatter"] .recharts-reference-line').count()) === 1);
  const bubbles = await page.locator('[data-testid="cost-scatter"] .recharts-scatter-symbol').count();
  const labels = await page.locator('[data-testid="cost-scatter"] .recharts-label-list text').count();
  await page.locator('[data-testid="cost-scatter"] .recharts-scatter-symbol').first().hover();
  check(`[${label}] channels: every bubble is labelled and has a tooltip`, labels === bubbles && (await page.locator('[data-testid="scatter-tip"]').count()) === 1, `${labels} labels / ${bubbles} bubbles`);
  const sc = await page.locator('[data-testid="cost-scatter"] .chart').boundingBox();
  const yTicks = (await page.locator('[data-testid="cost-scatter"] .recharts-cartesian-axis-tick-label text').evaluateAll(es => es.map(e => e.textContent ?? ''))).filter(t => t.endsWith('%')).map(t => parseFloat(t));
  check(`[${label}] channels: chart ≤ 260px tall, fitted axes (y ends at 100%, starts within 10 points below the lowest rate), two decision zones, average labelled inline, legend chips`, sc.height <= 260 && yTicks.at(-1) === 100 && yTicks[0] > 0
    && (await page.locator('[data-testid="cost-scatter"] .recharts-reference-area').count()) === 2 && (await page.locator('[data-testid="cost-scatter"] svg text').evaluateAll(es => es.some(e => /^Average ₹/.test(e.textContent ?? ''))))
    && (await page.locator('[data-testid="scatter-legend"] .lchip').count()) >= 2 && (await page.locator('[data-testid="cost-scatter"] .ch-sub, [data-testid="cost-scatter"] p.hint').count()) === 0, `${sc.height}px · y ${yTicks.join(',')}`);
  check(`[${label}] channels: the verdict gives the decisions only (the chart title has the cost fact)`, /^Campaigns: \d+ to [a-z ]+(, \d+ to [a-z ]+)*\.$/.test(await text('[data-testid="verdict"] p')) && !/\b0 to /.test(await text('[data-testid="verdict"] p')) && /costs [\d.]+× the average/.test(await text('[data-testid="cost-scatter"] h3')), await text('[data-testid="verdict"] p'));
  check(`[${label}] channels: table has 7 columns (show-up AND attend, deck definitions)`, (await page.locator('[data-testid="channels-table"] thead th').count()) === 7);
  check(`[${label}] channels: share chart renders`, (await page.locator('[data-testid="share-chart"] .recharts-bar-rectangle').count()) > 0);
  check(`[${label}] channels: simulator shows a net estimate marked as assumption`, (await text('[data-testid="sim-result"]')).includes('Net') && (await page.locator('[data-testid="sim-result"] .mk-assumption').count()) > 0);
  await page.click('[data-testid="view-personas"]');
  await page.waitForSelector('[data-testid="persona-table"]');
  const names = (await page.locator('[data-testid="persona-table"] tbody td:first-child b').allInnerTexts()).map(x => x.trim());
  const pt = await text('[data-testid="persona-table"] tbody');
  check(`[${label}] channels: persona view shows attend, show-up, spend → plan, base visitors and the plan's call`, await (async () => { const hs = (await page.locator('[data-testid="persona-table"] thead th').allInnerTexts()).join('|'); return ['Attend', 'Show-up', 'Spend → plan', 'Base visitors', 'Call'].every(h => hs.includes(h)); })()
    && (await page.locator('[data-testid="persona-table"] thead [data-testid="plan-badge"]').count()) === 1, (await page.locator('[data-testid="persona-table"] thead th').allInnerTexts()).join('|'));
  if (label === '2025') check('[2025] channels: personas carry the plan calls (Double down, Grow partners, Cheap small, Cut and fix)', ['Double down', 'Grow partners', 'Cheap, small', 'Cut and fix'].every(c => pt.includes(c)), pt.slice(0, 300));
  check(`[${label}] channels: persona view ${exp.unmapped ? 'shows Unmapped' : 'has no Unmapped'}`, exp.unmapped ? names.includes('Unmapped') && pt.includes(exp.unmapped) : !names.includes('Unmapped'), names.join(','));

  // ---- Diagnose
  await go('diagnose', '[data-testid="bottleneck"]');
  check(`[${label}] diagnose: verdict names the biggest-win step and its +N visitors`, /^Biggest win: .+ \(\+[\d,]+ visitors\)\.$/.test(await text('[data-testid="verdict"] p')), await text('[data-testid="verdict"] p'));
  check(`[${label}] diagnose: "Where we lose people" = one row per step, the top Could gain in red`, (await page.locator('[data-testid="step-loss"] tr').count()) === 4 && (await page.locator('[data-testid="top-step"]').count()) === 1
    && /Could gain \+[\d,]+/.test(await text('[data-testid="top-step"]')), await text('[data-testid="top-step"]'));
  check(`[${label}] diagnose: the formula is in the "i" tooltip, not page text`, /can.t be added up/i.test((await page.locator('[data-testid="bottleneck"] .info-i').getAttribute('title')) ?? '') && !/can.t be added up/i.test(await text('[data-testid="bottleneck"]')));
  const probs = await page.locator('[data-testid="problem-row"] .ar-title').allInnerTexts();
  check(`[${label}] diagnose: ONE problems list, max 5 visible, titles ≤ 60 chars, a severity dot each, 1 button + ⋯ each`, probs.length > 0 && probs.length <= 5 && probs.every(t => t.length <= 60)
    && (await page.locator('[data-testid="problem-row"] .dot').count()) === probs.length && (await page.locator('[data-testid="problem-row"] .ar-actions > .btn').count()) === probs.length
    && (await page.locator('[data-testid="problem-menu"]').count()) === probs.length && (await page.locator('main .sev, main [data-testid="flag-row"], main [data-testid="leaks"]').count()) === 0, probs.join(' | '));
  if (label === '2025') check('[2025] diagnose: the show-up flag and the no-show leak are one problem, ranked first', probs[0] === '515 confirmed people didn\'t come' && probs.filter(t => /didn.t come|never came|show-up/i.test(t)).length === 1, probs.join(' | '));
  const topStepName = (await page.locator('[data-testid="top-step"] .sl-name').innerText()).trim();
  check(`[${label}] diagnose: the first problem is at the biggest-win step (list follows the verdict)`, (await page.locator('[data-testid="problem-row"] .dot').first().getAttribute('class')).includes('high'), topStepName);
  check(`[${label}] diagnose: signals = one collapsed line at the bottom`, !(await page.locator('[data-testid="signals"]').isVisible()) && /^(What predicts turning up|No signal predicts|What predicts turning up can)/.test(await text('[data-testid="signals-panel"] > summary')));
  if ((await page.locator('[data-testid="problems-all"]').count())) { await page.click('[data-testid="problems-all"]'); check(`[${label}] diagnose: "Show all N" reveals every problem`, (await page.locator('[data-testid="problem-row"]').count()) > 5); await page.click('[data-testid="problems-all"]'); }
  await openDetails();
  if (exp.untestable) check(`[${label}] diagnose: untestable signals listed in one line`, /not testable/i.test(await text('[data-testid="untestable-signals"]')));
  check(`[${label}] diagnose: signal lifts table`, (await page.locator('[data-testid="signals"] tbody tr').count()) > 0, (await text('[data-testid="signals-panel"]')).slice(0, 300));
  const leakWithPeople = page.locator('[data-testid="problem-list"] .prow').filter({ has: page.locator('[data-testid="problem-menu"]') }).first();
  await leakWithPeople.locator('[data-testid="problem-menu"]').click();
  await leakWithPeople.locator('[data-testid="leak-people"]').click();
  const shown = await leakWithPeople.locator('[data-testid="problem-people"] tbody tr').count();
  check(`[${label}] diagnose: ⋯ → Show people lists the affected people, paged (≤ 20 per page)`, shown > 0 && shown <= 20, String(shown));
  await leakWithPeople.locator('[data-testid="problem-menu"]').click();
  await leakWithPeople.locator('[data-testid="problem-details"]').click();
  check(`[${label}] diagnose: ⋯ → Details shows the why and the suggested action`, /Suggested action/.test(await leakWithPeople.locator('[data-testid="problem-detail"]').innerText()));
  const asOf = await page.locator('[data-testid="asof"]').inputValue();
  const plus7 = new Date(Date.parse(asOf + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10);
  await leakWithPeople.locator('[data-testid="problem-task"]').click();
  await page.waitForSelector('[data-testid="task-form"]');
  const title = await page.locator('[data-testid="task-title"]').inputValue();
  check(`[${label}] diagnose: Create task pre-fills owner, campaign, KPI and deadline = as-of + 7`,
    (await page.locator('[data-testid="task-owner"]').inputValue()).length > 0 && (await page.locator('[data-testid="task-due"]').inputValue()) === plus7
    && (await page.locator('[data-testid="task-kpi"]').inputValue()).length > 0 && title.length > 0, `${title} / due ${await page.locator('[data-testid="task-due"]').inputValue()}`);
  await page.click('[data-testid="task-save"]');
  await page.waitForSelector('[data-testid="task-created"]');
  await go('manage/tasks', '[data-testid="tasks-table"]');
  // a Sample task for the same leak can share the title, so look for the user-created one
  const rows = page.locator('[data-testid="task-row"][data-by="user"]', { hasText: title });
  check(`[${label}] diagnose → task appears in Manage, created_by user`, (await rows.count()) === 1, String(await rows.count()));
  await checkTaskList(label, title);
}

/** Manage → Tasks under the budget: one line per task; the drawer opens, edits persist; the status circle cycles and persists */
async function checkTaskList(label, title) {
  const row = () => page.locator('[data-testid="task-row"][data-by="user"]', { hasText: title }).first();
  const r = row();
  const lines = await r.evaluate(e => ({ h: e.getBoundingClientRect().height, buttons: e.querySelectorAll('.lr > .btn, .lr > button').length, badges: e.querySelectorAll('.badge').length }));
  check(`[${label}] tasks: one line per task (title + campaign), status circle, due, avatar, ⋯ — no badges, no inline Edit/Delete`, lines.h <= 64 && lines.badges === 0 && (await r.locator('[data-testid="status-circle"]').count()) === 1
    && (await r.locator('.avatar').count()) === 1 && (await r.locator('[data-testid="task-menu"]').count()) === 1, JSON.stringify(lines));
  check(`[${label}] tasks: grouped by status with counts; filters All · Overdue · Due soon · Mine`, (await page.locator('[data-testid^="group-"]').count()) === 3 && (await page.locator('[data-testid^="filter-"]').count()) === 4
    && /Deadlines are judged against/.test((await page.locator('[data-testid="filter-overdue"]').getAttribute('title')) ?? ''));
  await r.click();
  await page.waitForSelector('[data-testid="task-drawer"]');
  check(`[${label}] tasks: clicking a row opens the drawer with fields, evidence and history`, (await page.locator('[data-testid="task-drawer"] [data-testid="d-status"]').count()) === 1
    && (await page.locator('[data-testid="task-drawer"] [data-testid="task-evidence"]').count()) === 1 && (await page.locator('[data-testid="d-history"] li').count()) >= 1);
  check(`[${label}] tasks: a task created from a problem stores its KPI baseline (people in that problem) and shows baseline → now`, /\d/.test(await text('[data-testid="kpi-baseline"]')) && (await text('[data-testid="kpi-baseline"]')) === (await text('[data-testid="kpi-now"]')),
    `${await text('[data-testid="kpi-baseline"]')} → ${await text('[data-testid="kpi-now"]')}`);
  const newTitle = `${title} (edited)`;
  await page.fill('[data-testid="drawer-title"]', newTitle);
  await page.locator('[data-testid="drawer-title"]').press('Enter');
  await page.selectOption('[data-testid="d-priority"]', 'P0');
  await page.click('[data-testid="drawer-close"]');
  await page.waitForTimeout(300);
  const edited = page.locator('[data-testid="task-row"][data-by="user"]', { hasText: newTitle });
  check(`[${label}] tasks: edits made in the drawer show in the list (title, urgent dot)`, (await edited.count()) === 1 && (await edited.locator('.urgent-dot').count()) === 1);
  await edited.locator('[data-testid="status-circle"]').click();
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForSelector('[data-testid="tasks-table"]');
  const after = page.locator('[data-testid="task-row"][data-by="user"]', { hasText: newTitle });
  check(`[${label}] tasks: status circle cycles to Doing and it persists after a reload; the history records it`, (await after.getAttribute('data-status')) === 'doing');
  await after.click();
  await page.waitForSelector('[data-testid="task-drawer"]');
  check(`[${label}] tasks: the drawer history shows the status change`, /Status: todo → doing/.test(await text('[data-testid="d-history"]')), await text('[data-testid="d-history"]'));
  await page.click('[data-testid="drawer-close"]');
}

await page.goto(`${BASE}/#/overview`);
await page.waitForSelector('[data-testid="kpi-visitors"]');
check('original dataset loads; badge + offline save status', (await badge()).includes('Original dataset') && (await text('[data-testid="save-status"]')).includes('Offline (this browser only)'));
check('as-of range comes from the data', (await page.locator('[data-testid="asof"]').getAttribute('max')) === '2025-04-20');
check('copilot panel is closed by default; one "Ask Copilot" button and a Data menu in the top bar', (await page.locator('[data-testid="copilot"]').getAttribute('class')).includes('closed') && (await text('[data-testid="copilot-toggle"]')) === 'Ask Copilot' && (await page.locator('[data-testid="data-menu"]').count()) === 1 && (await page.locator('[data-testid="download-xlsx"]').count()) === 0);

// ---- copilot without a server key: honest "not configured", input disabled, no answers
await openCopilot();
await page.waitForSelector('[data-testid="copilot-not-configured"]');
check('copilot: without a server key it says "Copilot not configured" and gives no answers', (await page.locator('[data-testid="copilot-input"]').isDisabled()) && (await page.locator('[data-testid="turn"]').count()) === 0);
await shot('11-copilot-not-configured.png');
await installFakeModel();
await page.reload();
await page.waitForSelector('[data-testid="kpi-visitors"]');


await checkScreens('2025', { visitors: 2050, registrations: 2800, identified: 3500, identifiedAfter: 125, untestable: true, phase: 'After the fest', targetVersion: lastTarget25.target_version,
  admitted: 1925, awc: 0, awr: 0, walkIns: 125, versions: 2, campaigns: campaigns25.length, unmapped: null });
await go('overview', '[data-testid="kpi-visitors"]');
await alignAudit('2025');
await go('overview', '[data-testid="kpi-visitors"]');
await closeDetails();
await shot('01-overview-2025.png', true);
await go('channels', '[data-testid="channels-table"]');
await page.locator('[data-testid="channels-table"] tbody tr[data-testid^="row-"]').first().click();
await shot('02-channels-2025.png', true);
await go('diagnose', '[data-testid="bottleneck"]');
await closeDetails();
await shot('02b-diagnose-2025.png', true);

// ---- replay history: pre-event has no visitors and a projected basis
await go('overview', '[data-testid="kpi-visitors"]');
await page.getByRole('button', { name: 'Before the fest' }).click();
await page.waitForFunction(() => document.querySelector('[data-testid="phase"]')?.textContent === 'Before the fest');
await openDetails();
check('as-of replay: pre-event shows 0 visitors and a projected basis', (await kpi('kpi-visitors')) === 0 && (await text('[data-testid="projection"]')).includes('projected'));
check('as-of replay: pre-event visitors card shows projected vs goal (assumption)', /^Projected [\d,]+.* · goal [\d,]+/.test(await text('[data-testid="visitors-projected"]')) && (await page.locator('[data-testid="visitors-projected"] .mk-assumption').count()) === 1);
check('as-of replay: stages after confirmed say "not yet — event starts"', ((await text('[data-testid="funnel"]')).match(/not yet — event starts/g) ?? []).length === 2);
await go('diagnose', '[data-testid="bottleneck"]');
check('as-of replay: before the fest only the 2 pre-fest steps are ranked; the others say "not yet"', (await page.locator('[data-testid="bottleneck"] .step').count()) === 2 && (await page.locator('[data-testid="step-pending"]').count()) === 2 && ((await text('[data-testid="bottleneck"] tbody')).match(/not yet/g) ?? []).length === 2, await text('[data-testid="bottleneck"]'));
await go('overview', '[data-testid="kpi-visitors"]');
check('as-of replay: before the fest the actions card is "Do this week"', /^(Do this week|Nothing to act on this week)/.test(await text('[data-testid="actions-card"] h3')), await text('[data-testid="actions-card"] h3'));
await closeDetails();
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
await checkScreens('2026', { visitors: E26.visitors, registrations: E26.registrations, identified: E26.by_deadline.identified_before, identifiedAfter: E26.by_deadline.identified_after_walk_ins, phase: 'After the fest', targetVersion: E26.target_version,
  admitted: E26.funnel.admitted, awc: E26.side.attended_without_confirming, awr: E26.side.attended_without_registering, walkIns: E26.side.walk_ins,
  versions: 3, campaigns: Object.keys(E26.per_campaign).length, zeroSpendId: Object.entries(E26.per_campaign).find(([, v]) => v.spend === 0)?.[0], unmapped: 'radio' });
await shot('05-channels-personas-2026.png', true);
await alignAudit('2026');
await go('settings', '[data-testid="settings-page"]');
check('settings: elasticity and persona mapping are collapsed by default (in Advanced)', !(await page.locator('[data-testid="settings-personas"]').isVisible()) && !(await page.locator('[data-testid="settings-advanced"]').evaluate(e => e.open)));
check('settings: clutter budget — one line under the title, 5 visible rows, no "A" badges, no save bar until something changes', (await page.locator('.settings-page > .set-section .set-row:visible').count()) === 5
  && (await page.locator('[data-testid="settings-page"] .mk-assumption').count()) === 0 && (await page.locator('[data-testid="settings-bar"]').count()) === 0
  && (await text('.settings-lede')) === 'These are estimates and rules, not data. Changes apply to every screen and the Copilot.');
await page.fill('[data-testid="set-expectedShowRate"]', '150');
check('settings: validation shows inline under the control, in plain words; the save bar appears', (await text('[data-testid="err-expectedShowRate"]')) === 'Must be between 0% and 100%.' && (await page.locator('[data-testid="settings-bar"]').count()) === 1);
await page.click('[data-testid="settings-discard"]');
check('settings: Discard hides the bar again', (await page.locator('[data-testid="settings-bar"]').count()) === 0);
await openDetails();
await page.click('[data-testid="persona-0-radio"]');
await page.click('[data-testid="settings-save"]');
await page.waitForSelector('[data-testid="settings-msg"]');
await go('channels', '[data-testid="channels-table"]');
await page.click('[data-testid="view-personas"]');
const namesAfter = (await page.locator('[data-testid="persona-table"] tbody td:first-child b').allInnerTexts()).map(x => x.trim());
check('[2026] settings: mapping the new radio channel to a persona removes "Unmapped" (no code change)', !namesAfter.includes('Unmapped'), namesAfter.join(','));
await go('settings', '[data-testid="settings-page"]');
await openDetails();
await page.click('[data-testid="settings-reset"]');
await go('channels', '[data-testid="channels-table"]');
await page.click('[data-testid="view-personas"]');
check('[2026] settings: Reset to defaults brings "Unmapped" back', (await page.locator('[data-testid="persona-table"] tbody td:first-child b').allInnerTexts()).map(x => x.trim()).includes('Unmapped'));
await go('overview', '[data-testid="kpi-visitors"]');
await closeDetails();
await shot('06-overview-2026.png', true);
await go('diagnose', '[data-testid="bottleneck"]');
await closeDetails();
await shot('06b-diagnose-2026.png', true);
await openCopilot();
await copilotReady();
const t26 = await ask(SHOWUP_Q);
const a26 = await t26.innerText();
check('[2026] copilot: the header shows an "Uploaded data" chip (never per message)', (await page.locator('[data-testid="copilot-upload-chip"]').count()) === 1 && !/Uploaded:/.test(await t26.innerText()));
check('[2026] copilot: grounded answer about the uploaded data (no 2025 names)', (await t26.locator('[data-testid="grounded"]').count()) === 1 && !/Paid Social|Creator Partners|Campus Ambassadors|Student Referrals|College Partnerships/.test(a26), a26.split('\n')[1]);


await page.reload();
await go('overview', '[data-testid="kpi-visitors"]');
check('uploaded dataset survives a reload (IndexedDB)', (await badge()).includes('Uploaded') && (await kpi('kpi-visitors')) === E26.visitors);
await resetOriginal();
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Original dataset'));
check('Reset to original restores 2,050', (await kpi('kpi-visitors')) === 2050);
await go('manage/tasks', '[data-testid="tasks-table"]');
check('Manage: the You picker sits above the tabs and lists the people', (await page.locator('.page-head [data-testid="me-picker"] option').count()) > 1);
check('Reset to original also resets the workspace (tasks people created are gone, Sample tasks back)', (await page.locator('[data-testid="task-row"][data-by="user"]').count()) === 0 && (await page.locator('[data-testid="task-row"][data-by="seed"]').count()) > 0 && !(await badge()).includes('edit'));
await go('overview', '[data-testid="kpi-visitors"]');

// ---- data edits: cancel a confirmed registration, remove that visitor's only admission
await openEditor('status');
await page.fill('[data-testid="status-search"]', target.registration_id);
await page.selectOption('[data-testid="status-new"]', 'cancelled');
await page.click('[data-testid="status-apply"]');
await page.click('[data-testid="edit-kind-checkins"]');
await page.fill('[data-testid="checkin-search"]', target.person_id);
await page.locator('[data-testid="edit-checkins"] [data-testid="checkin-delete"]').first().click();
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('2 edits'));
await page.click('[data-testid="drawer-close"]');
check('edit log records both edits, one line each (what changed; before → after muted; Undo in ⋯)', (await page.locator('[data-testid="edit-row"]').count()) === 2 && (await page.locator('[data-testid="edit-row"] [data-testid="edit-menu"]').count()) === 2
  && /→/.test(await text('[data-testid="edit-row"] .ls')));
await shot('07-manage-data-edits.png');
await go('overview', '[data-testid="kpi-visitors"]');
const sideAfter = await sideNumbers();
check('cancel moves the person from admitted to "attended without confirming"; removing the admission lowers visitors', sideAfter[0] === 1924 && (await kpi('kpi-visitors')) === 2049, sideAfter.join(','));
await page.reload();
await page.waitForSelector('[data-testid="kpi-visitors"]');
check('edits survive a reload', (await kpi('kpi-visitors')) === 2049 && (await badge()).includes('2 edits'));

// ---- tasks
await page.reload();
await page.waitForSelector('[data-testid="kpi-visitors"]');
await page.waitForTimeout(1500);
check('opening the app writes nothing and never shows "Saving…"', (await page.evaluate(() => window.__docWrites)) === 0 && !(await text('[data-testid="save-status"]')).includes('Saving'), String(await page.evaluate(() => window.__docWrites)));
await go('manage/tasks', '[data-testid="tasks-table"]');
check('sample tasks: ONE banner with "Clear samples", a tooltip on each sample row, no per-row Sample badge', (await page.locator('[data-testid="samples-banner"]').count()) === 1 && (await page.locator('[data-testid="clear-samples"]').count()) === 1
  && (await page.locator('[data-testid="task-row"][data-sample="1"]').count()) > 0 && (await page.locator('[data-testid="tasks-table"] .badge').count()) === 0);
check('sample task titles are plain actions (≤ 60 characters), not leak names', (await page.locator('[data-testid="task-row"][data-sample="1"] [data-testid="task-title-text"]').allInnerTexts()).every(t => t.length <= 60 && !/ — /.test(t)),
  (await page.locator('[data-testid="task-row"][data-sample="1"] [data-testid="task-title-text"]').allInnerTexts()).join(' | '));
await page.click('[data-testid="new-task"]');
await page.locator('[data-testid="task-form"] input').first().fill('Browser-check task');
await page.click('[data-testid="task-save"]');
await page.waitForTimeout(800);
check('one real change (a new task) = exactly one write', (await page.evaluate(() => window.__docWrites)) === 1, String(await page.evaluate(() => window.__docWrites)));
await page.reload();
await page.waitForSelector('[data-testid="tasks-table"]');
check('a new task survives a reload', (await text('[data-testid="tasks-table"]')).includes('Browser-check task'));
await shot('08-manage-tasks.png');
await go('manage/campaigns', '[data-testid="campaigns-table"]');
check('manage: campaigns list = one line per campaign; the drawer holds the fields', (await page.locator('[data-testid="campaign-row"]').count()) === campaigns25.length);
await page.locator('[data-testid="campaign-row"]').first().click();
check('manage: campaign drawer opens with owner (data) and plan fields', (await page.locator('[data-testid="campaign-drawer"] [data-testid="c-owner"]').count()) === 1 && (await page.locator('[data-testid="campaign-drawer"] [data-testid="c-status"]').count()) === 1);
await page.click('[data-testid="drawer-close"]');
await shot('08b-manage-campaigns.png');

await go('manage/edits', '[data-testid="reset-edits"]');
await page.click('[data-testid="reset-edits"]');
await go('overview', '[data-testid="kpi-visitors"]');
check('Reset all edits restores 2,050', (await kpi('kpi-visitors')) === 2050);

// ---- Settings: a stricter STOP rule changes decisions; reset restores them
const stops = async () => { await go('channels', '[data-testid="channels-table"]'); return (await page.locator('[data-testid="decision"]', { hasText: 'Stop' }).count()); };
const stopsBefore = await stops();
await go('settings', '[data-testid="settings-page"]');
await page.fill('[data-testid="set-thresholds.stopCostRatio"]', '1.5');
await page.click('[data-testid="settings-save"]');
await page.waitForSelector('[data-testid="settings-msg"]');
await closeDetails();
await shot('09-settings.png', true);
const stopsAfter = await stops();
check('settings: lowering the Stop cost ratio adds Stop decisions', stopsAfter > stopsBefore, `${stopsBefore} → ${stopsAfter}`);
await page.reload();
check('settings: survive a reload', (await stops()) === stopsAfter);
await go('settings', '[data-testid="settings-page"]');
await openDetails();
await page.click('[data-testid="settings-reset"]');
check('settings: Reset to defaults restores the decisions', (await stops()) === stopsBefore);

// ---- venue capacity (assumption, empty by default): set it → projection and waitlist leak use it; clear → gone
check('capacity not set: the waitlist problem says capacity is not in the data', (await problemDetail('leak:waitlist_stuck')).includes('not in the source data'));
await go('settings', '[data-testid="settings-page"]');
await page.fill('[data-testid="set-venueCapacityPerDay"]', '400');
await page.click('[data-testid="settings-save"]');
await page.waitForSelector('[data-testid="settings-msg"]');
await go('overview', '[data-testid="kpi-visitors"]');
await openDetails();
check('capacity set: the projection panel states the capacity check (assumption)', (await text('[data-testid="projection"]')).includes('Venue capacity 400/day'));
check('capacity set: the waitlist problem says whether it binds on the peak day', /capacity (binds|does not bind) on the actual peak day/.test(await problemDetail('leak:waitlist_stuck')));
await go('settings', '[data-testid="settings-page"]');
await openDetails();
await page.click('[data-testid="settings-reset"]');

// ---- Apply decisions (plan only): Fix a campaign from its decision pill, see it in the plan and the log, then Undo.
// (With the deck's show-up definition no 2025 campaign meets the Stop rule; Stop is covered by the unit tests.)
await go('manage/tasks', '[data-testid="tasks-table"]');
const tasksBeforeApply = await page.locator('[data-testid="task-row"]').count();
await go('channels', '[data-testid="channels-table"]');
const fixPill = page.locator('[data-testid="decision"]', { hasText: 'Fix' }).first();
const stopName = (await fixPill.locator('xpath=ancestor::tr').locator('td b').first().innerText()).trim();
const visitorsBeforeApply = await (async () => { await go('overview', '[data-testid="kpi-visitors"]'); return kpi('kpi-visitors'); })();
await go('channels', '[data-testid="channels-table"]');
await page.locator('[data-testid="decision"]', { hasText: 'Fix' }).first().click();
await page.waitForSelector('[data-testid="apply-sheet"]');
check('apply: the decision pill opens a confirm sheet that says what changes (plan only)', /fixing/.test(await text('[data-testid="apply-preview"]')) && /never changed/.test(await text('[data-testid="apply-preview"]')));
await shot('19-apply-stop.png');
await page.click('[data-testid="apply-confirm"]');
await page.waitForSelector('[data-testid="apply-done"]');
await page.click('[data-testid="table-plan"]');
check('channels plan view: a 2026 base / stretch column from the plan file next to spend', (await page.locator('[data-testid="plan-table"] [data-testid="plan-2026"]').count()) === (await page.locator('[data-testid="plan-table"] tbody tr').count()) - 1);
const planRow = page.locator('[data-testid="plan-table"] tbody tr', { hasText: stopName });
check('apply: the Plan view shows the campaign as fixing; Unallocated is shown', (await planRow.innerText()).includes('fixing') && (await page.locator('[data-testid="plan-unallocated"]').count()) === 1);
await go('overview', '[data-testid="kpi-visitors"]');
check('apply: the data is not changed (visitors identical, no data edit)', (await kpi('kpi-visitors')) === visitorsBeforeApply && !(await badge()).includes('edit'));
await go('manage/decisions', '[data-testid="decision-log"]');
const decRow = page.locator('[data-testid="decision-row"]', { hasText: stopName });
check('apply: the Decision log lists it with "result so far"', (await decRow.count()) === 1 && /→/.test(await decRow.locator('[data-testid="decision-result"]').innerText()));
await go('manage/tasks', '[data-testid="tasks-table"]');
const tasksAfterApply = await page.locator('[data-testid="task-row"]').count();
check('apply: Fix created follow-up tasks', tasksAfterApply > tasksBeforeApply, `${tasksBeforeApply} → ${tasksAfterApply}`);
await go('manage/decisions', '[data-testid="decision-log"]');
await page.locator('[data-testid="decision-row"]', { hasText: stopName }).locator('[data-testid="decision-menu"]').click();
await page.click('[data-testid="decision-undo"]');
await page.waitForTimeout(300);
await go('channels', '[data-testid="channels-table"]');
await page.click('[data-testid="table-plan"]');
const planAfter = await page.locator('[data-testid="plan-table"] tbody tr', { hasText: stopName }).innerText();
await go('manage/tasks', '[data-testid="tasks-table"]');
check('apply: Undo restores the plan (no longer fixing) and removes the untouched tasks', !planAfter.includes('fixing') && (await page.locator('[data-testid="task-row"]').count()) === tasksBeforeApply, planAfter);

// ---- The five 2026 bets (plan): live + manual indicators, flags from the plan rules, Create task, Not doing, funding
await go('manage/bets', '[data-testid="plan-bets"]');
check('plan bets: five bets from the plan file, labelled "Plan (Part 1)", funded totals from the plan', (await page.locator('[data-testid="plan-bet"]').count()) === 5
  && (await page.locator('[data-testid="plan-bets"] [data-testid="plan-badge"]').count()) >= 1 && /^2026 bets: ₹20,500 funded$/.test((await text('[data-testid="bets-funding"]')).trim()) && /8\.1 of ~10 owner-weeks · 1\.9 in reserve/.test((await page.locator('[data-testid="bets-funding"]').getAttribute('title')) ?? ''), await text('[data-testid="bets-funding"]'));
check('plan bets: no placeholder drafts any more (the plan replaced them)', (await page.locator('[data-testid="bet-card"][data-sample="1"]').count()) === 0);
await page.locator('[data-testid="plan-bet"]').nth(1).click();
await page.waitForSelector('[data-testid="plan-bet-drawer"]');
const inds = page.locator('[data-testid="plan-bet-drawer"] [data-testid="indicator"]');
check('plan bets: bet 2 has a live show-up value and manual indicators "entered by owner"', /\d+(\.\d)?%/.test(await inds.first().locator('[data-testid="indicator-value"]').innerText()) && /entered by owner/.test(await inds.nth(1).innerText()), await inds.first().innerText());
await inds.nth(1).locator('[data-testid="indicator-input"]').fill('42');
await inds.nth(1).locator('[data-testid="indicator-save"]').click();
await page.waitForTimeout(300);
check('plan bets: a manual weekly value is stored with who and when', (await inds.nth(1).locator('[data-testid="indicator-value"]').innerText()) === '42.0%' && /Entered by .+, \d{4}-\d{2}-\d{2}/.test(await inds.nth(1).locator('[data-testid="indicator-entered"]').innerText()), await inds.nth(1).innerText());
check('plan bets: no rules yet → "Rule pending", no Create task offered', /Rule pending/.test(await inds.first().innerText()) && (await page.locator('[data-testid="indicator-task"]').count()) === 0);
await page.click('[data-testid="drawer-close"]');
// a plan rule (edited in the app) turns bet 1's ratio red → Create task (owner = bet owner, KPI = that indicator, due as-of + 7)
await go('settings', '[data-testid="settings-page"]');
await page.click('[data-testid="details-settings-advanced"]');
await page.click('[data-testid="plan-edit"]');
const planJson = JSON.parse(await page.locator('[data-testid="plan-json"]').inputValue());
planJson.bets[0].owner = 'APM';
planJson.bets[0].indicators[0].rules = { scale: { op: '<=', value: 1.5 }, change: { op: '>', value: 1.5 }, stop: { op: '>=', value: 2.5, action: 'Move paid money to peer channels' } };
await page.fill('[data-testid="plan-json"]', JSON.stringify(planJson, null, 2));
await page.click('[data-testid="plan-save"]');
await go('manage/bets', '[data-testid="plan-bets"]');
check('plan bets: after the plan edit, bet 1 shows a red flag in its row', (await page.locator('[data-testid="plan-bet"]').first().getAttribute('data-flag')) === 'red');
await page.locator('[data-testid="plan-bet"]').first().click();
await page.waitForSelector('[data-testid="plan-bet-drawer"]');
check('plan bets: the red indicator states the rule and the action', /Stop — Stop if ≥ 2\.5×\. Move paid money to peer channels/.test(await page.locator('[data-testid="indicator"]').first().innerText()), await page.locator('[data-testid="indicator"]').first().innerText());
await page.locator('[data-testid="indicator-task"]').first().click();
await page.click('[data-testid="drawer-close"]');
await go('manage/tasks', '[data-testid="tasks-table"]');
await page.locator('[data-testid="task-row"]', { hasText: 'Move paid money to peer channels' }).first().click();
await page.waitForSelector('[data-testid="task-drawer"]');
check('plan bets: the task has owner APM, category bet 1, the indicator as KPI and a deadline 7 days after the as-of date',
  (await page.locator('[data-testid="d-owner"]').inputValue()) === 'APM' && (await page.locator('[data-testid="d-category"]').inputValue()) === 'bet1'
  && (await page.locator('[data-testid="d-kpi-metric"]').inputValue()) === 'ind:b1-ratio' && (await page.locator('[data-testid="d-due"]').inputValue()) === '2025-04-27' && (await page.locator('[data-testid="kpi-progress"]').count()) === 1);
await page.click('[data-testid="drawer-close"]');
check('plan bets: bets are task categories (filter)', (await page.locator('[data-testid="category-filter"] option').allInnerTexts()).some(o => /Bet 1/.test(o)));
await go('settings', '[data-testid="settings-page"]');
await page.click('[data-testid="details-settings-advanced"]');
await page.click('[data-testid="plan-edit"]');
await page.click('[data-testid="plan-reset"]');
await go('manage/bets', '[data-testid="plan-bets"]');
check('plan: "Reset to the plan file" restores the shipped plan (bet 1 no longer red)', (await page.locator('[data-testid="plan-bet"]').first().getAttribute('data-flag')) !== 'red');
await page.click('[data-testid="details-bets-not-doing"]');
check('plan bets: "Not doing" lists shuttle, refundable deposit, early sign-up nudges, more creator money', /Shuttle[\s\S]*Refundable deposit[\s\S]*Early sign-up nudges[\s\S]*More creator money/.test(await text('[data-testid="not-doing"]')));
// ---- team experiments (beyond the plan): a new running bet shows its live KPI and a suggestion
await page.click('[data-testid="new-bet"]');
await page.fill('[data-testid="bet-name"]', 'Browser-check bet');
await page.selectOption('[data-testid="bet-kpi"]', 'show_up_rate');
await page.selectOption('[data-testid="bet-form"] select >> nth=0', 'running');
await page.fill('[data-testid="bet-scale"]', '90');
await page.fill('[data-testid="bet-change"]', '70');
await page.fill('[data-testid="bet-stop"]', '50');
await page.click('[data-testid="bet-save"]');
await page.locator('[data-testid="bet-card"]', { hasText: 'Browser-check bet' }).click();
const card = page.locator('[data-testid="bet-drawer"]');
await card.waitFor();
check('bets: running bet shows the KPI value from the engine (in its drawer)', /\d+(\.\d)?%/.test(await card.locator('[data-testid="bet-kpi-now"]').innerText()), await card.locator('[data-testid="bet-kpi-now"]').innerText());
check('bets: running bet shows a suggested status', /Suggested: (scale|change|stop|keep running)/.test(await card.locator('[data-testid="bet-suggestion"]').innerText()), await card.locator('[data-testid="bet-suggestion"]').innerText());
await shot('10-manage-bets.png');
await page.click('[data-testid="drawer-close"]');
// Part 1 hand-off: import bets from the template → preview → the placeholder drafts are replaced, the team's bet kept
await page.setInputFiles('[data-testid="import-bets-input"]', path.join(here, '../../docs/bets-template.csv'));
await page.waitForSelector('[data-testid="import-drawer"]');
check('bets import: the template previews with no errors', (await page.locator('[data-testid="import-preview"] tbody tr').count()) === 1 && (await page.locator('[data-testid="import-errors"]').count()) === 0);
await page.click('[data-testid="import-confirm"]');
await page.waitForTimeout(300);
const betNames = await page.locator('[data-testid="bet-card"] .lt').allInnerTexts();
check('bets import: adds the imported bet, keeps the team\'s own bet', betNames.some(n => /Personal reminder/.test(n)) && betNames.some(n => /Browser-check bet/.test(n)) && (await page.locator('[data-testid="bet-card"][data-sample="1"]').count()) === 0, betNames.join(' | '));
const badCsv = path.join(os.tmpdir(), 'bad-bets.csv');
(await import('node:fs')).writeFileSync(badCsv, 'name,kpi\nX,nope');
await page.setInputFiles('[data-testid="import-bets-input"]', badCsv);
await page.waitForSelector('[data-testid="import-drawer"]');
check('bets import: a wrong file gets one clear message and cannot be confirmed', /Missing columns/.test(await text('[data-testid="import-error"]')) && (await page.locator('[data-testid="import-confirm"]').isDisabled()));
await page.click('[data-testid="drawer-close"]');

// ---- model overload (the live 503): "busy — retrying…", then a friendly message + Retry; raw JSON only in show working
await go('overview', '[data-testid="kpi-visitors"]');
await openCopilot();
await copilotReady();
fakeBusy = 2; // the first request and the client's one retry both come back busy
await page.fill('[data-testid="copilot-input"]', 'How many verified visitors did we get?');
await page.click('[data-testid="copilot-send"]');
await page.waitForSelector('[data-testid="copilot-progress"]:has-text("Thinking")', { timeout: 10000 });
check('busy model: the panel shows one "Thinking…" indicator while the client retries', (await page.locator('[data-testid="copilot-progress"] .dots').count()) === 1);
await page.waitForSelector('[data-testid="turn-error"]', { timeout: 15000 });
const busyTurn = page.locator('[data-testid="turn"]').last();
const busyMsg = await busyTurn.locator('[data-testid="turn-error"]').innerText();
check('busy model: friendly message, no raw JSON, with a Retry button', busyMsg.includes('The AI model is busy right now. Try again in a minute. (Your data and dashboard are unaffected.)') && !/[{}]|UNAVAILABLE/.test(busyMsg) && (await busyTurn.locator('[data-testid="turn-retry"]').count()) === 1, busyMsg.split('\n')[0]);
await workingText(busyTurn);
check('busy model: the raw error is kept under "Sources"', /high demand/.test(await busyTurn.locator('[data-testid="error-detail"]').innerText()));
const turnsBeforeRetry = await page.locator('[data-testid="turn"]').count();
await busyTurn.locator('[data-testid="turn-retry"]').click();
await page.waitForFunction(() => !document.querySelector('[data-testid="copilot-progress"]') && !!document.querySelector('[data-testid="turn"]:last-child [data-testid="grounded"]'), null, { timeout: 15000 });
const retried = page.locator('[data-testid="turn"]').last();
check('busy model: Retry resends the same question and replaces the failed turn', (await page.locator('[data-testid="turn"]').count()) === turnsBeforeRetry && (await retried.locator('[data-testid="grounded"]').count()) === 1);
await workingText(retried);
check('copilot: "Sources" shows the tools in plain words and which model replied', (await retried.locator('[data-testid="model-line"]').innerText()).includes('scripted-fake') && /Overview figures/.test(await retried.locator('[data-testid="sources"]').innerText()));
check('copilot: "✓ Numbers checked" badge with the plain tooltip', (await retried.locator('[data-testid="grounded"]').innerText()).includes('Numbers checked') && /matches the dashboard/.test(await retried.locator('[data-testid="grounded"]').getAttribute('title')));
const bub = await retried.locator('.bubble-user').boundingBox(), chatBox = await page.locator('[data-testid="copilot"] .chat').boundingBox();
check('copilot: your question is a right-aligned bubble; no per-message dataset line; header "Copilot · data up to"', bub.x + bub.width > chatBox.x + chatBox.width - 40 && bub.width < chatBox.width * 0.85
  && !/Original dataset, as of/.test(await retried.innerText()) && /Copilot\s*· data up to \d{4}-\d{2}-\d{2}/.test(await page.locator('[data-testid="copilot"] header h3').innerText()));
check('copilot: starter chips hidden after the first question, behind "Suggested questions"', (await page.locator('[data-testid="starter"]').count()) === 0 && (await page.locator('[data-testid="show-starters"]').count()) === 1);
await shot('14-copilot-busy-retry.png');
await page.click('[data-testid="new-chat"]');

// ---- M5 demo workflow (docs/DEMO.md) with the scripted model
check('copilot: "New chat" empties the thread; up to 4 starter chips generated from the diagnosis', (await page.locator('[data-testid="turn"]').count()) === 0 && (await page.locator('[data-testid="starter"]').count()) >= 3 && (await page.locator('[data-testid="starter"]').count()) <= 4);
const t1 = await ask(SHOWUP_Q);
const a1 = await t1.innerText();
const worstName = (/^(.+?) has the weakest show-up/m.exec(await t1.locator('.answer').innerText()) ?? [])[1];
const s1 = showUpIn(a1);
check('demo 1: diagnosis is grounded and separates "From the data" from "Assumption"', (await t1.locator('[data-testid="grounded"]').count()) === 1 && a1.includes('From the data:') && a1.includes('Assumption:') && !!worstName && s1 > 0, `${worstName} ${s1}%`);
check('demo 1: show working lists the tool calls', /get_campaigns/.test(await workingText(t1)));
const t2 = await ask('Turn that into a task for the campaign owner, due in a week.');
await t2.locator('[data-testid="proposal-card"]').waitFor();
const proposedTitle = await t2.locator('[data-testid="proposal-title"]').innerText();
check('demo 2: the proposal is a compact card in the thread (title, owner, deadline, KPI; Confirm / Edit / Dismiss)', (await t2.locator('[data-testid="proposal-card"] dl.pfields dt').count()) >= 3 && (await t2.locator('[data-testid="proposal-yes"]').innerText()) === 'Confirm' && (await t2.locator('[data-testid="proposal-edit"]').count()) === 1 && (await t2.locator('[data-testid="proposal-no"]').innerText()) === 'Dismiss');
check('demo 2: a task is PROPOSED (card) and the answer says nothing is created yet', (await t2.innerText()).includes('nothing has been created'));
await go('manage/tasks', '[data-testid="tasks-table"]');
check('demo 2: before Yes, the task does not exist', (await page.locator('[data-testid="task-row"]', { hasText: proposedTitle }).count()) === 0);
await page.locator('[data-testid="proposal-yes"]').last().click();
await page.waitForSelector('[data-testid="proposal-done"]');
const aiRow = page.locator('[data-testid="task-row"][data-by="ai"]', { hasText: proposedTitle });
check('demo 2: after Yes, the task is in Manage with created_by ai', (await aiRow.count()) === 1, proposedTitle);
await shot('12-copilot-task-confirmed.png');

// data edit: remove the admissions of up to 3 confirmed registrants of that campaign (each with exactly one admission)
const worstId = campaigns25.find(c => c.campaign_name === worstName)?.campaign_id;
const victims = rows('registrations').filter(r => r.campaign_id === worstId && latest.get(r.registration_id) === 'confirmed' && adm.get(r.person_id)?.size === 1).slice(0, 3);
await openEditor('checkins');
for (const v of victims) {
  await page.fill('[data-testid="checkin-search"]', v.person_id);
  await page.locator('[data-testid="edit-checkins"] tbody tr', { hasText: 'admitted' }).locator('[data-testid="checkin-delete"]').first().click();
}
await page.click('[data-testid="drawer-close"]');
check('demo 3: the data edits are logged', (await page.locator('[data-testid="edit-row"]').count()) === victims.length && victims.length > 0, String(victims.length));
// closing the loop: the copilot task's live KPI (turn-up at that campaign) had its baseline stored at Confirm; the data
// edits above lower it, so "now" moves and the summary strip still counts the KPI
await go('manage/tasks', '[data-testid="tasks-table"]');
await page.locator('[data-testid="task-row"][data-by="ai"]', { hasText: proposedTitle }).click();
await page.waitForSelector('[data-testid="kpi-progress"]');
const kBase = await text('[data-testid="kpi-baseline"]'), kNow = await text('[data-testid="kpi-now"]');
check('tasks: a task\'s live KPI shows baseline → now → target, and a data edit moved "now" (baseline unchanged)', kBase !== kNow && /\d/.test(kBase) && /\d/.test(kNow)
  && (await page.locator('[data-testid="kpi-now"].down').count()) === 1, `${kBase} → ${kNow}`);
await shot('18-task-kpi-progress.png');
await page.click('[data-testid="drawer-close"]');
check('tasks: summary strip (KPIs tracked / met / improving) and open tasks per owner', /KPIs tracked\s*\d+/.test(await text('[data-testid="task-summary"]')) && (await page.locator('[data-testid="by-owner"] .owner-chip').count()) >= 1);
await page.click('[data-testid="view-board"]');
check('tasks: Board view = three status columns with the same rows', (await page.locator('[data-testid="task-board"] [data-testid^="col-"]').count()) === 3 && (await page.locator('[data-testid="task-board"] [data-testid="task-row"]').count()) === (await page.locator('[data-testid="task-row"]').count()));
await page.click('[data-testid="view-list"]');
await page.locator('[data-testid="recent-activity"] > summary').click();
check('tasks: Recent activity lists the latest workspace changes', (await page.locator('[data-testid="recent-activity"] li').count()) > 0);
await go('channels', '[data-testid="channels-table"]');
check('channels: campaign rows show an open-task count that links to Manage', (await page.locator('[data-testid="open-tasks"]').count()) > 0);
await go('channels', '[data-testid="channels-table"]');
const channelsShow = num((await page.locator(`[data-testid="row-${worstId}"] td`).nth(4).innerText()).replace(/[DA]\s*$/, ''));
const t3 = await ask(SHOWUP_Q);
const s3 = showUpIn(await t3.innerText());
check('demo 4: the same question now gives a different answer that matches the dashboard', s3 !== s1 && Math.round(s3) === channelsShow && (await t3.locator('[data-testid="grounded"]').count()) === 1, `${s1}% → ${s3}% (Channels ${channelsShow}%)`);
const t4 = await ask('How many of its registrants never came?');
check('demo 5: follow-up uses calculate and is grounded', /calculate/.test(await workingText(t4)) && (await t4.locator('[data-testid="grounded"]').count()) === 1);
const t5 = await ask('Why did students cancel their registrations?');
const a5 = await t5.innerText();
check('demo 6: a question the data cannot answer is admitted (get_schema), no invented reasons', /cannot answer/.test(a5) && /does not contain/.test(a5) && /get_schema/.test(await workingText(t5)), a5.split('\n')[1]);
await shot('13-copilot-demo.png');
await page.reload();
await go('overview', '[data-testid="kpi-visitors"]');
await openCopilot();
check('copilot: the conversation is kept per dataset (5 turns here; the 2026 turn is in its own workspace) and survives a reload', (await page.locator('[data-testid="turn"]').count()) === 5);
// ---- grader loop: Download data (.xlsx) with the edits applied → upload the file → same numbers, no edits needed
await go('overview', '[data-testid="kpi-visitors"]');
const editedVisitors = await kpi('kpi-visitors');
await dataMenu();
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="download-xlsx"]')]);
const dlPath = path.join(os.tmpdir(), 'growth-center-export-check.xlsx');
await dl.saveAs(dlPath);
check('download: file name says how many edits are in it', /-with-\d+-edits?\.xlsx$/.test(dl.suggestedFilename()), dl.suggestedFilename());
await page.setInputFiles('[data-testid="upload-input"]', dlPath);
await page.waitForSelector('[data-testid="upload-dialog"]', { timeout: 30000 });
check('download → re-upload passes validation', (await text('[data-testid="upload-dialog"]')).includes('passed validation'));
await page.click('[data-testid="upload-accept"]');
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Uploaded'));
check('re-uploaded export shows the edited numbers with no edits in its workspace', (await kpi('kpi-visitors')) === editedVisitors && !(await badge()).includes('edit'), `${await kpi('kpi-visitors')} vs ${editedVisitors}`);
await resetOriginal();
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Original dataset'));
check('Reset to original after the round trip: original numbers, no edits', (await kpi('kpi-visitors')) === 2050 && !(await badge()).includes('edit'));


// ---- quota protection: identical question + same data → cached answer (no model call); per-browser limit
await go('overview', '[data-testid="kpi-visitors"]');
await openCopilot();
let chatCalls = 0;
const countCalls = r => { if (r.url().endsWith('/api/chat') && r.method() === 'POST') chatCalls++; };
page.on('request', countCalls);
const n0 = await page.locator('[data-testid="turn"]').count();
await ask(SHOWUP_Q);
const c1 = page.locator('[data-testid="turn"]').nth(n0); // ask() returns a live .last() locator; pin the first answer
const callsFirst = chatCalls;
const c2 = await ask(SHOWUP_Q);
check('cache: the same question on the same data is answered from the cache, marked "(cached answer)", with no model call',
  (await c2.locator('[data-testid="cached"]').count()) === 1 && chatCalls === callsFirst && (await c1.locator('[data-testid="cached"]').count()) === 0, `${callsFirst} → ${chatCalls} calls; c1 cached ${await c1.locator('[data-testid="cached"]').count()}, c2 cached ${await c2.locator('[data-testid="cached"]').count()}`);
page.off('request', countCalls);
await page.evaluate(() => localStorage.setItem('growth-center:copilot-asks', JSON.stringify(Array.from({ length: 6 }, () => Date.now()))));
const turnsBefore = await page.locator('[data-testid="turn"]').count();
await page.fill('[data-testid="copilot-input"]', 'How many walk-ins did we get?');
await page.click('[data-testid="copilot-send"]');
await page.waitForSelector('[data-testid="copilot-limit"]');
check('limit: over 6 questions in 10 minutes → "To save the free AI quota for everyone, wait N s", no turn, question kept',
  /To save the free AI quota for everyone, wait \d+ s/.test(await text('[data-testid="copilot-limit"]')) && (await page.locator('[data-testid="turn"]').count()) === turnsBefore
  && (await page.locator('[data-testid="copilot-input"]').inputValue()) === 'How many walk-ins did we get?');
await page.evaluate(() => localStorage.removeItem('growth-center:copilot-asks'));

// ---- section-aware Ask: every data card's (and some rows') Ask opens the copilot about it — no model call until a pick
let askPosts = [];
const countAsk = r => { if (r.url().endsWith('/api/chat') && r.method() === 'POST') askPosts.push(r.postData() ?? ''); };
page.on('request', countAsk);
const ASK_CARDS = [['overview', '[data-testid="funnel"]', 'overview-funnel'], ['overview', '[data-testid="money-card"]', 'overview-money'], ['overview', '[data-testid="actions-card"]', 'overview-actions'],
  ['channels', '[data-testid="cost-scatter"]', 'channels-chart'], ['channels', '[data-testid="channels-table"]', 'channels-table'], ['channels', '[data-testid="share-chart"]', 'channels-share'], ['channels', '[data-testid="simulator"]', 'channels-simulator'],
  ['diagnose', '[data-testid="bottleneck"]', 'diagnose-steps'], ['diagnose', '[data-testid="problems"]', 'diagnose-problems'], ['diagnose', '[data-testid="signals-panel"]', 'diagnose-signals'],
  ['manage/tasks', '[data-testid="tasks-table"]', 'manage-tasks'], ['manage/campaigns', '[data-testid="campaigns-table"]', 'manage-campaigns'], ['manage/bets', '[data-testid="bets"]', 'manage-bets'], ['manage/edits', '[data-testid="edit-log"]', 'manage-edits']];
const askBad = [];
const chipThen = async (label, want) => {
  await page.waitForSelector('[data-testid="about-chip"]', { timeout: 10000 });
  const chip = await text('[data-testid="about-chip"]');
  const sug = await page.locator('[data-testid="about-suggestion"]').allInnerTexts();
  const focused = await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'copilot-input', null, { timeout: 3000 }).then(() => 'copilot-input', async () => page.evaluate(() => document.activeElement?.getAttribute('data-testid')));
  if (!chip.startsWith('About:') || (want && !chip.includes(want)) || sug.length < 1 || sug.length > 3 || sug.some(q => q.split(/\s+/).length > 15 || /NaN|undefined/.test(q)) || focused !== 'copilot-input') askBad.push(`${label}: chip "${chip}" · ${sug.length} suggestions · focus ${focused}`);
  await page.click('[data-testid="about-remove"]');
};
for (const [screen, card, section] of ASK_CARDS) {
  await go(screen, card);
  const btn = page.locator(`${card} [data-testid="ask"][data-section="${section}"]`).first();
  if (!(await btn.count())) { askBad.push(`${section}: no Ask button`); continue; }
  await btn.click();
  await chipThen(section);
  if (section === 'channels-chart') await shot('16-ask-chip-channels.png');
}
check('ask: every data card on every screen has an Ask button that opens the copilot with an "About" chip, the input focused and 1–3 computed suggestions (≤ 15 words)', askBad.length === 0, askBad.join(' | '));
// row variants: a campaign row (Channels), a problem row (Diagnose ⋯), a campaign row (Manage ⋯), a bet row (Manage ⋯)
askBad.length = 0;
await go('channels', '[data-testid="channels-table"]');
const rowName = (await page.locator('[data-testid="channels-table"] tbody tr[data-testid^="row-"] td b').first().innerText()).trim();
await page.locator('[data-testid="row-ask"]').first().click(); await chipThen('channels row', rowName);
await go('diagnose', '[data-testid="problem-list"]');
const probTitle = (await page.locator('[data-testid="problem-row"] .ar-title').first().innerText()).trim();
await page.locator('[data-testid="problem-menu"]').first().click(); await page.locator('[data-testid="problem-ask"]').first().click(); await chipThen('problem row', probTitle);
await go('manage/campaigns', '[data-testid="campaigns-table"]');
const campName = (await page.locator('[data-testid="campaign-row"] .lt').first().innerText()).trim();
await page.locator('[data-testid="campaign-menu"]').first().click(); await page.locator('[data-testid="campaign-ask"]').first().click(); await chipThen('manage campaign row', campName);
await go('manage/bets', '[data-testid="plan-bets"]');
await page.locator('[data-testid="plan-bet-menu"]').first().click(); await page.locator('[data-testid="plan-bet-ask"]').first().click(); await chipThen('bet row', 'Bet 1');
check('ask: row variants (Channels campaign, Diagnose problem, Manage campaign, bet) name their entity in the chip', askBad.length === 0, askBad.join(' | '));
check('ask: clicking Ask never calls the model (0 /api/chat requests until a suggestion is picked or a question typed)', askPosts.length === 0, String(askPosts.length));
// pick a suggestion: the About line (section + entity + as-of) is in the request; the answer shows the chip
await go('diagnose', '[data-testid="problem-list"]');
await page.locator('[data-testid="problem-menu"]').first().click(); await page.locator('[data-testid="problem-ask"]').first().click();
await page.waitForSelector('[data-testid="about-suggestion"]');
await page.evaluate(() => localStorage.removeItem('growth-center:copilot-asks'));
const turnsBeforeAsk = await page.locator('[data-testid="turn"]').count();
await page.locator('[data-testid="about-suggestion"]').first().click();
await page.waitForFunction(k => document.querySelectorAll('[data-testid="turn"]').length > k, turnsBeforeAsk, { timeout: 30000 });
const askedTurn = page.locator('[data-testid="turn"]').last();
const asOfNow = await page.locator('[data-testid="asof"]').inputValue();
check('ask: a picked suggestion sends the About line (section, entity id, as-of) with the question, and the answer shows the chip',
  askPosts.length >= 1 && askPosts.some(b => b.includes('ABOUT section=diagnose-problems') && b.includes('entities=problem:') && b.includes(`as_of=${asOfNow}`)) && (await askedTurn.locator('[data-testid="turn-about"]').count()) === 1,
  `${askPosts.length} posts`);
await shot('17-ask-answer.png');
page.on('dialog', () => {});
await page.click('[data-testid="new-chat"]');
await page.waitForTimeout(300);
check('ask: "New chat" clears the About chip', (await page.locator('[data-testid="about-chip"]').count()) === 0);
page.off('request', countAsk);
await page.fill('[data-testid="copilot-input"]', '');

// ---- grader help + layout
await page.click('[data-testid="howto-open"]');
await page.waitForSelector('[data-testid="howto"]');
const howto = await text('[data-testid="howto"]');
check('How to test this: lists what can be changed and four checks, with no numbers in the checks',
  ['Upload', 'Download data', 'Data edits', 'Settings', 'Data up to', 'Reset to original'].every(k => howto.includes(k)) && (await page.locator('[data-testid="howto"] ol li').count()) === 5
  && !/\d/.test(await page.locator('[data-testid="howto"] ol').innerText()));
await shot('16-how-to-test.png');
await page.click('[data-testid="howto-close"]');
const layoutBad = [];
for (const [w, withCopilot] of [[1280, false], [1366, true]]) {
  await page.setViewportSize({ width: w, height: 800 });
  if (withCopilot) await openCopilot();
  for (const p of ['overview', 'channels', 'diagnose', 'manage/tasks', 'manage/campaigns', 'manage/edits', 'manage/bets', 'settings']) {
    await page.evaluate(h => { location.hash = '/' + h; }, p);
    await page.waitForTimeout(250);
    const r = await page.evaluate(() => {
      const doc = document.documentElement, main = document.querySelector('main'), cop = document.querySelector('[data-testid="copilot"]');
      const covered = cop && !cop.classList.contains('closed') && main.getBoundingClientRect().right > cop.getBoundingClientRect().left + 1;
      return { pageScroll: doc.scrollWidth > doc.clientWidth + 1, mainScroll: main.scrollWidth > main.clientWidth + 1, covered };
    });
    if (r.pageScroll || r.mainScroll || r.covered) layoutBad.push(`${w}/${p}:${JSON.stringify(r)}`);
  }
}
check('layout: no horizontal page scroll at 1280 px; tables scroll inside their cards; the copilot does not cover content at 1366 px', layoutBad.length === 0, layoutBad.slice(0, 3).join(' '));
await shot('17-1366-with-copilot.png');
await page.setViewportSize({ width: 1440, height: 900 });

// ---- error boundaries: a view that cannot render shows the reason and a way out, never a white screen
const errsBeforeCrash = errors.length;
await page.evaluate(() => sessionStorage.setItem('growth-center:crash', 'channels'));
await go('channels', '[data-testid="view-crash"]');
check('error boundary: a crashing view says why, with Reset to original; the top bar and nav still work',
  (await text('[data-testid="view-crash"]')).includes("couldn't render this data") && (await text('[data-testid="view-crash"]')).includes('deliberate test crash')
  && (await page.locator('[data-testid="crash-reset"]').count()) === 1 && (await page.locator('[data-testid="dataset-badge"]').count()) === 1);
await go('overview', '[data-testid="kpi-visitors"]');
check('error boundary: other views keep working', (await page.locator('[data-testid="view-crash"]').count()) === 0);
await page.evaluate(() => sessionStorage.setItem('growth-center:crash', 'copilot'));
await go('diagnose', '[data-testid="bottleneck"]');
check('error boundary: a crashing copilot panel does not take the page down', (await page.locator('[data-testid="view-crash"]').count()) === 1 && (await page.locator('[data-testid="bottleneck"]').count()) === 1);
await page.evaluate(() => sessionStorage.removeItem('growth-center:crash'));
await page.reload();
await page.waitForSelector('[data-testid="bottleneck"]');
errors.splice(errsBeforeCrash); // React logs the deliberate crashes; nothing else from this step is expected

// ---- an odd but valid file (no-spend campaign, a refund, zero budget, one-day event): every screen renders
await page.setInputFiles('[data-testid="upload-input"]', ODD);
await page.waitForSelector('[data-testid="upload-dialog"]', { timeout: 30000 });
check('odd file: passes validation', (await text('[data-testid="upload-dialog"]')).includes('passed validation'));
await page.click('[data-testid="upload-accept"]');
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Uploaded'));
const oddScreens = [['overview', '[data-testid="kpi-visitors"]'], ['channels', '[data-testid="channels-table"]'], ['diagnose', '[data-testid="bottleneck"]'],
  ['manage/tasks', '[data-testid="tasks-table"]'], ['manage/campaigns', '[data-testid="campaigns-table"]'], ['manage/bets', '[data-testid="bets"]'], ['manage/edits', '[data-testid="edit-log"]'], ['settings', '[data-testid="settings-page"]']];
const oddBad = [];
for (const [p, sel] of oddScreens) {
  await go(p, sel);
  const body = await page.locator('main').innerText();
  if ((await page.locator('[data-testid="view-crash"]').count()) > 0 || /\bNaN\b|Infinity|undefined/.test(body)) oddBad.push(p);
}
await page.getByRole('button', { name: 'Before the fest' }).click();
await go('overview', '[data-testid="kpi-visitors"]');
if (/\bNaN\b|Infinity|undefined/.test(await page.locator('main').innerText())) oddBad.push('overview pre-event');
check('odd file: every screen renders with no crash, NaN, Infinity or "undefined" (also pre-event)', oddBad.length === 0, oddBad.join(','));
await page.getByRole('button', { name: 'Latest' }).click();
// tasks on the odd file: the drawer opens; the status circle cycles and persists
await go('manage/tasks', '[data-testid="tasks-table"]');
const oddRow = page.locator('[data-testid="task-row"]').first();
const oddTitle = (await oddRow.locator('[data-testid="task-title-text"]').innerText()).trim();
const oddBefore = await oddRow.getAttribute('data-status');
await oddRow.locator('[data-testid="status-circle"]').click();
await page.waitForTimeout(300);
await page.reload();
await page.waitForSelector('[data-testid="tasks-table"]');
const oddAfter = page.locator('[data-testid="task-row"]', { hasText: oddTitle }).first();
const cycled = { todo: 'doing', doing: 'done', done: 'todo' }[oddBefore];
check('odd file: status circle cycles and persists after a reload', (await oddAfter.getAttribute('data-status')) === cycled, `${oddBefore} → ${await oddAfter.getAttribute('data-status')}`);
await oddAfter.click();
check('odd file: the task drawer opens', (await page.locator('[data-testid="task-drawer"]').count()) === 1);
await page.click('[data-testid="drawer-close"]');
await go('overview', '[data-testid="kpi-visitors"]');
await alignAudit('odd file');
await shot('15-odd-file-overview.png', true);
await resetOriginal();
await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Original dataset'));

// the two 503s injected for the busy-model scenario are logged by the browser itself; nothing else is allowed
const injected503 = errors.filter(e => e.includes('status of 503'));
const otherErrors = errors.filter(e => !e.includes('status of 503'));
check('no errors in the browser console (except the 2 deliberately injected 503s)', otherErrors.length === 0 && injected503.length === 2, [...otherErrors.slice(0, 3), `${injected503.length} injected 503`].join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
