// Import bets from a small CSV or JSON file (Part 1 hand-off): parse, validate per row with plain messages, preview,
// then replace the placeholder draft bets. The KPI must be one the engine computes (BET_KPIS), so a bet is data, not code.
import { BET_KPIS, validateBet, type Bet, type BetKpiKey, type BetStatus } from './bets';
import type { Snapshot } from './metrics';
import { uid } from './uid';

export const BET_COLUMNS = ['name', 'hypothesis', 'owner', 'campaigns', 'budget_inr', 'kpi', 'kpi_target', 'holdout', 'expected_lift', 'scale_threshold', 'change_threshold', 'stop_threshold', 'status'] as const;
export const BET_STATUSES: BetStatus[] = ['draft', 'running', 'scaled', 'changed', 'stopped'];
export interface ImportIssue { row: number; field: string; message: string }
export interface BetsImport { bets: Bet[]; errors: ImportIssue[]; warnings: ImportIssue[] }

/** RFC-4180-ish CSV: quoted fields, doubled quotes, commas and newlines inside quotes */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

/** CSV or JSON text → plain records keyed by column name */
export function readBetRecords(text: string): { records: Record<string, unknown>[]; error: string | null } {
  const t = text.trim();
  if (!t) return { records: [], error: 'The file is empty.' };
  if (t.startsWith('[') || t.startsWith('{')) {
    try { const j = JSON.parse(t); const arr = Array.isArray(j) ? j : Array.isArray(j.bets) ? j.bets : null; return arr ? { records: arr, error: null } : { records: [], error: 'JSON must be a list of bets (or { "bets": [...] }).' }; }
    catch (e) { return { records: [], error: `Not valid JSON: ${(e as Error).message}` }; }
  }
  const rows = parseCsv(t);
  const head = rows[0].map(h => h.trim().toLowerCase());
  const missing = BET_COLUMNS.filter(c => !head.includes(c));
  if (missing.length) return { records: [], error: `Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Use the header from docs/bets-template.csv.` };
  return { records: rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()]))), error: null };
}

const num = (v: unknown): number | null | 'bad' => {
  if (v == null || String(v).trim() === '') return null;
  const s = String(v).replace(/[₹,\s]/g, '').replace(/%$/, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : 'bad';
};

/** Validate records against the active data (campaign names / ids) and build bets. Shares accept 75, 75% or 0.75. */
export function importBets(records: Record<string, unknown>[], s: Snapshot, now = new Date().toISOString()): BetsImport {
  const errors: ImportIssue[] = [], warnings: ImportIssue[] = [], bets: Bet[] = [];
  records.forEach((r, i) => {
    const row = i + 2; // header is row 1 in a spreadsheet
    const err = (field: string, message: string) => errors.push({ row, field, message });
    const kpi = String(r.kpi ?? '').trim() as BetKpiKey;
    const def = BET_KPIS.find(k => k.key === kpi);
    if (!def) err('kpi', `"${r.kpi ?? ''}" is not a KPI id. Use one of: ${BET_KPIS.map(k => k.key).join(', ')}.`);
    const share = (field: string, v: unknown): number | null => {
      const n = num(v);
      if (n === 'bad') { err(field, `"${v}" is not a number.`); return null; }
      if (n == null || !def) return n;
      if (def.unit === 'share') { const x = n > 1 || /%$/.test(String(v)) ? n / 100 : n; if (x < 0 || x > 1) err(field, `${v} is not a rate between 0% and 100%.`); return x; }
      return n;
    };
    const status = (String(r.status ?? '').trim().toLowerCase() || 'draft') as BetStatus;
    if (!BET_STATUSES.includes(status)) err('status', `"${r.status}" is not a status. Use one of: ${BET_STATUSES.join(', ')}.`);
    const camps = (Array.isArray(r.campaigns) ? r.campaigns.map(String) : String(r.campaigns ?? '').split(/[;|]/)).map(x => x.trim()).filter(Boolean);
    const ids: string[] = [];
    for (const c of camps) {
      const hit = s.campaigns.find(x => x.campaign_id.toLowerCase() === c.toLowerCase() || x.campaign_name.toLowerCase() === c.toLowerCase());
      if (hit) ids.push(hit.campaign_id); else warnings.push({ row, field: 'campaigns', message: `"${c}" is not a campaign in the active data; kept, measured once that campaign exists.` });
      if (!hit) ids.push(c);
    }
    const budget = num(r.budget_inr);
    if (budget === 'bad') err('budget_inr', `"${r.budget_inr}" is not an amount in ₹.`);
    const bet: Bet = {
      id: uid('B'), name: String(r.name ?? '').trim(), hypothesis: String(r.hypothesis ?? '').trim(), owner: String(r.owner ?? '').trim() || 'Growth lead',
      budget_inr: budget === 'bad' ? null : budget, campaign_ids: ids, kpi: def ? kpi : 'show_up_rate', kpi_target: share('kpi_target', r.kpi_target),
      holdout: String(r.holdout ?? '').trim(), expected_lift: String(r.expected_lift ?? '').trim(),
      thresholds: { scale: share('scale_threshold', r.scale_threshold), change: share('change_threshold', r.change_threshold), stop: share('stop_threshold', r.stop_threshold) },
      status: BET_STATUSES.includes(status) ? status : 'draft', notes: '', created_at: now,
    };
    for (const m of validateBet(bet)) if (!errors.some(e => e.row === row && m.toLowerCase().includes(e.field.split('_')[0]))) err(/name/.test(m) ? 'name' : 'row', m);
    bets.push(bet);
  });
  if (!records.length) errors.push({ row: 1, field: 'file', message: 'No bets found under the header row.' });
  return { bets, errors, warnings };
}

/** Confirm: the placeholder (Sample) bets are replaced; bets the team made are kept. */
export const replaceDraftBets = (current: Bet[], imported: Bet[]): Bet[] => [...current.filter(b => b.label !== 'Sample'), ...imported];
