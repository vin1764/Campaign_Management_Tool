// Data edits as an OVERLAY on the original source. Each helper reads the current (already edited) dataset,
// validates the change, and returns one Edit with before → after captured for the edit log.
// The original pack is never modified: buildDataset(pack, edits) replays the overlay; undo = drop an edit.

import { istDate, ts, type Dataset, type Edit, type Row, type TableKey } from './data';
import { registrationsAsOf, statusAsOf } from './metrics';
import { REG_STATUSES, CHECKIN_RESULTS, VERIFICATION } from './schema';
import { uid } from './workspace';

export interface EditAuthor { by: 'user' | 'ai'; actor: string; now?: string }

const IST = '+05:30';
const find = (ds: Dataset, table: TableKey, col: string, id: string) => ds.tables[table].find(r => String(r[col]) === String(id));
const base = (who: EditAuthor, table: TableKey, op: Edit['op']) => ({ id: uid('E'), at: who.now ?? new Date().toISOString(), by: who.by, actor: who.actor, table, op });
const num = (v: unknown, what: string) => {
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,₹\s]/g, ''));
  if (!Number.isFinite(n)) throw new Error(`${what} must be a number.`);
  return n;
};

/** End of a calendar day in IST, the moment a status change "on that date" takes effect. */
export const endOfDayIST = (date: string) => `${date}T23:59:00${IST}`;

/** Change a registration's status from `effectiveAt` on (a new full-state history version — history is append-only). */
export function statusEdit(ds: Dataset, registrationId: string, status: string, effectiveAt: string, who: EditAuthor): Edit {
  const reg = find(ds, 'registrations', 'registration_id', registrationId);
  if (!reg) throw new Error(`Registration ${registrationId} not found.`);
  if (!REG_STATUSES.includes(status)) throw new Error(`Status must be one of ${REG_STATUSES.join(', ')}.`);
  if (!(ts(effectiveAt) >= ts(reg.registered_at))) throw new Error(`The change can't take effect before the registration was created (${istDate(reg.registered_at)}).`);
  const current = statusAsOf(ds, istDate(effectiveAt)).get(String(registrationId))?.status ?? 'interested';
  if (current === status) throw new Error(`Registration ${registrationId} is already ${status} on ${istDate(effectiveAt)}.`);
  const values: Row = {
    person_name: reg.person_name ?? null, campaign_name: reg.campaign_name ?? null, owner_name: reg.owner_name ?? null,
    effective_at: effectiveAt, status, history_id: uid('EDIT-H'), registration_id: reg.registration_id,
    person_id: reg.person_id, campaign_id: reg.campaign_id ?? null, owner_id: reg.owner_id ?? null,
  };
  return { ...base(who, 'regHistory', 'insert'), values, before: { status: current },
    summary: `Registration ${registrationId} (${reg.person_name ?? reg.person_id}): status ${current} → ${status} from ${istDate(effectiveAt)}` };
}

/** Add a check-in (admission attempt) for a person. Links their registration/campaign when they have one. */
export function addCheckinEdit(ds: Dataset, personId: string, v: { result: string; verification: string; occurredAt: string; source?: string }, who: EditAuthor): Edit {
  const p = find(ds, 'people', 'person_id', personId);
  if (!p) throw new Error(`Person ${personId} not found.`);
  if (!CHECKIN_RESULTS.includes(v.result)) throw new Error(`Result must be one of ${CHECKIN_RESULTS.join(', ')}.`);
  if (!VERIFICATION.includes(v.verification)) throw new Error(`Verification must be one of ${VERIFICATION.join(', ')}.`);
  if (!Number.isFinite(ts(v.occurredAt))) throw new Error('Check-in time is not a valid timestamp.');
  const reg = registrationsAsOf(ds, '2999-12-31').get(String(personId));
  const values: Row = {
    person_name: p.person_name ?? null, campaign_name: reg?.campaign_name ?? null, owner_name: reg?.owner_name ?? null,
    occurred_at: v.occurredAt, result: v.result, verification: v.verification, source: v.source ?? 'manual',
    event_id: uid('EDIT-CHK'), person_id: p.person_id, registration_id: reg?.registration_id ?? null,
    campaign_id: reg?.campaign_id ?? null, owner_id: reg?.owner_id ?? null,
  };
  return { ...base(who, 'checkins', 'insert'), values, before: null,
    summary: `Check-in added for ${p.person_name ?? personId}: ${v.result}/${v.verification} at ${v.occurredAt.slice(0, 16).replace('T', ' ')}` };
}

