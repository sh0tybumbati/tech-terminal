// Philippine cities with approximate city-centre coordinates, used only for coarse "near me" sorting and filtering.
// Positions are deliberately low precision (about 1 km): people share a city, never an address.
export interface Place { name: string; lat: number; lng: number }

// [name, lat, lng, ...aliases]
const RAW: [string, number, number, ...string[]][] = [
  // Metro Manila
  ['Manila', 14.60, 120.98, 'manila city', 'metro manila', 'ncr', 'intramuros', 'sampaloc', 'binondo'],
  ['Quezon City', 14.68, 121.04, 'qc', 'cubao', 'diliman', 'katipunan', 'eastwood', 'fairview', 'novaliches', 'commonwealth'],
  ['Caloocan', 14.65, 120.97],
  ['Makati', 14.55, 121.02, 'ayala', 'poblacion makati', 'rockwell'],
  ['Pasig', 14.58, 121.08, 'ortigas', 'kapitolyo'],
  ['Taguig', 14.52, 121.05, 'bgc', 'bonifacio global city', 'fort bonifacio'],
  ['Mandaluyong', 14.58, 121.03, 'shaw'],
  ['San Juan', 14.60, 121.03, 'greenhills'],
  ['Marikina', 14.65, 121.10],
  ['Parañaque', 14.48, 121.02, 'bf homes'],
  ['Las Piñas', 14.45, 120.98],
  ['Muntinlupa', 14.41, 121.04, 'alabang', 'filinvest'],
  ['Pasay', 14.54, 121.00, 'mall of asia', 'moa'],
  ['Valenzuela', 14.70, 120.98],
  ['Malabon', 14.66, 120.96],
  ['Navotas', 14.67, 120.94],
  ['Pateros', 14.54, 121.07],
  // around Metro Manila
  ['Antipolo', 14.59, 121.18],
  ['Cainta', 14.58, 121.12],
  ['Taytay', 14.57, 121.13],
  ['San Mateo', 14.70, 121.12],
  ['Rodriguez', 14.73, 121.14, 'montalban'],
  ['San Jose del Monte', 14.81, 121.05, 'sjdm'],
  ['Meycauayan', 14.74, 120.96],
  ['Marilao', 14.76, 120.95],
  ['Malolos', 14.84, 120.81],
  ['Baliuag', 14.95, 120.90],
  ['Bacoor', 14.46, 120.94],
  ['Imus', 14.43, 120.94],
  ['Dasmariñas', 14.33, 120.94, 'dasma'],
  ['Cavite City', 14.48, 120.90],
  ['General Trias', 14.39, 120.88],
  ['Kawit', 14.44, 120.90],
  ['Tagaytay', 14.11, 120.96],
  ['Biñan', 14.34, 121.08],
  ['Santa Rosa', 14.31, 121.11],
  ['San Pedro', 14.36, 121.06],
  ['Cabuyao', 14.28, 121.12],
  ['Calamba', 14.21, 121.17],
  ['Los Baños', 14.17, 121.24],
  ['San Pablo', 14.07, 121.33],
  ['Tanauan', 14.09, 121.15],
  ['Lipa', 13.94, 121.16],
  ['Batangas City', 13.76, 121.06, 'batangas'],
  ['Lucena', 13.94, 121.62],
  // rest of Luzon
  ['San Fernando (Pampanga)', 15.03, 120.69, 'san fernando pampanga'],
  ['Angeles', 15.15, 120.59],
  ['Mabalacat', 15.22, 120.57],
  ['Olongapo', 14.83, 120.28],
  ['Balanga', 14.68, 120.54],
  ['Tarlac City', 15.48, 120.60, 'tarlac'],
  ['Cabanatuan', 15.49, 120.97],
  ['Gapan', 15.31, 120.95],
  ['Baguio', 16.41, 120.59],
  ['Dagupan', 16.04, 120.33],
  ['San Fernando (La Union)', 16.62, 120.32, 'san fernando la union'],
  ['Laoag', 18.20, 120.59],
  ['Vigan', 17.57, 120.39],
  ['Tuguegarao', 17.61, 121.73],
  ['Santiago', 16.69, 121.55, 'santiago isabela'],
  ['Ilagan', 17.15, 121.89],
  ['Calapan', 13.41, 121.18],
  ['Puerto Princesa', 9.74, 118.74, 'palawan'],
  ['Naga', 13.62, 123.18, 'naga camarines sur'],
  ['Legazpi', 13.14, 123.74],
  ['Sorsogon City', 12.97, 124.00, 'sorsogon'],
  // Visayas
  ['Cebu City', 10.32, 123.89, 'cebu'],
  ['Mandaue', 10.32, 123.94],
  ['Lapu-Lapu', 10.31, 123.95, 'lapu lapu', 'mactan'],
  ['Talisay (Cebu)', 10.26, 123.84, 'talisay'],
  ['Danao', 10.52, 124.03],
  ['Toledo', 10.38, 123.64],
  ['Bogo', 11.05, 124.00],
  ['Iloilo City', 10.72, 122.56, 'iloilo'],
  ['Bacolod', 10.68, 122.95],
  ['Roxas City', 11.59, 122.75, 'roxas'],
  ['Kalibo', 11.70, 122.37],
  ['Tacloban', 11.24, 125.00],
  ['Ormoc', 11.00, 124.61],
  ['Catbalogan', 11.78, 124.88],
  ['Dumaguete', 9.31, 123.31],
  ['Tagbilaran', 9.65, 123.85, 'bohol'],
  // Mindanao
  ['Davao City', 7.07, 125.61, 'davao'],
  ['Tagum', 7.45, 125.81],
  ['Panabo', 7.31, 125.68],
  ['Digos', 6.75, 125.35],
  ['Cagayan de Oro', 8.48, 124.65, 'cdo'],
  ['Iligan', 8.23, 124.24],
  ['Ozamiz', 8.15, 123.84],
  ['Oroquieta', 8.48, 123.80],
  ['Valencia (Bukidnon)', 7.91, 125.09, 'valencia'],
  ['Malaybalay', 8.16, 125.13],
  ['Zamboanga City', 6.92, 122.08, 'zamboanga'],
  ['Pagadian', 7.83, 123.44],
  ['Dipolog', 8.59, 123.34],
  ['General Santos', 6.11, 125.17, 'gensan', 'gen san'],
  ['Koronadal', 6.50, 124.85],
  ['Kidapawan', 7.01, 125.09],
  ['Cotabato City', 7.22, 124.25, 'cotabato'],
  ['Marawi', 8.00, 124.29],
  ['Butuan', 8.95, 125.54],
  ['Cabadbaran', 9.12, 125.53],
  ['Surigao City', 9.78, 125.49, 'surigao'],
  ['Bislig', 8.21, 126.32],
];

