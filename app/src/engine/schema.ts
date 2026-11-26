// The attendee-format contract, transcribed from the dataset's own "Field guide" sheet.
// This is a description of the FORMAT (sheet names, column names, column types, allowed codes) — not of any
// particular dataset's values. Every engine import / validation step reads from here.

import type { TableKey } from './data';

export type ColType = 'text' | 'id' | 'datetime' | 'date' | 'number' | 'boolean';

export interface ColumnSpec {
  name: string;
  type: ColType;
  /** column must exist in the sheet (missing optional columns are filled with empty values + a warning) */
  required: boolean;
  /** every row must have a value */
  notNull?: boolean;
  /** Field-guide enumeration; values outside it are reported */
  allowed?: string[];
  /** what happens to a value outside `allowed`: 'error' blocks the import, 'warn' only reports it */
  onUnknown?: 'error' | 'warn';
}

export interface SheetSpec {
  key: TableKey | 'event';
  /** sheet name in the .xlsx */
  sheet: string;
  /** source_table name used in the Field guide */
  csv: string;
  /** whole sheet may be absent (treated as an empty table, with a warning) */
  optionalSheet?: boolean;
  /** stable ID column (import copies repeat it) */
  pk?: string;
  columns: ColumnSpec[];
}

const c = (name: string, type: ColType, required = true, extra: Partial<ColumnSpec> = {}): ColumnSpec => ({ name, type, required, ...extra });
const label = (name: string) => c(name, 'text', false);

export const PERSON_TYPES = ['external', 'internal', 'staff', 'test'];
export const FIRST_TOUCH = ['campaign', 'internal_registration', 'walk_in', 'event_access'];
export const REG_STATUSES = ['interested', 'confirmed', 'cancelled', 'waitlisted'];
export const CHECKIN_RESULTS = ['admitted', 'denied', 'pending'];
export const VERIFICATION = ['verified', 'unverified'];
export const EVENT_TYPES = ['page_visit', 'brochure_download', 'registration_start', 'event_question_submitted',
  'nurture_email_sent', 'nurture_email_opened', 'nurture_email_clicked', 'opted_out'];
/** The engine computes snapshots as end-of-day in this zone (Field guide: "All source timestamps include +05:30"). */
export const SUPPORTED_TIMEZONE = 'Asia/Kolkata';
export const SUPPORTED_CURRENCY = 'INR';

