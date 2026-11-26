// Live-QA fixes (grader walkthrough): sample tasks planned before the event with spread owners, untestable signals,
// default Channels order. Both datasets.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../data';
import { diagnose, signalLifts } from '../insights';
import { snapshot } from '../metrics';
import { DECISION_ORDER, defaultCampaignOrder } from '../overview';
import { seedDate, seedTasks, seedWorkspace, WORKSPACE_VERSION } from '../workspace';
import { emptyDoc, ensureWorkspace } from '../../state/appDoc';
import { fixture, generated, repoFile } from './helpers';

const ds25 = buildDataset(JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack);
const ds26 = buildDataset(generated());
const d26 = Object.keys(JSON.parse(readFileSync(fixture('generated-2026.expected.json'), 'utf8')).as_of).sort();
const cases = [{ name: '2025', ds: ds25, pre: '2025-03-15', end: '2025-04-20' }, { name: '2026 generated', ds: ds26, pre: d26[1], end: d26[3] }];

describe.each(cases)('sample tasks ($name)', ({ ds, end }) => {
  const start = snapshot(ds, end).eventDays[0];
  const tasks = seedTasks(ds, end);
  it('are planned as of the last day before the event, with deadlines on or before the event start', () => {
    expect(seedDate(ds, end) < start).toBe(true);
    expect(tasks.length).toBeGreaterThan(0);
    for (const t of tasks) expect(t.due! <= start).toBe(true);
    expect(tasks.some(t => t.evidence?.includes(seedDate(ds, end)))).toBe(true);
  });
  it('each goes to its campaign’s owner, and no owner gets most of them', () => {
    const owners = new Map(ds.tables.campaigns.map(c => [c.campaign_id, c.owner_name]));
    for (const t of tasks) expect(t.owner).toBe(t.campaign_id ? owners.get(t.campaign_id) : 'Growth lead');
    const load = new Map<string, number>();
    for (const t of tasks) load.set(t.owner, (load.get(t.owner) ?? 0) + 1);
    expect(Math.max(...load.values())).toBeLessThanOrEqual(Math.floor(tasks.length / 2));
    expect(load.size).toBeGreaterThanOrEqual(3);
  });
});

describe('older workspaces are upgraded', () => {
  it('untouched Sample tasks are replaced; touched ones and user tasks are kept', () => {
    const w = seedWorkspace(ds25, '2025-04-20');
    const old = { ...w, version: 3, tasks: [
      { ...w.tasks[0], id: 'seed-todo', due: '2025-04-25' },
      { ...w.tasks[0], id: 'seed-doing', status: 'doing' as const, due: '2025-04-25' },
      { ...w.tasks[0], id: 'mine', created_by: 'user' as const, label: undefined },
    ] };
    const doc = ensureWorkspace({ ...emptyDoc(), workspaces: { original: old } }, 'original', ds25, '2025-04-20');
    const up = doc.workspaces.original;
    expect(up.version).toBe(WORKSPACE_VERSION);
    expect(up.tasks.map(t => t.id)).toEqual(expect.arrayContaining(['seed-doing', 'mine']));
    expect(up.tasks.some(t => t.id === 'seed-todo')).toBe(false);
    expect(up.tasks.filter(t => t.created_by === 'seed' && t.status === 'todo').every(t => t.due! <= '2025-04-12')).toBe(true);
  });
});

describe.each(cases)('signals and Channels order ($name)', ({ ds, pre, end }) => {
  it('signals with no comparison group are "not testable" with a reason, never an n/a row', () => {
    for (const l of signalLifts(ds, end)) {
      if (l.withSignal.n === 0 || l.without.n === 0) {
        expect(l.verdict).toBe('not testable');
        expect(l.untestable).toBe(l.without.n === 0 ? 'every registrant did this' : 'no registrant did this');
      } else expect(l.verdict).not.toBe('not testable');
    }
  });
  it('default order: STOP, FIX, KEEP, SCALE, then cost per outcome (highest first)', () => {
    for (const d of [pre, end]) {
      const s = snapshot(ds, d);
      const dec = new Map(diagnose(s).recommendations.map(r => [r.campaign_id, r.decision]));
      const order = defaultCampaignOrder(s, dec);
      expect(order).toHaveLength(s.campaigns.length);
      const sev = order.map(c => DECISION_ORDER.indexOf(dec.get(c.campaign_id) as (typeof DECISION_ORDER)[number]));
      for (let i = 1; i < sev.length; i++) expect(sev[i]).toBeGreaterThanOrEqual(sev[i - 1]);
      const cost = (c: (typeof order)[number]) => (s.phase === 'pre-event' ? c.cpr : c.cpv) ?? -Infinity;
      for (let i = 1; i < order.length; i++) if (sev[i] === sev[i - 1]) expect(cost(order[i])).toBeLessThanOrEqual(cost(order[i - 1]));
    }
  });
});

describe('2025: specific signals are untestable', () => {
  it('page visits and form starts were done by every registrant', () => {
    const l = signalLifts(ds25, '2025-04-20');
    const nt = l.filter(x => x.verdict === 'not testable').map(x => x.eventType);
    expect(nt.length).toBeGreaterThan(0);
    for (const t of nt) expect(['page_visit', 'registration_start']).toContain(t);
  });
});
