/**
 * Supabase connection for online play. The project URL and the publishable key are public by
 * design (row-level security protects the data), so they ship in the client bundle.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_KEY as KEY, SUPABASE_URL as URL } from './config';

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!URL || !KEY) throw new Error('Online play is not configured');
  client ??= createClient(URL, KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    realtime: { params: { eventsPerSecond: 20 } },
  });
  return client;
}

/**
 * Accounts are username + password only: no email is collected. Supabase Auth needs an email,
 * so each username maps to a fixed address on a reserved domain that never receives mail.
 * The catch: a forgotten password cannot be reset by email.
 */
export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@players.kibitz.invalid`;
}

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;

/** Loose email shape check; the server has the final say. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Sign-in accepts an email, or the username of an account made before email sign-up. */
export function loginEmail(identifier: string): string {
  const id = identifier.trim();
  return id.includes('@') ? id.toLowerCase() : usernameToEmail(id);
}
