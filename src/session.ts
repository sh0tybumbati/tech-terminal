// Sign-in plumbing (live backend only). The UI for it is views/auth.ts.
import type { Provider } from '@supabase/supabase-js';
import { sb, siteUrl, supabaseKey, supabaseUrl } from './supabase';
import { friendlyError } from './backend/mapping';

const client = () => { if (!sb) throw new Error('Sign-in is not available in the offline demo.'); return sb; };
async function ok<T extends { error: { message: string } | null }>(p: PromiseLike<T>): Promise<T> {
  const r = await p;
  if (r.error) throw new Error(friendlyError(r.error.message));
  return r;
}

/** Something to run once sign-in finishes (e.g. "open the post form"). */
let pending: (() => void) | null = null;
export const setPending = (fn: (() => void) | null | undefined) => { pending = fn ?? null; };
export const takePending = () => { const f = pending; pending = null; return f; };

export const sendEmailCode = (email: string) =>
  ok(client().auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: siteUrl() } }));
export const verifyEmailCode = (email: string, token: string) =>
  ok(client().auth.verifyOtp({ email, token: token.trim(), type: 'email' }));
export const passwordSignIn = (email: string, password: string) => ok(client().auth.signInWithPassword({ email, password }));
export const passwordSignUp = (email: string, password: string) =>
  ok(client().auth.signUp({ email, password, options: { emailRedirectTo: siteUrl() } }));
export const sendPasswordReset = (email: string) => ok(client().auth.resetPasswordForEmail(email, { redirectTo: siteUrl() }));
export const setNewPassword = (password: string) => ok(client().auth.updateUser({ password }));
export const oauthSignIn = (provider: Provider) =>
  ok(client().auth.signInWithOAuth({ provider, options: { redirectTo: siteUrl() } }));
export const signOut = () => ok(client().auth.signOut());

// Facebook login is wired up but hidden until the Meta app can go Live (set VITE_ENABLE_FACEBOOK=1 at build time).
const facebookOn = import.meta.env.VITE_ENABLE_FACEBOOK === '1';
export interface Providers { google: boolean; facebook: boolean }
let providers: Promise<Providers> | null = null;
/** Which social logins are switched on in the Supabase project (so we only show working buttons). */
export function enabledProviders(): Promise<Providers> {
  providers ??= fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseKey } })
    .then((r) => r.json() as Promise<{ external?: Record<string, boolean> }>)
    .then((s) => ({ google: !!s.external?.google, facebook: facebookOn && !!s.external?.facebook }))
    .catch(() => ({ google: false, facebook: false }));
  return providers;
}
