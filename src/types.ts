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
  tested: boolean;
  unlocked: boolean;
  box: boolean;
  status: 'active' | 'reserved' | 'sold'; // reserved = on hold for a customer
  warranty?: string;
  soldAt?: number;
  /** Set when the team removed it; it stays restorable for 30 days. Only the team ever receives such phones. */
  removedAt?: number;
  /** While reserved: when the hold ends (the phone is for sale again after that). No value = until released by hand. */
  holdUntil?: number;
  createdAt: number;
  updatedAt?: number;
  np?: number; // number of photos
  /** Placeholder stock that is not a real phone; the store can clear it out in one go. */
  sample?: boolean;
}

/** A signed-in customer (or, for staff, any customer they are talking to). */
export interface Profile {
  name: string;
  contact?: string;
  color?: string;
  joined?: number;
}

export interface Message { id: string; threadId: string; senderId: string; body: string; ts: number; read: boolean }
/** One conversation between a customer and the store, about one phone. Any admin can answer it. */
export interface Thread {
  id: string; listingId: string; customerId: string; createdAt: number;
  lastAt: number; last: string; /** The latest message was written by the store (as opposed to the customer). */ lastFromStore: boolean;
  /** Messages the viewer has not read yet: for a customer, store replies; for an admin, customer messages. */
  unread: number;
}
/** An admin as listed on the Team tab. */
export interface TeamMember { id: string; email: string; name?: string; role: 'owner' | 'staff'; twoStep?: boolean }

export type Sort = 'new' | 'old' | 'year-desc' | 'year-asc' | 'size-desc' | 'size-asc' | 'low' | 'high' | 'model-asc' | 'model-desc';
export interface Filters {
  min: string; max: string; conds: string[]; batt: string;
  unlocked: boolean; tested: boolean; photos: boolean;
  storage: string; brand: string; sort: Sort;
}
export interface SavedSearch { id: string; name: string; q: string; f: Filters; ts: number }

