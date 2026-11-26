// Records the docs/DEMO.md walkthrough against the LIVE site (real model; at most 6 live /api/chat calls), with short
// plain-language captions, at 1440×900. Output: a .webm (converted to MP4 with ffmpeg) + 8 key frames for a contact
// sheet. Starts and ends with "Reset to original" so graders start clean (the live workspace is shared).
// Usage: node scripts/record-demo.mjs <outDir> [baseUrl]
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? path.join(here, '../../docs/demo');
const BASE = process.argv[3] ?? 'https://campaignmanagementtool.vercel.app';
const MAX_CALLS = 6;
mkdirSync(path.join(OUT, 'frames'), { recursive: true });

// data helpers (to pick a confirmed registrant with exactly one admission, for the data-edit step)
const src = JSON.parse(readFileSync(path.join(here, '../public/data/source.json'), 'utf8'));
const rows = t => src[t].rows.map(r => Object.fromEntries(src[t].columns.map((c, i) => [c, r[i]])));
const hist = rows('regHistory').sort((a, b) => Date.parse(a.effective_at) - Date.parse(b.effective_at) || String(a.history_id).localeCompare(String(b.history_id)));
const latest = new Map(); for (const h of hist) latest.set(h.registration_id, h.status);
const adm = new Map(); for (const c of rows('checkins')) if (c.result === 'admitted' && c.verification === 'verified') adm.set(c.person_id, new Set([...(adm.get(c.person_id) ?? []), c.event_id]));
const victimFor = cid => rows('registrations').find(r => (!cid || r.campaign_id === cid) && latest.get(r.registration_id) === 'confirmed' && adm.get(r.person_id)?.size === 1);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: OUT, size: { width: 1440, height: 900 } } });
const page = await ctx.newPage();
page.on('dialog', d => d.accept());
let calls = 0;
const log = [];
// hard budget: at most MAX_CALLS live model calls; any further call is refused here (never reaches the model)
await page.route('**/api/chat', async route => {
  if (route.request().method() !== 'POST') return route.continue();
  if (calls >= MAX_CALLS) { log.push('call refused: budget reached'); return route.fulfill({ status: 503, json: { error: 'demo budget reached', retryable: false } }); }
  calls++; log.push(`live call ${calls}`); return route.continue();
});
const wait = ms => page.waitForTimeout(ms);
const caption = async (text) => {
  await page.evaluate(t => {
    let el = document.getElementById('demo-caption');
    if (!el) { el = document.createElement('div'); el.id = 'demo-caption'; Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', zIndex: 9999, background: 'rgba(16,24,40,.88)', color: '#fff', padding: '12px 20px', borderRadius: '10px', font: '500 18px/1.4 system-ui, sans-serif', maxWidth: '900px', textAlign: 'center', boxShadow: '0 8px 24px rgba(0,0,0,.25)', pointerEvents: 'none' }); document.body.appendChild(el); }
    el.textContent = t;
  }, text);
};
let frame = 0;
const keyframe = async name => { frame++; await page.screenshot({ path: path.join(OUT, 'frames', `${String(frame).padStart(2, '0')}-${name}.png`) }); };
const go = async (hash, sel) => { await page.goto(`${BASE}/#/${hash}`); await page.waitForSelector(sel, { timeout: 30000 }); await wait(800); };
const resetOriginal = async () => {
  await go('overview', '[data-testid="kpi-visitors"]');
  await page.click('[data-testid="data-menu"]'); await page.click('[data-testid="reset-original"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="dataset-badge"]')?.textContent?.includes('Original dataset'), null, { timeout: 30000 });
  await wait(1500);
};
const answer = async (n) => { await page.waitForFunction(k => document.querySelectorAll('[data-testid="turn"] .bot').length > k && !document.querySelector('[data-testid="copilot-progress"]'), n, { timeout: 90000 }); await wait(1200); };
const turns = () => page.locator('[data-testid="turn"]').count();

