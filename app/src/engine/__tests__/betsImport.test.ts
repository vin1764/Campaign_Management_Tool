// Bets import: the template parses into one valid bet; every bad value is reported by row and field.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../data';
import { BET_COLUMNS, importBets, parseCsv, readBetRecords, replaceDraftBets } from '../betsImport';
import type { Bet } from '../bets';
import { snapshot } from '../metrics';
import { repoFile } from './helpers';

const s = snapshot(buildDataset(JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack), '2025-04-20');
const template = readFileSync(repoFile('docs/bets-template.csv'), 'utf8');

describe('bets import', () => {
  it('the template has the exact header and one valid example row', () => {
    expect(parseCsv(template)[0]).toEqual([...BET_COLUMNS]);
    const { records, error } = readBetRecords(template);
    expect(error).toBeNull();
    const r = importBets(records, s);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.bets).toHaveLength(1);
    expect(r.bets[0]).toMatchObject({ kpi: 'show_up_rate', kpi_target: 0.8, budget_inr: 15000, status: 'draft', thresholds: { scale: 0.8, change: 0.7, stop: 0.6 } });
    expect(r.bets[0].campaign_ids).toEqual(s.campaigns.filter(c => ['Campus Ambassadors', 'Paid Social'].includes(c.campaign_name)).map(c => c.campaign_id));
  });
  it('reports bad values per row and field in plain words', () => {
    const csv = `${BET_COLUMNS.join(',')}\n,x,,,abc,show_ups,,,,,,,maybe\nOK bet,,,Nowhere Campaign,"1,000",cost_per_visitor,120,,,100,150,200,running`;
    const r = importBets(readBetRecords(csv).records, s);
    const fields = r.errors.map(e => `${e.row}:${e.field}`);
    expect(fields).toEqual(expect.arrayContaining(['2:kpi', '2:status', '2:budget_inr', '2:name']));
    expect(r.errors.every(e => e.row === 2)).toBe(true);
    expect(r.warnings.map(w => `${w.row}:${w.field}`)).toEqual(['3:campaigns']);
    expect(r.bets[1]).toMatchObject({ budget_inr: 1000, kpi_target: 120, status: 'running' });
  });
  it('a missing column is one clear error; JSON works too', () => {
    expect(readBetRecords('name,kpi\nA,show_up_rate').error).toMatch(/Missing columns: hypothesis/);
    const j = readBetRecords(JSON.stringify([{ name: 'J', kpi: 'visitors', kpi_target: 2500, campaigns: ['Paid Social'] }]));
    const r = importBets(j.records, s);
    expect(r.errors).toEqual([]);
    expect(r.bets[0].kpi_target).toBe(2500);
  });
  it('confirm replaces the placeholder drafts and keeps the team\'s own bets', () => {
    const legacy = ({ id: 'B-draft', name: 'Bet 1 — draft', hypothesis: '', owner: 'Growth lead', budget_inr: null, campaign_ids: [], kpi: 'show_up_rate', kpi_target: null, holdout: '', expected_lift: '', thresholds: { scale: null, change: null, stop: null }, status: 'draft', notes: '', created_at: '2025-01-01T00:00:00Z', label: 'Sample' } as Bet);
    const own = { ...legacy, id: 'mine', label: undefined, name: 'Ours' };
    const out = replaceDraftBets([legacy, own], importBets(readBetRecords(template).records, s).bets);
    expect(out.map(b => b.name)).toEqual(['Ours', 'Personal reminder from the person who brought them']);
  });
});

describe('docs/bets-2026.csv: the plan bets in the import format', async () => {
  const { planBetsToCsv } = await import('../betsImport');
  const { PLAN_DEFAULT } = await import('../plan');
  const { existsSync, writeFileSync } = await import('node:fs');
  const csv = planBetsToCsv(PLAN_DEFAULT, s);
  const file = repoFile('docs/bets-2026.csv');
  if (process.env.WRITE_DOCS || !existsSync(file)) writeFileSync(file, csv);
  it('is generated from plan-2026.json (never hand-typed) and imports without errors', () => {
    expect(readFileSync(file, 'utf8')).toBe(csv);
    const r = importBets(readBetRecords(csv).records, s);
    expect(r.errors).toEqual([]);
    expect(r.bets.map(b => b.name)).toEqual(PLAN_DEFAULT.bets.map(b => b.name));
  });
});