export interface ActivityEntry { id: string; at: number; who: string; action: string; subject?: string; detail?: string }
/** A warranty boarding pass: a snapshot of one sale. */
export interface Slip {
  id: string; code: string; listingId?: string; customerId?: string;
  name: string; email?: string;
  brand: string; model: string; storage?: string; color?: string; imei?: string; price?: number;
  soldAt: number; label: string; days: number; expiresAt: number;
  emailedAt?: number; emailError?: string;
  /** Set when the sale was cancelled or returned. The pass stays on record but no longer counts. */
  voidedAt?: number; voidReason?: VoidReason; voidNote?: string; voidedBy?: string;
}
export type VoidReason = 'mistake' | 'returned' | 'refunded' | 'other';
/** A note the team logged against a pass (a repair, a replacement, a refused claim). Customers never see these. */
export interface Claim { id: string; slipId: string; note: string; by: string; at: number }
/** The store's public details. `hours` maps a weekday (mon..sun) to [open, close] as "HH:MM"; a missing day is closed. */
export interface ShopInfo { address: string; mapUrl: string; phone: string; hours: Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', [string, string]>>; payments: string[]; note: string }
/** Two-step sign-in with an authenticator app. `supported` is false in the offline demo. */
export interface MfaStatus { supported: boolean; enabled: boolean; /** signed in with a password only, and a code is still needed */ stepNeeded: boolean }
export interface MfaEnrollment { factorId: string; qr: string; secret: string }
export interface SaleInput { listingId: string; customerId?: string; name?: string; email?: string; days: number; label: string }
export interface EmailResult { sent: boolean; reason?: string }
export interface PrivateInfo { imei?: string; cost?: number; note?: string }

/** Everything the UI needs from a data layer. The demo implements it on localStorage. */
export interface Backend {
  // stock (admins only)
  save(l: Listing): Promise<void>;
  /** Hides the phone from customers. The team can restore it for 30 days; after that it is deleted for good. */
  remove(l: Listing): Promise<void>;
  restore(l: Listing): Promise<void>;
  /** Deletes removed phones for good: the given ones, or (no ids) those removed more than 30 days ago. */
  purgeRemoved(ids?: string[]): Promise<void>;
  /** Re-reads the stock from the server (a hidden phone sends customers no live event, so they poll). */
  refresh(): Promise<void>;
  setPhotos(id: string, imgs: string[]): Promise<void>;
  getPhotos(id: string): Promise<string[]>;
  /** IMEI, cost and an internal note: admins only (a separate table the database hides from everyone else). */
  getPrivate(id: string): Promise<PrivateInfo>;
  savePrivate(id: string, p: PrivateInfo): Promise<void>;
  /** Every phone's private details at once (stats and the CSV export). */
  privateAll(): Promise<Record<string, PrivateInfo>>;
  /** Public store details (address, hours, payments). Anyone reads; admins save. */
  shopInfo(): Promise<ShopInfo>;
  saveShopInfo(s: ShopInfo): Promise<void>;
  /** The team's shared quick replies as [label, text]; null when the team has not saved any yet (admins only). */
  quickReplies(): Promise<[string, string][] | null>;
  saveQuickReplies(list: [string, string][]): Promise<void>;
  // customers
  saveProfile(p: Profile): Promise<void>;
  saveFavs(ids: string[]): Promise<void>;
  saveSearches(list: SavedSearch[]): Promise<void>;
  deleteMine(): Promise<void>;
  // chat with the store
  /** Find or start my conversation with the store about a phone; resolves to the thread id. */
  openThread(listingId: string): Promise<string>;
  /** Fetch the full message history of one thread into `state.messages`. */
  loadMessages(threadId: string): Promise<void>;
  sendMessage(threadId: string, body: string): Promise<void>;
  /** Mark everything the other side wrote in this thread as read. */
  markRead(threadId: string): Promise<void>;
  /** Admins only: remove a conversation (spam, or finished business). */
  deleteThread(threadId: string): Promise<void>;
  // team (admins only)
  team(): Promise<TeamMember[]>;
  /** Warranty passes: a customer gets their own, an admin gets all. */
  slips(): Promise<Slip[]>;
  /** Sell a phone to a buyer and issue their pass (marks the phone sold). */
  issueSlip(s: SaleInput): Promise<Slip>;
  /** Cancel or return a sale. Any admin within 24 hours of the sale, an owner at any time. */
  voidSlip(id: string, reason: VoidReason, note: string, relist: boolean): Promise<Slip>;
  /** Email a pass to its buyer (admins). Not sent when email is not set up yet. */
  /** Claim notes for one pass, newest first, and how many each pass has (admins only). */
  claims(slipId: string): Promise<Claim[]>;
  claimCounts(): Promise<Record<string, number>>;
  addClaim(slipId: string, note: string): Promise<void>;
  emailSlip(id: string): Promise<EmailResult>;
  /** Who changed what (admins only), newest first. */
  activity(): Promise<ActivityEntry[]>;
  /** Owners only. `owner` makes them an owner; without it they become (or stay) staff. */
  setAdmin(email: string, on: boolean, owner?: boolean): Promise<void>;
  /** Email alerts (new phones that match a saved search, price drops on saved phones). `supported` is false in the offline demo. */
  alertsStatus(): Promise<{ supported: boolean; on: boolean }>;
  setAlerts(on: boolean): Promise<void>;
  mfaStatus(): Promise<MfaStatus>;
  /** Start turning it on: returns the QR code and key to put in the authenticator app. */
  mfaEnroll(): Promise<MfaEnrollment>;
  /** Finish turning it on with the first code from the app. */
  mfaActivate(factorId: string, code: string): Promise<void>;
  /** Second step of signing in. Reloads the admin data once it passes. */
  mfaVerify(code: string): Promise<void>;
  mfaDisable(): Promise<void>;
  /** Eight new one-time recovery codes (the old ones stop working). Shown once. Needs a session that passed the second step. */
  mfaRecoveryCodes(): Promise<string[]>;
  mfaRecoveryLeft(): Promise<number>;
  /** Use a recovery code: turns two-step sign-in off for this account. Resolves false for a wrong code. */
  mfaRecover(code: string): Promise<boolean>;
  /** Owner only: remove a teammate's authenticator (lost phone). */
  resetMfa(email: string): Promise<void>;
}
