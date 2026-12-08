export interface Model { n: string; y: number; s: string[] }

const S = { a: '64 GB/128 GB/256 GB', b: '128 GB/256 GB/512 GB', c: '128 GB/256 GB/512 GB/1 TB', d: '64 GB/128 GB', e: '128 GB/256 GB', f: '256 GB/512 GB/1 TB', g: '256 GB/512 GB/1 TB/2 TB' };
const m = (n: string, y: number, s: string): Model => ({ n, y, s: s.split('/') });

export const CAT: Record<string, Model[]> = {
  Apple: [m('iPhone 17 Pro Max', 2025, S.g), m('iPhone 17 Pro', 2025, S.f), m('iPhone Air', 2025, S.f), m('iPhone 17', 2025, '256 GB/512 GB'), m('iPhone 16e', 2025, S.b),
    m('iPhone 16 Pro Max', 2024, S.f), m('iPhone 16 Pro', 2024, S.c), m('iPhone 16 Plus', 2024, S.b), m('iPhone 16', 2024, S.b),
    m('iPhone 15 Pro Max', 2023, S.f), m('iPhone 15 Pro', 2023, S.c), m('iPhone 15 Plus', 2023, S.b), m('iPhone 15', 2023, S.b),
    m('iPhone 14 Pro Max', 2022, S.c), m('iPhone 14 Pro', 2022, S.c), m('iPhone 14 Plus', 2022, S.b), m('iPhone 14', 2022, S.b), m('iPhone SE (3rd gen)', 2022, S.a),
    m('iPhone 13 Pro Max', 2021, S.c), m('iPhone 13 Pro', 2021, S.c), m('iPhone 13', 2021, S.b), m('iPhone 13 mini', 2021, S.b),
    m('iPhone 12 Pro Max', 2020, S.b), m('iPhone 12 Pro', 2020, S.b), m('iPhone 12', 2020, S.a), m('iPhone 11', 2019, S.a)],
  Samsung: [m('Galaxy S25 Ultra', 2025, S.c), m('Galaxy S25+', 2025, S.b), m('Galaxy S25', 2025, S.b), m('Galaxy S25 Edge', 2025, '256 GB/512 GB'), m('Galaxy S25 FE', 2025, S.b),
    m('Galaxy Z Fold7', 2025, S.f), m('Galaxy Z Flip7', 2025, '256 GB/512 GB'), m('Galaxy A56', 2025, S.b),
    m('Galaxy S24 Ultra', 2024, S.c), m('Galaxy S24+', 2024, S.b), m('Galaxy S24', 2024, S.b), m('Galaxy S24 FE', 2024, S.b),
    m('Galaxy Z Fold6', 2024, S.f), m('Galaxy Z Flip6', 2024, '256 GB/512 GB'), m('Galaxy A55', 2024, S.b), m('Galaxy A35', 2024, S.b),
    m('Galaxy S23 Ultra', 2023, S.f), m('Galaxy S23+', 2023, '256 GB/512 GB'), m('Galaxy S23', 2023, '128 GB/256 GB/512 GB'),
    m('Galaxy Z Fold5', 2023, S.f), m('Galaxy Z Flip5', 2023, '256 GB/512 GB'), m('Galaxy A54', 2023, S.e),
    m('Galaxy S22 Ultra', 2022, S.c), m('Galaxy S22', 2022, S.e), m('Galaxy A53', 2022, S.e)],
  Google: [m('Pixel 10 Pro XL', 2025, S.g), m('Pixel 10 Pro', 2025, S.f), m('Pixel 10', 2025, S.e), m('Pixel 9 Pro XL', 2024, S.f), m('Pixel 9 Pro', 2024, S.f), m('Pixel 9', 2024, S.e), m('Pixel 9a', 2025, S.e),
    m('Pixel 8 Pro', 2023, S.f), m('Pixel 8', 2023, S.e), m('Pixel 8a', 2024, S.e), m('Pixel 7 Pro', 2022, S.b), m('Pixel 7', 2022, S.e), m('Pixel 7a', 2023, '128 GB'), m('Pixel 6a', 2022, '128 GB')],
  Xiaomi: [m('Xiaomi 15 Ultra', 2025, S.f), m('Xiaomi 15', 2025, S.f), m('Xiaomi 14T Pro', 2024, S.f), m('Xiaomi 14', 2024, S.f), m('Redmi Note 14 Pro+', 2025, S.b), m('Redmi Note 13 Pro+', 2024, S.b), m('Redmi Note 13', 2024, S.e), m('POCO F7', 2025, S.b), m('POCO X7 Pro', 2025, S.b), m('POCO F6', 2024, S.b), m('Redmi 13C', 2023, S.d)],
  OPPO: [m('Find X8 Pro', 2024, S.f), m('Find X8', 2024, S.f), m('Reno13 Pro', 2025, S.f), m('Reno13', 2025, S.f), m('Reno12', 2024, S.f), m('Reno11', 2023, S.f), m('A5 Pro', 2025, S.b), m('A79', 2023, S.e)],
  vivo: [m('X200 Pro', 2024, S.f), m('X200', 2024, S.f), m('V40', 2024, S.f), m('V30', 2024, S.f), m('Y28', 2024, S.b), m('Y100', 2024, S.e)],
  realme: [m('GT 7 Pro', 2024, S.f), m('GT 6', 2024, S.f), m('12 Pro+', 2024, S.f), m('C75', 2024, S.b), m('Narzo 70 Pro', 2024, S.e)],
  Other: [],
};
export const BRANDS = Object.keys(CAT);
export const CONDS: Record<string, string> = { A: 'A – Like new', B: 'B – Light wear', C: 'C – Heavy wear / cracked' };
export const COLORS = ['#2c52a8', '#c0392b', '#16a085', '#8e44ad', '#d35400', '#2c3e50', '#27ae60', '#e84393'];
export const STORAGES = ['64 GB', '128 GB', '256 GB', '512 GB', '1 TB', '2 TB'];
