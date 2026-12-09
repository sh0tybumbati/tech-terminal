// Pure helpers for the moderator panel.
import type { Report } from './types';

export interface ReportGroup { listingId: string; model: string; brand?: string; price?: number; sellerId: string; reports: Report[]; newest: number }

/** One entry per reported listing, with all its open reports. Most-reported first, then most recent. */
export function groupReports(reports: Report[]): ReportGroup[] {
  const by = new Map<string, ReportGroup>();
  for (const r of reports) {
    const g = by.get(r.listingId) ?? { listingId: r.listingId, model: r.model, brand: r.brand, price: r.price, sellerId: r.sellerId, reports: [], newest: 0 };
    g.reports.push(r);
    g.newest = Math.max(g.newest, r.ts);
    by.set(r.listingId, g);
  }
  for (const g of by.values()) g.reports.sort((a, b) => b.ts - a.ts);
  return [...by.values()].sort((a, b) => b.reports.length - a.reports.length || b.newest - a.newest);
}

export const HIDE_REASONS = ['Scam or fake listing', 'Stolen or blacklisted phone', 'Wrong or misleading details', 'Offensive content', 'Duplicate or spam', 'Other'];

/** "Reason – note", trimmed to the 200 characters the database allows. */
export const hideReason = (reason: string, note: string) => (reason + (note.trim() ? ' – ' + note.trim() : '')).slice(0, 200);

export const ACTION_LABEL: Record<string, string> = { hide: 'Hid a listing', unhide: 'Unhid a listing', dismiss: 'Dismissed reports', suspend: 'Suspended a seller', reinstate: 'Reinstated a seller' };
