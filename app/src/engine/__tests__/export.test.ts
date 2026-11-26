// "Download data (.xlsx)" round trip: export (with edits) → import through the real upload path → the same snapshot.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type Edit, type SourcePack } from '../data';
import { addCheckinEdit, campaignEdit, deleteCheckinEdit, endOfDayIST, spendEdit, statusEdit, targetEdit } from '../edits';
import { applyEditsToPack, exportFileName, packToXlsxBytes } from '../exportXlsx';
import { importAttendeeXlsx } from '../importXlsx';
import { snapshot } from '../metrics';
import { generated, repoFile } from './helpers';

const src25 = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;
const who = { by: 'user' as const, actor: 'Grader (test)', now: '2026-01-01T00:00:00.000Z' };

function someEdits(pack: SourcePack): Edit[] {
  const ds = buildDataset(pack);
  const T = ds.tables;
  const days = [...new Set(T.checkins.map(c => String(c.occurred_at).slice(0, 10)))].sort();
  const reg = T.registrations.find(r => T.checkins.some(c => c.person_id === r.person_id))!;
  const chk = T.checkins.find(c => c.person_id !== reg.person_id)!;
  const person = T.people.find(p => !T.checkins.some(c => c.person_id === p.person_id))!;
  const day = T.daily[0], tgt = T.targets[T.targets.length - 1], cm = T.campaigns[0];
  const end = String(ds.event.history_end).slice(0, 10);
  return [
    statusEdit(ds, String(reg.registration_id), 'cancelled', endOfDayIST(end), who),
    deleteCheckinEdit(ds, String(chk.event_id), who),
    addCheckinEdit(ds, String(person.person_id), { result: 'admitted', verification: 'verified', occurredAt: `${days[0]}T12:00:00+05:30` }, who),
    spendEdit(ds, String(day.activity_id), Number(day.marketing_spend_inr) + 7000, who),
    targetEdit(ds, String(tgt.target_version), { marketing_budget_inr: Number(tgt.marketing_budget_inr) + 50000 }, who),
    campaignEdit(ds, String(cm.campaign_id), { owner_name: 'Renamed Owner', owner_id: null }, who),
  ];
}

describe.each([['2025 original', () => src25], ['2026 generated', generated]] as const)('export → import round trip (%s)', (_n, get) => {
  const pack = get();
  const ds = buildDataset(pack);
  const dates = [String(ds.event.history_start).slice(0, 10), String(ds.event.event_starts_at).slice(0, 10), String(ds.event.history_end).slice(0, 10)];
  it.each([['no edits', false], ['with data edits', true]] as const)('%s: the re-uploaded file gives the identical snapshot on every replay date', (_m, withEdits) => {
    const edits = withEdits ? someEdits(pack) : [];
    const r = importAttendeeXlsx(packToXlsxBytes(applyEditsToPack(pack, edits)));
    if (!r.ok) throw new Error(JSON.stringify(r.errors.slice(0, 3)));
    expect(r.warnings.filter(w => /Read me|Field guide/.test(w.message))).toEqual([]); // informational sheets are included
    for (const d of dates) expect(JSON.stringify(snapshot(buildDataset(r.pack), d))).toBe(JSON.stringify(snapshot(buildDataset(pack, edits), d)));
    expect(r.pack.readme).toEqual(pack.readme);
    expect(r.pack.fieldGuide.length).toBe(pack.fieldGuide.length);
  });
  it('the source pack itself is not changed by exporting', () => {
    const before = JSON.stringify(pack);
    applyEditsToPack(pack, someEdits(pack));
    expect(JSON.stringify(pack)).toBe(before);
  });
});

describe('file name', () => {
  it('comes from the event name in the data and counts the edits', () => {
    const name = exportFileName(src25, [{} as Edit, {} as Edit], '2026-11-27');
    expect(name).toMatch(/^[\w-]+-2026-11-27-with-2-edits\.xlsx$/);
    expect(exportFileName(src25, [], '2026-11-27')).toMatch(/-2026-11-27\.xlsx$/);
  });
});
