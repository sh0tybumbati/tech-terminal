import data from './data/demo_data.json';
import type { Listing, Profile, Reviews } from './types';

// Row format: [brand, model, year, storage, condition, battery, price, colour, sellerId, minutesAgo, unlocked, box]
type Row = [string, string, number, string, string, number | null, number, string, string, number, number, number];

export const DEMO_PROFILES = data.profiles as Record<string, Profile>;
export const DEMO_REVIEWS = data.reviews as Reviews;
const DEMO_ROWS = data.rows as unknown as Row[];

export function seedDemo(): Listing[] {
  const now = Date.now();
  return DEMO_ROWS.map((r, i) => ({
    id: 'demo-' + (i + 1), brand: r[0], model: r[1], year: r[2], storage: r[3], condition: r[4], battery: r[5], price: r[6], color: r[7],
    sellerId: r[8], seller: DEMO_PROFILES[r[8]]?.name || 'Seller', contact: 'Viber 0900 000 0000 (demo)',
    notes: 'Demo listing – not a real phone.', tested: true, unlocked: !!r[10], box: !!r[11],
    status: 'active' as const, createdAt: now - r[9] * 60000, demo: true,
  }));
}
