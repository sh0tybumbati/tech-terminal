import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/** True when the build has Supabase credentials; otherwise the app runs the localStorage demo. */
export const hasSupabase = !!(url && key);
export const supabaseUrl = url ?? '';
export const supabaseKey = key ?? '';
export const sb = hasSupabase ? createClient(url!, key!) : null;

/** Where auth emails and OAuth sign-ins send people back to. */
export const siteUrl = () => location.origin + import.meta.env.BASE_URL;