export const PLACES: Place[] = RAW.map(([name, lat, lng]) => ({ name, lat, lng }));

/** Lower-case, accents removed, "city" and "city of" dropped, punctuation collapsed. */
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\bcity of\b/g, ' ')
  .replace(/\(.*?\)/g, (m) => ' ' + m.slice(1, -1) + ' ').replace(/[.,;/()-]/g, ' ').replace(/\bcity\b/g, ' ').replace(/\s+/g, ' ').trim();

const index = new Map<string, Place>();
RAW.forEach(([name, , , ...aka], i) => {
  for (const k of [name, ...aka]) { const key = norm(k); if (key && !index.has(key)) index.set(key, PLACES[i]); }
});
// longest keys first so "san fernando pampanga" beats a shorter key it contains; 4+ letters to avoid accidents
const keysByLength = [...index.keys()].filter((k) => k.length >= 4).sort((a, b) => b.length - a.length);
const memo = new Map<string, Place | null>();

/** Match free text ("QC", "BGC, Taguig", "Greenhills San Juan", "Dasmarinas") to a known place, or null. */
export function findPlace(text: string | undefined | null): Place | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;
  const hit = memo.get(raw);
  if (hit !== undefined) return hit;
  let found: Place | null = index.get(norm(raw)) ?? null;
  if (!found) for (const part of raw.split(/[,/;]/)) { found = index.get(norm(part)) ?? null; if (found) break; }
  if (!found) {
    const padded = ' ' + norm(raw) + ' ';
    const k = keysByLength.find((x) => padded.includes(' ' + x + ' '));
    if (k) found = index.get(k) ?? null;
  }
  memo.set(raw, found);
  return found;
}

/** Great-circle distance in km between two places (approximate, city centre to city centre). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** The listed place closest to a coordinate. Used so a device position is reduced to a city on the device itself. */
export function nearestPlace(lat: number, lng: number): Place {
  let best = PLACES[0], bd = Infinity;
  for (const p of PLACES) { const d = distanceKm(p, { lat, lng }); if (d < bd) { bd = d; best = p; } }
  return best;
}

/** "same area", "≈ 7 km", "≈ 570 km". */
export const kmLabel = (km: number) => km < 3 ? 'same area' : '≈ ' + Math.round(km) + ' km';
