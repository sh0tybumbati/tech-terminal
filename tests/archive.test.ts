import { describe, it, expect } from 'vitest';
import { checkArchive, restoreSql, ORDER } from '../tools/archive.mjs';

const U = (n: string) => '00000000-0000-0000-0000-00000000000' + n;
const good = () => {
  const tables: Record<string, Record<string, unknown>[]> = {
    auth_users: [{ id: U('1'), email: 'o@x.test' }, { id: U('2'), email: 'c@x.test' }],
    profiles: [{ id: U('1') }, { id: U('2') }], admins: [{ user_id: U('1'), role: 'owner' }],
    listings: [{ id: 'L1' }, { id: 'L2' }], listing_photos: [{ id: 'P1', listing_id: 'L1', path: 'L1/a.webp' }],
    threads: [{ id: 'T1', listing_id: 'L1', buyer_id: U('2') }], messages: [{ id: 1, thread_id: 'T1' }],
    favorites: [{ user_id: U('2'), listing_id: 'L2' }], warranty_slips: [{ id: 'S1', listing_id: null, customer_id: U('2') }], warranty_claims: [{ id: 'C1', slip_id: 'S1' }],
    listing_private: [], listing_costs: [], saved_searches: [], admin_log: [], shop_info: [], team_settings: [], alert_prefs: [], profile_contacts: [],
  };
  return { manifest: { counts: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])), photos: { copied: 1, skipped: 0, bytes: 1 } }, tables, photoFiles: ['L1__a.webp'] };
};

describe('backup archive check', () => {
  it('accepts a sound archive', () => { expect(checkArchive(good())).toEqual({ problems: [], warnings: [] }); });
  it('finds a count that does not match the manifest', () => {
    const a = good(); a.tables.listings.pop();
    expect(checkArchive(a).problems.join(' ')).toMatch(/listings: the manifest says 2 rows but the file has 1/);
  });
  it('finds rows that point to something missing', () => {
    const a = good(); a.tables.messages.push({ id: 2, thread_id: 'NOPE' }); a.manifest.counts.messages = 2;
    expect(checkArchive(a).problems.join(' ')).toMatch(/messages: 1 row\(s\) point to a missing thread_id/);
    const b = good(); b.tables.favorites[0].listing_id = 'GONE';
    expect(checkArchive(b).problems.join(' ')).toMatch(/favorites/);
    const c = good(); c.tables.warranty_claims[0].slip_id = 'GONE';
    expect(checkArchive(c).problems.join(' ')).toMatch(/warranty_claims/);
  });
  it('lets a pass belong to a deleted phone or a buyer with no account (null), but not to a missing one', () => {
    const a = good(); a.tables.warranty_slips[0].customer_id = null; expect(checkArchive(a).problems).toEqual([]);
    const b = good(); b.tables.warranty_slips[0].customer_id = U('9'); expect(checkArchive(b).problems.join(' ')).toMatch(/warranty_slips/);
  });
  it('wants an owner and the main tables', () => {
    const a = good(); a.tables.admins = [{ user_id: U('1'), role: 'staff' }]; expect(checkArchive(a).problems.join(' ')).toMatch(/no owner/);
    const b = good(); delete (b.tables as Record<string, unknown>).profiles; expect(checkArchive(b).problems.join(' ')).toMatch(/profiles\.json is missing/);
  });
  it('finds a duplicated id', () => {
    const a = good(); a.tables.listings.push({ id: 'L1' }); a.manifest.counts.listings = 3;
    expect(checkArchive(a).problems.join(' ')).toMatch(/the id L1 appears twice/);
  });
  it('wants every photo file, unless the backup says it skipped some on purpose', () => {
    const a = good(); a.photoFiles = [];
    expect(checkArchive(a).problems.join(' ')).toMatch(/1 photo file/);
    a.manifest.photos.skipped = 1;
    expect(checkArchive(a).problems).toEqual([]); expect(checkArchive(a).warnings.join(' ')).toMatch(/1 photo file/);
  });
  it('builds restore SQL in order, in one transaction, safe for awkward text', () => {
    const a = good(); a.tables.listings[0].notes = 'a $tt$ tag, a quote \' and "double"';
    const sql = restoreSql(a.tables);
    expect(sql.startsWith('begin;')).toBe(true); expect(sql.trimEnd().endsWith('commit;')).toBe(true);
    expect(sql).toContain('session_replication_role = replica');
    const order = ORDER.filter((t) => a.tables[t]).map((t) => sql.indexOf(`tt_load('${t}'`));
    expect(order.every((i) => i > 0)).toBe(true); expect([...order].sort((x, y) => x - y)).toEqual(order);
    expect(sql).toContain('$ttx$'); // the quote tag was lengthened because the text contains $tt$
    expect(sql).not.toMatch(/password/i);
  });
});
