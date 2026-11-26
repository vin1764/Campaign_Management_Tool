import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, daysBetween, type SourcePack } from '../data';
import { DEFAULT_ASSUMPTIONS } from '../config';
import { snapshot } from '../metrics';
import { funnelSteps, outcomeShares, personaOfChannel, personaRollup, targetProgress, targetVersions } from '../overview';
import { fixture, generated, repoFile } from './helpers';

const ds25 = buildDataset(JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack);
const ds26 = buildDataset(generated());
const exp26 = JSON.parse(readFileSync(fixture('generated-2026.expected.json'), 'utf8'));
const d26 = Object.keys(exp26.as_of).sort(); // [early, pre, mid, end]
const cases = [
  { name: '2025', ds: ds25, pre: '2025-03-15', mid: '2025-04-12', end: '2025-04-20' },
  { name: '2026 generated', ds: ds26, pre: d26[1], mid: d26[2], end: d26[3] },
];

describe.each(cases)('overview views: $name', ({ ds, pre, mid, end }) => {
  it('target progress before the event: gap and required daily pace to event start', () => {
    const s = snapshot(ds, pre);
    const evStart = s.eventDays[0];
    for (const p of targetProgress(s)) {
      if (p.target == null) { expect(p.status).toBe('no target'); continue; }
      expect(p.gap).toBe(p.target - p.actual);
      if (p.key === 'visitors') {
        expect(p.daysLeft).toBe(s.eventDays.length); // every event day still ahead
        expect(p.currentPerDay).toBeNull();          // visitors are not observable before the event
        // before the event the visitors goal is judged on the projection (assumption), not on a daily pace
        expect(p.projected).toBe(s.projection.projectedVisitors);
        expect(p.requiredPerDay).toBeNull();
        expect(p.status).toBe(p.projected! >= p.target ? 'on track' : 'behind');
        continue;
      }
      expect(p.daysLeft).toBe(daysBetween(pre, evStart));
      if (p.gap! > 0) expect(p.requiredPerDay).toBeCloseTo(p.gap! / p.daysLeft, 9); else expect(p.requiredPerDay).toBe(0);
    }
    expect(targetProgress(s).find(p => p.key === 'registered')!.target).toBe(s.targets!.registration_goal);
  });

  it('during the event only the remaining event days count for visitors; after it, gaps are missed or met', () => {
    const m = targetProgress(snapshot(ds, mid)).find(p => p.key === 'visitors')!;
    const sm = snapshot(ds, mid);
    expect(m.daysLeft).toBe(sm.eventDays.filter(d => d > mid).length);
    for (const p of targetProgress(snapshot(ds, end))) {
      expect(p.daysLeft).toBe(0);
      expect(['met', 'missed', 'no target']).toContain(p.status);
      if (p.status === 'missed') expect(p.requiredPerDay).toBeNull();
    }
  });

  it('target versions: only versions known at the date, with computed changes', () => {
    const sEnd = snapshot(ds, end), first = sEnd.targetHistory[0];
    const all = targetVersions(sEnd);
    expect(all).toHaveLength(sEnd.targetHistory.length);
    expect(all.filter(v => v.inForce)).toHaveLength(1);
    expect(all[0].changes).toEqual([]);
    for (let i = 1; i < all.length; i++) for (const c of all[i].changes) expect(c.from).not.toBe(c.to);
    // a date before the second version: only the first is visible (no leakage of later plans)
    const before = targetVersions(snapshot(ds, String(first.effective_at).slice(0, 10)));
    expect(before.map(v => v.version)).toEqual([first.target_version]);
  });

  it('before the event, stages after "confirmed" are "not yet" (no 0, no 100 % drop)', () => {
    const st = funnelSteps(snapshot(ds, pre));
    for (const k of ['reachedGate', 'admitted']) {
      const x = st.find(y => y.key === k)!;
      expect([x.value, x.dropPct]).toEqual([null, null]);
      expect(x.note).toMatch(/^not yet — event starts \d{4}-\d{2}-\d{2}$/);
    }
  });

  it('identified-type goals count only what happened before the deadline; later walk-ins are split out', () => {
    const s = snapshot(ds, end);
    const p = targetProgress(s).find(x => x.key === 'identified')!;
    expect(p.actual).toBe(s.totals.byDeadline.identifiedBefore);
    expect(p.actual + p.afterDeadline).toBe(s.totals.identified);
    expect(p.afterDeadlineWalkIns).toBe(s.totals.side.walkIns); // in both datasets every late identity is a walk-in
    expect(s.totals.funnel.identified).toBe(s.totals.identifiedAttributed); // the funnel never counts walk-ins
    expect(s.totals.regRate).toBeCloseTo(s.totals.funnel.registered / s.totals.funnel.identified, 12);
  });

  it('funnel steps: events then nested people; drop % only within a unit', () => {
    for (const d of [mid, end]) {
      const st = funnelSteps(snapshot(ds, d));
      const people = st.filter(x => x.unit === 'people') as { key: string; value: number }[];
      expect(people.map(x => x.key)).toEqual(['identified', 'registered', 'confirmed', 'reachedGate', 'admitted']);
      for (let i = 1; i < people.length; i++) expect(people[i].value).toBeLessThanOrEqual(people[i - 1].value);
      expect(st.find(x => x.key === 'identified')!.dropPct).toBeNull();
      const reg = st.find(x => x.key === 'registered')!, idf = st.find(x => x.key === 'identified')!;
      if (idf.value! > 0) expect(reg.dropPct).toBeCloseTo(1 - reg.value! / idf.value!, 12);
    }
  });

  it('persona rollup never drops a campaign, and all rows add back to the totals', () => {
    for (const d of [pre, end]) {
      const s = snapshot(ds, d);
      const { rows } = personaRollup(s);
      expect(rows.flatMap(r => r.campaigns.map(c => c.id)).sort()).toEqual(s.campaigns.map(c => c.campaign_id).sort());
      expect(rows.reduce((a, r) => a + r.visitors, 0)).toBe(s.totals.visitors);
      expect(rows.reduce((a, r) => a + r.identified, 0)).toBe(s.totals.identified);
      expect(rows.reduce((a, r) => a + r.spend, 0)).toBe(s.campaigns.reduce((a, c) => a + c.spend, 0));
    }
  });

  it('shares add up to 100% (campaign and persona views); outcome is registrations before the event', () => {
    for (const d of [pre, end]) {
      const s = snapshot(ds, d);
      for (const by of ['campaign', 'persona'] as const) {
        const r = outcomeShares(s, by);
        expect(r.outcome).toBe(s.phase === 'pre-event' ? 'registrations' : 'verified visitors');
        expect(r.rows.reduce((a, x) => a + (x.identifiedShare ?? 0), 0)).toBeCloseTo(1, 9);
        expect(r.rows.reduce((a, x) => a + (x.outcomeShare ?? 0), 0)).toBeCloseTo(1, 9);
      }
    }
  });
});