try {
  await page.goto(BASE); await page.evaluate(() => { localStorage.clear(); }); await page.reload();
  await resetOriginal();
  // 1 — Overview
  await caption('Overview: one line says where we stand — the goal result and the biggest win.'); await wait(4000);
  await keyframe('overview');
  await caption('Where we lose people: the red step is where matching our best channel adds the most visitors.'); await page.locator('[data-testid="funnel"]').scrollIntoViewIfNeeded(); await wait(4000);
  // 2 — Diagnose
  await go('diagnose', '[data-testid="problem-list"]');
  await caption('Diagnose: problems to act on — leaks and flags merged into one ranked list.'); await wait(4000);
  await keyframe('diagnose');
  // 3 — Ask on the top problem (no model call until a suggestion is picked)
  await page.locator('[data-testid="problem-menu"]').first().click(); await wait(600);
  await page.locator('[data-testid="problem-ask"]').first().click();
  await page.waitForSelector('[data-testid="about-suggestion"]'); await wait(800);
  await caption('Ask about this problem: the copilot opens with an "About" chip and three suggestions. Nothing is sent yet.'); await wait(4500);
  await keyframe('ask-chip');
  let n = await turns();
  await page.locator('[data-testid="about-suggestion"]').first().click();
  await caption('Picking a suggestion asks the AI. Every number in the answer is checked against the dashboard.');
  await answer(n); await wait(3000);
  await keyframe('answer');
  // 4 — propose a task, confirm it
  n = await turns();
  await page.fill('[data-testid="copilot-input"]', 'Turn that into a task for the campaign owner, due in a week.');
  await page.click('[data-testid="copilot-send"]');
  await caption('Asking for a task: the copilot only PROPOSES it. Nothing is created until we confirm.');
  await answer(n);
  const card = page.locator('[data-testid="proposal-card"]').last();
  const hasCard = await card.count();
  let taskTitle = null;
  if (hasCard) { taskTitle = (await card.locator('[data-testid="proposal-title"]').innerText()).trim(); await wait(2500); await card.locator('[data-testid="proposal-yes"]').click(); await caption('Confirmed: the task now exists, owned by the campaign owner.'); await wait(3000); }
  // 5 — Manage shows it with a KPI baseline
  await page.click('[data-testid="copilot-toggle"]').catch(() => {});
  await go('manage/tasks', '[data-testid="tasks-table"]');
  const row = taskTitle ? page.locator('[data-testid="task-row"]', { hasText: taskTitle }).first() : page.locator('[data-testid="task-row"]').first();
  await row.click(); await page.waitForSelector('[data-testid="task-drawer"]');
  if (!(await page.locator('[data-testid="kpi-progress"]').count())) { await page.selectOption('[data-testid="d-kpi-metric"]', 'show_up_rate'); await wait(800); }
  const cid = await page.locator('[data-testid="d-campaign"]').inputValue();
  await caption('Manage → Tasks: the task stores its KPI when it was created (baseline) and recomputes "now" from the data.'); await wait(5000);
  await keyframe('task-kpi');
  await page.click('[data-testid="drawer-close"]');
  // 6 — a data edit moves the task's KPI and the dashboard
  const v = victimFor(cid || null) ?? victimFor(null);
  await go('manage/edits', '[data-testid="edit-log"]');
  await page.click('[data-testid="new-edit"]'); await page.click('[data-testid="edit-kind-checkins"]');
  await page.fill('[data-testid="checkin-search"]', v.person_id); await wait(800);
  await caption('A data edit: remove the admission of one confirmed registrant of that campaign (logged, can be undone).'); await wait(3000);
  await page.locator('[data-testid="edit-checkins"] tbody tr', { hasText: 'admitted' }).locator('[data-testid="checkin-delete"]').first().click(); await wait(1500);
  await page.click('[data-testid="drawer-close"]');
  await go('manage/tasks', '[data-testid="tasks-table"]');
  await (taskTitle ? page.locator('[data-testid="task-row"]', { hasText: taskTitle }).first() : page.locator('[data-testid="task-row"]').first()).click();
  await page.waitForSelector('[data-testid="kpi-progress"]');
  await caption('The task\'s KPI moved: "now" changed, the baseline did not. Overview and Channels moved too.'); await wait(5000);
  await keyframe('kpi-moved');
  await page.click('[data-testid="drawer-close"]');
  // 7 — the same question again gives a different answer
  await go('channels', '[data-testid="channels-table"]');
  await page.click('[data-testid="copilot-toggle"]'); await wait(800);
  n = await turns();
  await page.fill('[data-testid="copilot-input"]', 'Which campaign has the worst turn-up rate, and what should we change?');
  await page.click('[data-testid="copilot-send"]');
  await caption('Ask again after the edit: the answer follows the changed data.');
  await answer(n); await wait(3500);
  await keyframe('answer-after-edit');
  // 8 — a question the data cannot answer
  n = await turns();
  await page.fill('[data-testid="copilot-input"]', 'Why did students cancel their registrations?');
  await page.click('[data-testid="copilot-send"]');
  await caption('A question the data cannot answer: the copilot says so and names what is missing.');
  await answer(n); await wait(4000);
  await keyframe('cannot-answer');
  // 9 — start clean
  await page.click('[data-testid="copilot-toggle"]').catch(() => {});
  await caption('Reset to original: graders start from a clean workspace.');
  await resetOriginal();
  await keyframe('reset');
  await wait(2500);
} catch (e) {
  console.error('recording step failed:', e.message);
  try { await resetOriginal(); } catch { /* best effort */ }
} finally {
  await ctx.close(); await browser.close();
  const webm = readdirSync(OUT).filter(f => f.endsWith('.webm')).map(f => path.join(OUT, f)).at(-1);
  if (webm) renameSync(webm, path.join(OUT, 'growth-center-demo.webm'));
  console.log(`live calls: ${calls}`); console.log(log.join('\n'));
}