export const SHEETS: SheetSpec[] = [
  { key: 'event', sheet: 'Event', csv: 'event.csv', columns: [
    c('event_name', 'text'), c('history_start', 'datetime', true, { notNull: true }), c('history_end', 'datetime', true, { notNull: true }),
    c('event_starts_at', 'datetime', true, { notNull: true }), c('event_ends_at', 'datetime', true, { notNull: true }),
    c('timezone', 'text', false), c('currency', 'text', false), c('fictional', 'boolean', false),
  ] },
  { key: 'targets', sheet: 'Targets', csv: 'targets.csv', pk: 'target_version', columns: [
    c('effective_at', 'datetime', true, { notNull: true }),
    c('identified_external_people_goal', 'number', true, { notNull: true }), c('registration_goal', 'number', true, { notNull: true }),
    c('unique_external_visitors_goal', 'number', true, { notNull: true }), c('marketing_budget_inr', 'number', true, { notNull: true }),
    c('target_version', 'id', true, { notNull: true }),
  ] },
  { key: 'campaigns', sheet: 'Campaigns', csv: 'campaigns.csv', pk: 'campaign_id', columns: [
    c('campaign_name', 'text', true, { notNull: true }), c('channel', 'text', true, { notNull: true }),
    label('target_audience'), label('objective'), c('owner_name', 'text'),
    c('created_at', 'datetime', false), c('planned_start_at', 'datetime', false), c('planned_end_at', 'datetime', false),
    c('campaign_id', 'id', true, { notNull: true }), c('owner_id', 'id', false),
  ] },
  { key: 'daily', sheet: 'Daily Marketing', csv: 'campaign_daily.csv', pk: 'activity_id', columns: [
    label('campaign_name'), label('owner_name'), c('activity_date', 'date', true, { notNull: true }),
    c('impressions', 'number'), c('clicks', 'number'), c('reported_reach', 'number'), c('landing_page_sessions', 'number'),
    c('registration_starts', 'number'), c('marketing_spend_inr', 'number'), label('platform'),
    c('activity_id', 'id', true, { notNull: true }), c('campaign_id', 'id', true, { notNull: true }), c('owner_id', 'id', false),
  ] },
  { key: 'people', sheet: 'People', csv: 'people.csv', pk: 'person_id', columns: [
    label('person_name'), c('person_type', 'text', true, { notNull: true, allowed: PERSON_TYPES, onUnknown: 'warn' }),
    c('first_seen_at', 'datetime', true, { notNull: true }),
    c('first_touch_source', 'text', true, { allowed: FIRST_TOUCH, onUnknown: 'warn' }),
    label('first_campaign_name'), label('owner_name'),
    c('person_id', 'id', true, { notNull: true }), c('first_campaign_id', 'id'), c('owner_id', 'id', false),
  ] },
  { key: 'interactions', sheet: 'Interest and Engagement', csv: 'lead_interactions.csv', pk: 'interaction_id', optionalSheet: true, columns: [
    label('person_name'), label('campaign_name'), label('owner_name'), c('occurred_at', 'datetime', true, { notNull: true }),
    c('event_type', 'text', true, { notNull: true, allowed: EVENT_TYPES, onUnknown: 'warn' }), label('detail'),
    c('interaction_id', 'id', true, { notNull: true }), c('person_id', 'id', true, { notNull: true }), c('campaign_id', 'id'), c('owner_id', 'id', false),
  ] },
  { key: 'registrations', sheet: 'Registrations', csv: 'registrations.csv', pk: 'registration_id', columns: [
    label('person_name'), label('campaign_name'), label('owner_name'), c('registered_at', 'datetime', true, { notNull: true }),
    c('registration_id', 'id', true, { notNull: true }), c('person_id', 'id', true, { notNull: true }), c('campaign_id', 'id'), c('owner_id', 'id', false),
  ] },
  { key: 'regHistory', sheet: 'Registration History', csv: 'registration_history.csv', pk: 'history_id', columns: [
    label('person_name'), label('campaign_name'), label('owner_name'), c('effective_at', 'datetime', true, { notNull: true }),
    c('status', 'text', true, { notNull: true, allowed: REG_STATUSES, onUnknown: 'error' }),
    c('history_id', 'id', true, { notNull: true }), c('registration_id', 'id', true, { notNull: true }),
    c('person_id', 'id', false), c('campaign_id', 'id', false), c('owner_id', 'id', false),
  ] },
  { key: 'checkins', sheet: 'Check-ins', csv: 'checkins.csv', pk: 'event_id', columns: [
    label('person_name'), label('campaign_name'), label('owner_name'), c('occurred_at', 'datetime', true, { notNull: true }),
    c('result', 'text', true, { notNull: true, allowed: CHECKIN_RESULTS, onUnknown: 'warn' }),
    c('verification', 'text', true, { notNull: true, allowed: VERIFICATION, onUnknown: 'warn' }), label('source'),
    c('event_id', 'id', true, { notNull: true }), c('person_id', 'id', true, { notNull: true }),
    c('registration_id', 'id', false), c('campaign_id', 'id', false), c('owner_id', 'id', false),
  ] },
];

export const README_SHEET = 'Read me';
export const FIELD_GUIDE_SHEET = 'Field guide';

export const SHEET_BY_KEY = Object.fromEntries(SHEETS.map(s => [s.key, s])) as Record<TableKey | 'event', SheetSpec>;

/** Numeric columns per the Field guide — the single source for type coercion. */
export const NUMERIC_COLUMNS = new Set(SHEETS.flatMap(s => s.columns.filter(col => col.type === 'number').map(col => col.name)));