describe('persona mapping is by channel id and is an editable assumption', () => {
  it('2025: every channel is mapped; Drop-ins = unattributed visitors (walk-ins)', () => {
    const s = snapshot(ds25, '2025-04-20');
    const { rows, configuredButAbsent } = personaRollup(s);
    expect(rows.some(r => r.kind === 'unmapped')).toBe(false);
    expect(configuredButAbsent).toEqual([]);
    expect(rows.find(r => r.kind === 'walk-ins')!.visitors).toBe(s.totals.side.walkIns);
  });
  it('generated 2026: the new radio channel shows as Unmapped, the removed creators channel is reported absent', () => {
    const s = snapshot(ds26, d26[3]);
    const { rows, configuredButAbsent } = personaRollup(s);
    const un = rows.find(r => r.kind === 'unmapped')!;
    expect(un.channels).toEqual(['radio']);
    expect(un.campaigns.map(c => c.id)).toEqual(s.campaigns.filter(c => c.channel === 'radio').map(c => c.campaign_id));
    expect(configuredButAbsent).toEqual(['creators']);
    const scrollers = rows.find(r => r.persona === 'Scrollers')!;
    expect(scrollers.channels).toEqual(['paid_social', 'creators']);
    expect(scrollers.campaigns.length).toBe(s.campaigns.filter(c => c.channel === 'paid_social').length);
  });
  it('editing the mapping moves campaigns without code changes', () => {
    const personas = [...DEFAULT_ASSUMPTIONS.personas, { name: 'Listeners', channels: ['radio'] }];
    const s = snapshot(ds26, d26[3], { ...DEFAULT_ASSUMPTIONS, personas });
    const { rows } = personaRollup(s);
    expect(rows.some(r => r.kind === 'unmapped')).toBe(false);
    expect(rows.find(r => r.persona === 'Listeners')!.campaigns.length).toBe(1);
    expect(personaOfChannel('radio', personas)).toBe('Listeners');
    expect(personaOfChannel('nope', personas)).toBeNull();
  });
  it('zero-spend persona members keep cost null, never 0', () => {
    const s = snapshot(ds26, d26[3]);
    const p = personaRollup(s).rows.find(r => r.campaigns.some(c => c.id === 'K-106'))!;
    const k106 = s.campaigns.find(c => c.campaign_id === 'K-106')!;
    if (p.campaigns.length === 1) expect(p.cpv).toBeNull(); else expect(p.cpv).toBeCloseTo(p.spend / p.visitors, 9);
    expect(k106.cpv).toBeNull();
  });
});
