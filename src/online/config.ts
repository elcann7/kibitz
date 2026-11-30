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

/**
 * The signed-in username, cached so the header can show the account without loading the
 * Supabase library. Updated by the online store; ACCOUNT_EVENT tells the header to re-read it.
 */
const ACCOUNT_KEY = 'kibitz:account';
export const ACCOUNT_EVENT = 'kibitz:account';

export function readAccountName(): string | null {
  try {
    return localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function rememberAccountName(name: string | null): void {
  try {
    if (name) localStorage.setItem(ACCOUNT_KEY, name);
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    // private mode: the header just shows the generic account icon
  }
  window.dispatchEvent(new Event(ACCOUNT_EVENT));
}
