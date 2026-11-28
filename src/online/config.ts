/** Cheap checks that do not load the Supabase library (safe to import from the main bundle). */
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const onlineConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

/** True when a Supabase session is stored in this browser (no network). */
export function hasStoredSession(): boolean {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith('sb-') && k.endsWith('-auth-token'));
  } catch {
    return false;
  }
}