/** Remove one check-in record (all import copies with that event_id). */
export function deleteCheckinEdit(ds: Dataset, eventId: string, who: EditAuthor): Edit {
  const row = find(ds, 'checkins', 'event_id', eventId);
  if (!row) throw new Error(`Check-in ${eventId} not found.`);
  return { ...base(who, 'checkins', 'delete'), key: String(eventId), before: { ...row },
    summary: `Check-in ${eventId} removed (${row.person_name ?? row.person_id}, ${row.result}/${row.verification} at ${String(row.occurred_at).slice(0, 16).replace('T', ' ')})` };
}

/** Change the net spend on one daily marketing record. */
export function spendEdit(ds: Dataset, activityId: string, newSpend: unknown, who: EditAuthor): Edit {
  const row = find(ds, 'daily', 'activity_id', activityId);
  if (!row) throw new Error(`Daily record ${activityId} not found.`);
  const v = Math.round(num(newSpend, 'Spend'));
  if (v === row.marketing_spend_inr) throw new Error('That is already the recorded spend.');
  return { ...base(who, 'daily', 'update'), key: String(activityId), values: { marketing_spend_inr: v }, before: { marketing_spend_inr: row.marketing_spend_inr ?? null },
    summary: `Spend on ${row.campaign_name ?? row.campaign_id}, ${row.activity_date}: ₹${row.marketing_spend_inr ?? 0} → ₹${v}` };
}

export const TARGET_FIELDS = ['identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr'] as const;

/** Change goal / budget values on one target version. Only fields that actually change are recorded. */
export function targetEdit(ds: Dataset, version: string, changes: Partial<Record<(typeof TARGET_FIELDS)[number], unknown>>, who: EditAuthor): Edit {
  const row = find(ds, 'targets', 'target_version', version);
  if (!row) throw new Error(`Target version "${version}" not found.`);
  const values: Row = {}, before: Row = {};
  for (const f of TARGET_FIELDS) {
    if (changes[f] === undefined || changes[f] === '') continue;
    const v = num(changes[f], f);
    if (v < 0) throw new Error(`${f} can't be negative.`);
    if (v !== row[f]) { values[f] = v; before[f] = row[f] ?? null; }
  }
  if (!Object.keys(values).length) throw new Error('Nothing changed.');
  return { ...base(who, 'targets', 'update'), key: String(version), values, before,
    summary: `Target "${version}": ${Object.keys(values).map(k => `${k} ${before[k]} → ${values[k]}`).join('; ')}` };
}

export const CAMPAIGN_DATA_FIELDS = ['owner_name', 'owner_id', 'planned_start_at', 'planned_end_at'] as const;

/** Change source campaign fields (owner, planned dates). Budget / status / notes are workspace metadata, not data edits. */
export function campaignEdit(ds: Dataset, campaignId: string, changes: Partial<Record<(typeof CAMPAIGN_DATA_FIELDS)[number], string | null>>, who: EditAuthor): Edit {
  const row = find(ds, 'campaigns', 'campaign_id', campaignId);
  if (!row) throw new Error(`Campaign ${campaignId} not found.`);
  const values: Row = {}, before: Row = {};
  for (const f of CAMPAIGN_DATA_FIELDS) {
    if (changes[f] === undefined) continue;
    const v = changes[f] === '' ? null : changes[f];
    if ((f === 'planned_start_at' || f === 'planned_end_at') && v != null && !Number.isFinite(ts(v))) throw new Error(`${f} is not a valid date.`);
    if (v !== (row[f] ?? null)) { values[f] = v; before[f] = row[f] ?? null; }
  }
  const start = values.planned_start_at ?? row.planned_start_at, end = values.planned_end_at ?? row.planned_end_at;
  if (start && end && ts(end) < ts(start)) throw new Error('Planned end is before planned start.');
  if (!Object.keys(values).length) throw new Error('Nothing changed.');
  const shown = Object.keys(values).filter(k => k !== 'owner_id');
  return { ...base(who, 'campaigns', 'update'), key: String(campaignId), values, before,
    summary: `Campaign ${row.campaign_name}: ${shown.map(k => `${k} ${String(before[k] ?? '—').slice(0, 10)} → ${String(values[k] ?? '—').slice(0, 10)}`).join('; ')}` };
}

/** before → after pairs for the log, whatever the edit type. */
export function editDiff(e: Edit): { field: string; before: unknown; after: unknown }[] {
  if (e.op === 'delete') return [{ field: 'record', before: e.key, after: '(removed)' }];
  if (e.table === 'regHistory') return [{ field: 'status', before: e.before?.status ?? null, after: e.values?.status }];
  if (e.op === 'insert') return [{ field: 'record', before: '(none)', after: e.values?.event_id ?? e.values?.[Object.keys(e.values ?? {})[0]] }];
  return Object.keys(e.values ?? {}).filter(k => k !== 'owner_id').map(k => ({ field: k, before: e.before?.[k] ?? null, after: e.values![k] }));
}

export const undoEdit = (edits: Edit[], id: string) => edits.filter(e => e.id !== id);
