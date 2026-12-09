// "Where am I, and how far is this phone?" Shared by the board, the filters and the detail view.
import type { Listing } from './types';
import { gate, myProfile, sellerCity } from './state';
import { distanceKm, findPlace, type Place } from './places';

/** The area distances are measured from: the one picked on the board, else the signed-in person's profile city. */
export const originPlace = (): Place | null => findPlace(gate.f.near) ?? findPlace(myProfile()?.city);

/** Km from the origin to a listing's meet-up area, or null when either is unknown. */
export function kmFrom(l: Listing, origin: Place | null = originPlace()): number | null {
  const p = findPlace(sellerCity(l));
  return origin && p ? distanceKm(origin, p) : null;
}

/** Higher is nearer. Listings in places we cannot place sort after everything else; with no origin all tie. */
export const nearScore = (l: Listing): number => { const k = kmFrom(l); return k == null ? -1e9 : -k; };

/** The distance lookup for `passes()`, or undefined when there is no origin (so a distance filter does nothing). */
export function whereFilter(): ((l: Listing) => number | null) | undefined {
  const o = originPlace();
  return o ? (l) => kmFrom(l, o) : undefined;
}
