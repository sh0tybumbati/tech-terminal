// The one place that decides which data layer the UI talks to: Supabase when the build has credentials
// (see .env), otherwise the localStorage demo.
import type { Backend } from '../types';
import { hasSupabase } from '../supabase';
import { localBackend, startLocal } from './local';
import { supabaseBackend, startSupabase } from './supabase';
import { toast } from '../util';

export const backend: Backend = hasSupabase ? supabaseBackend : localBackend;

export async function startBackend() {
  if (!hasSupabase) return startLocal();
  try {
    await startSupabase();
  } catch (e) {
    console.error(e);
    startLocal();
    toast('Couldn’t reach the live board – showing the offline demo.');
  }
}
