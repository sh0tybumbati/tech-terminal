// CSV export of the stock (admins only: it includes the private IMEI, cost and note).
import type { Listing, PrivateInfo } from './types';

/** A spreadsheet runs a cell that starts with = + - @ as a formula, so a typed note could attack whoever opens the file: defuse it. */
export const safeCell = (v: unknown): string => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(safeCell).join(',')).join('\r\n') + '\r\n';

export const STOCK_HEADER = ['Brand', 'Model', 'Storage', 'Year', 'Condition', 'Battery %', 'Colour', 'Price (PHP)', 'Status', 'Warranty', 'Added', 'IMEI / serial', 'Cost (PHP)', 'Margin (PHP)', 'Internal note', 'Public note', 'Sample'];

export function stockCsv(listings: Listing[], priv: Record<string, PrivateInfo>): string {
  const rows = listings.slice().sort((a, b) => b.createdAt - a.createdAt).map((l) => {
    const p = priv[l.id] ?? {};
    return [l.brand, l.model, l.storage, l.year, l.condition, l.battery ?? '', l.color ?? '', l.price, l.status, l.warranty ?? '', new Date(l.createdAt).toISOString().slice(0, 10),
      p.imei ?? '', p.cost ?? '', p.cost != null ? l.price - p.cost : '', p.note ?? '', l.notes ?? '', l.sample ? 'yes' : ''];
  });
  return toCsv([STOCK_HEADER, ...rows]);
}

export function downloadText(name: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type })); // the BOM makes Excel read UTF-8 (₱, accents) correctly
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
