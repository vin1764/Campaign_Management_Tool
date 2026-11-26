// "Download data (.xlsx)": the ACTIVE dataset with every data edit applied, written in exactly the upload format
// (same sheets and columns, plus Read me and Field guide), so a grader can change it in Excel and upload it again.
// Edits are applied to the raw rows the same way buildDataset() applies them (update / insert / delete by stable id);
// raw duplicate copies are kept, because the importer removes them the same way on the way back in.
// Loaded on demand (the xlsx library is only downloaded when someone exports or uploads).

import * as XLSX from 'xlsx';
import { PK, TABLE_KEYS, type Edit, type RawTable, type SourcePack } from './data';
import { FIELD_GUIDE_SHEET, README_SHEET, SHEETS } from './schema';

const cloneTable = (t: RawTable | undefined, cols: string[]): RawTable => (t ? { columns: [...t.columns], rows: t.rows.map(r => [...r]) } : { columns: cols, rows: [] });

/** The raw pack with the edit overlay applied (pure; the input is not changed). */
export function applyEditsToPack(pack: SourcePack, edits: Edit[]): SourcePack {
  const out: SourcePack = { ...pack, event: cloneTable(pack.event, pack.event.columns) };
  for (const k of TABLE_KEYS) {
    const spec = SHEETS.find(s => s.key === k)!;
    const t = cloneTable(pack[k] as RawTable | undefined, spec.columns.map(c => c.name));
    const pkCol = t.columns.indexOf(PK[k]);
    for (const e of edits.filter(x => x.table === k)) {
      if (e.op === 'insert' && e.values) {
        for (const col of Object.keys(e.values)) if (!t.columns.includes(col)) { t.columns.push(col); t.rows.forEach(r => r.push(null)); }
        t.rows.push(t.columns.map(c => (e.values![c] === undefined ? null : e.values![c])));
      } else if (e.op === 'update' && e.key != null && e.values) {
        t.rows = t.rows.map(r => {
          if (String(r[pkCol]) !== String(e.key)) return r;
          const row = [...r];
          for (const [c, v] of Object.entries(e.values!)) {
            let j = t.columns.indexOf(c);
            if (j < 0) { t.columns.push(c); t.rows.forEach(x => x.push(null)); row.push(null); j = t.columns.length - 1; }
            row[j] = v;
          }
          return row;
        });
      } else if (e.op === 'delete' && e.key != null) {
        t.rows = t.rows.filter(r => String(r[pkCol]) !== String(e.key));
      }
    }
    out[k] = t;
  }
  return out;
}

const cell = (v: unknown) => (v === undefined ? null : v);

/** Workbook in the upload format. Timestamps are written as ISO text with their +05:30 offset (the importer reads it). */
export function packToXlsxBytes(pack: SourcePack): Uint8Array {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['#', 'note'], ...(pack.readme ?? []).map((d: string, i: number) => [i + 1, d])]), README_SHEET);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['source_table', 'field', 'data_type', 'meaning'], ...(pack.fieldGuide ?? [])]), FIELD_GUIDE_SHEET);
  for (const s of SHEETS) {
    const t = pack[s.key] as RawTable | undefined;
    if (!t) continue;
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([t.columns, ...t.rows.map(r => r.map(cell))]), s.sheet);
  }
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }));
}

export function exportFileName(pack: SourcePack, edits: Edit[], today = new Date().toISOString().slice(0, 10)): string {
  const j = pack.event.columns.indexOf('event_name');
  const name = String((j >= 0 ? pack.event.rows[0]?.[j] : null) ?? 'dataset').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'dataset';
  return `${name}-${today}${edits.length ? `-with-${edits.length}-edit${edits.length === 1 ? '' : 's'}` : ''}.xlsx`;
}

/** Browser: build the file and hand it to the user. */
export function downloadDataset(pack: SourcePack, edits: Edit[]): string {
  const bytes = packToXlsxBytes(applyEditsToPack(pack, edits));
  const name = exportFileName(pack, edits);
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}
