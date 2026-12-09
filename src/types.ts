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
  /** Why a moderator hid it (only ever present for the seller and for moderators). */
  hiddenReason?: string;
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
  id: string; listingId: string; brand?: string; price?: number; model: string; sellerId: string;
  reason: string; detail: string; by: string; ts: number;
}

export interface ModAction { id: string; by: string; action: 'hide' | 'unhide' | 'dismiss' | 'suspend' | 'reinstate'; subject: string; reason: string; ts: number }
export interface Suspension { userId: string; reason: string; ts: number }

export interface Message { id: string; threadId: string; senderId: string; body: string; ts: number; read: boolean }
/** One conversation about one listing between a buyer and the listing's seller. */
export interface Thread {
  id: string; listingId: string; buyerId: string; sellerId: string; createdAt: number;
  lastAt: number; last: string; lastBy: string; unread: number; sellerReplied: boolean;
}

export type Sort = 'new' | 'old' | 'year-desc' | 'year-asc' | 'size-desc' | 'size-asc' | 'low' | 'high' | 'model-asc' | 'model-desc' | 'near';
export interface Filters {
  min: string; max: string; conds: string[]; batt: string;
  unlocked: boolean; tested: boolean; photos: boolean;
  storage: string; brand: string; sort: Sort;
  /** Area distances are measured from (a place name; '' = use the profile city) and the radius in km ('' = any). */
  near: string; within: string;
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
  unhide(id: string): Promise<void>;
  /** Close every open report on a listing without hiding it. */
  dismissReports(listingId: string): Promise<void>;
  /** Suspend (hides their listings, blocks posting and chat) or reinstate a seller. */
  suspend(userId: string, on: boolean, reason?: string): Promise<void>;
  clearReport(id: string): Promise<void>;
  saveFavs(ids: string[]): Promise<void>;
  saveSearches(list: SavedSearch[]): Promise<void>;
  deleteMine(): Promise<void>;
  /** Find or start my conversation with a listing's seller; resolves to the thread id. */
  openThread(listingId: string): Promise<string>;
  /** Fetch the full message history of one thread into `state.messages`. */
  loadMessages(threadId: string): Promise<void>;
  sendMessage(threadId: string, body: string): Promise<void>;
  /** Mark everything the other person wrote in this thread as read. */
  markRead(threadId: string): Promise<void>;
  setBlocked(userId: string, blocked: boolean): Promise<void>;
  /** Re-read the moderator inbox (live backend only). */
  refreshReports?(): Promise<void>;
}
