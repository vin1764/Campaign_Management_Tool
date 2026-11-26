// Small formatters for one-line list rows (Manage).
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2025-04-12" → "12 Apr" */
export const shortDate = (d: string | null | undefined) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d ?? ''); return m ? `${Number(m[3])} ${MONTH[Number(m[2]) - 1]}` : ''; };
/** "Nisha Rao" → "NR" */
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?';
/** an ISO timestamp as "12 Apr, 09:30" */
export const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`; };
/** "paid_social" → "Paid social" (raw channel ids are never shown as text) */
export const plainChannel = (c: unknown) => { const s = String(c ?? '').replace(/[_-]+/g, ' ').trim(); return s ? s[0].toUpperCase() + s.slice(1) : 'No channel'; };
