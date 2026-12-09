export interface Listing {
  id: string;
  brand: string;
  model: string;
  year: number;
  storage: string;
  condition: string; // 'A' | 'B' | 'C'
  battery: number | null;
  price: number;
  prevPrice?: number;
  droppedAt?: number;
  color?: string;
  notes?: string;
  city?: string;
  contact?: string;
  seller?: string;
  sellerId: string;
  tested: boolean;
  unlocked: boolean;
  box: boolean;
  status: 'active' | 'sold';
  soldAt?: number;
  createdAt: number;
  updatedAt?: number;
  np?: number; // number of photos
  demo?: boolean;
}

export interface Profile {
  name: string;
  city?: string;
  contact?: string;
  bio?: string;
  color?: string;
  joined?: number;
  demo?: boolean; // seeded demo seller (never expires)
}

export interface Review { stars: number; text?: string; ts: number }
/** reviews[reviewerId][sellerId] */
export type Reviews = Record<string, Record<string, Review>>;

export interface Report {
  id: string; listingId: string; model: string; sellerId: string;
  reason: string; detail: string; by: string; ts: number;
}

export type Sort = 'new' | 'low' | 'high' | 'near';
export interface Filters {
  min: string; max: string; conds: string[]; batt: string;
  unlocked: boolean; tested: boolean; photos: boolean;
  storage: string; brand: string; sort: Sort;
}
export interface SavedSearch { id: string; name: string; q: string; f: Filters; ts: number }

/** Everything the UI needs from a data layer. The demo implements it on localStorage. */
export interface Backend {
  save(l: Listing): Promise<void>;
  remove(l: Listing): Promise<void>;
  setPhotos(id: string, imgs: string[]): Promise<void>;
  getPhotos(id: string): Promise<string[]>;
  saveProfile(p: Profile): Promise<void>;
  saveReview(sellerId: string, r: Review): Promise<void>;
  report(l: Listing, reason: string, detail: string): Promise<void>;
  hide(id: string, reason: string): Promise<void>;
  clearReport(id: string): Promise<void>;
  saveFavs(ids: string[]): Promise<void>;
  saveSearches(list: SavedSearch[]): Promise<void>;
  deleteMine(): Promise<void>;
  /** Re-read the moderator inbox (live backend only). */
  refreshReports?(): Promise<void>;
}
