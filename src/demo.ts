import data from './data/demo_data.json';
import type { Listing } from './types';

// Row format: [brand, model, year, storage, condition, battery, price, colour, (unused), minutesAgo, unlocked, box]
type Row = [string, string, number, string, string, number | null, number, string, string, number, number, number];
const DEMO_ROWS = data.rows as unknown as Row[];

/** Sample stock for the offline demo and for seeding a fresh store. */
export function seedDemo(): Listing[] {
  const now = Date.now();
  return DEMO_ROWS.map((r, i) => ({
    id: 'demo-' + (i + 1), brand: r[0], model: r[1], year: r[2], storage: r[3], condition: r[4], battery: r[5], price: r[6], color: r[7],
    notes: 'Sample phone – not real stock.', tested: true, unlocked: !!r[10], box: !!r[11],
    status: 'active' as const, createdAt: now - r[9] * 60000, sample: true,
  }));
}
