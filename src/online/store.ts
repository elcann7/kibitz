/**
 * Online state: the signed-in player, friends, open challenges, active games and who is online.
 * Everything is kept fresh by one realtime channel per player (row-level security makes sure
 * a player only receives rows they take part in) plus a shared presence channel.
 */
import { create } from 'zustand';
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import type { TranslationKey } from '../i18n';
import { loginEmail, supabase, usernameToEmail } from './client';
import { SUPABASE_KEY, SUPABASE_URL, rememberAccountName } from './config';
import { useAppStore } from '../store/useAppStore';
import { switchAndSyncAccount } from '../services/syncCoordinator';
import {
  CHALLENGE_TTL_MS,
  type ChallengeRow,
  type FriendshipRow,
  type NewChallenge,
  type OnlineGameRow,
  type ProfileRow,
} from './types';

/** needsUsername: signed in with Google, but no Kibitz username chosen yet. */
type Status = 'idle' | 'loading' | 'signedOut' | 'needsUsername' | 'recovery' | 'signedIn';

interface OnlineState {
  status: Status;
  /** Whether "Continue with Google" is switched on for this project. */
  googleEnabled: boolean;
  me: ProfileRow | null;
  friendships: FriendshipRow[];
  challenges: ChallengeRow[];
  games: OnlineGameRow[];
  names: Record<string, string>;
  onlineIds: string[];
  /** Newest challenge someone sent me while I was here (drives the notification). */
  incoming: ChallengeRow | null;
  /** A game that just started from my challenge; the app opens it. */
  startedGameId: string | null;

  init(): Promise<void>;
  signUp(username: string, password: string): Promise<void>;
  signIn(username: string, password: string): Promise<void>;
  signInWithGoogle(): Promise<void>;
  signUpWithEmail(email: string, password: string, username: string): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  setNewPassword(password: string): Promise<void>;
  claimUsername(username: string): Promise<void>;
  signOut(): Promise<void>;
  refresh(): Promise<void>;
  sendFriendRequest(username: string): Promise<void>;
  respondFriendRequest(id: number, accept: boolean): Promise<void>;
  removeFriend(id: number): Promise<void>;
  createChallenge(c: NewChallenge): Promise<void>;
  acceptChallenge(id: string): Promise<string>;
  declineChallenge(id: string): Promise<void>;
  cancelChallenge(id: string): Promise<void>;
  dismissIncoming(): void;
  clearStartedGame(): void;
  rememberNames(ids: string[]): Promise<void>;
}

/** Maps Supabase/Postgres errors to a translation key the UI can show. */
export class OnlineError extends Error {
  constructor(public key: TranslationKey) {
    super(key);
  }
}

function toOnlineError(e: unknown): OnlineError {
  if (e instanceof OnlineError) return e;
  const msg = (e as { message?: string } | null)?.message ?? String(e);
  if (/user already registered/i.test(msg)) return new OnlineError('online.err.emailTaken');
  if (/already registered|already exists|duplicate key|username_taken/i.test(msg)) return new OnlineError('online.err.taken');
  if (/invalid.*email|email.*invalid/i.test(msg)) return new OnlineError('online.err.email');
  if (/bad_username/i.test(msg)) return new OnlineError('online.err.badUsername');
  if (/invalid login credentials/i.test(msg)) return new OnlineError('online.err.badLogin');
  if (/user not found/i.test(msg)) return new OnlineError('online.err.userNotFound');
  if (/cannot add yourself/i.test(msg)) return new OnlineError('online.err.self');
  if (/only challenge friends/i.test(msg)) return new OnlineError('online.err.notFriend');
  if (/expired|no longer open|challenge not found/i.test(msg)) return new OnlineError('online.err.challengeGone');
  if (/rate limit|security purposes|seconds/i.test(msg)) return new OnlineError('online.err.wait');
  if (/should be different/i.test(msg)) return new OnlineError('online.err.samePassword');
  if (/too many/i.test(msg)) return new OnlineError('online.err.tooMany');
  if (/password/i.test(msg)) return new OnlineError('online.err.password');
  if (/fetch|network|failed to/i.test(msg)) return new OnlineError('online.err.network');
  return new OnlineError('online.err.generic');
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) throw toOnlineError(error);
  return data as T;
}

let userChannel: RealtimeChannel | null = null;
let lobbyChannel: RealtimeChannel | null = null;
let safetyPoll: number | null = null;
let initPromise: Promise<void> | null = null;

/** Reads the project's public auth settings (no session needed) to see if Google sign-in is on. */
async function fetchGoogleEnabled(): Promise<boolean> {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY ?? '' } });
    if (!res.ok) return false;
    const json = (await res.json()) as { external?: { google?: boolean } };
    return json.external?.google === true;
  } catch {
    return false;
  }
}

function appSettingsReady(): Promise<void> {
  if (useAppStore.getState().initialized) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = useAppStore.subscribe((s) => {
      if (s.initialized) {
        stop();
        resolve();
      }
    });
  });
}

let stopUsernameWatch: (() => void) | null = null;

const RESET_PARAM = 'reset';

/**
 * The linked chess.com username lives on the account as well as in this browser, so a new
 * device (or a browser that cleared its data) gets it back after signing in.
 */
async function syncChesscomUsername(userId: string): Promise<void> {
  await appSettingsReady();
  const sb = supabase();
  const { data } = await sb.from('account_settings').select('chesscom_username').eq('id', userId).maybeSingle();
  const remote = ((data as { chesscom_username: string | null } | null)?.chesscom_username ?? '').trim();
  const local = useAppStore.getState().settings.username.trim();
  if (!local && remote) {
    await switchAndSyncAccount(remote);
  } else if (local && local.toLowerCase() !== remote.toLowerCase()) {
    await sb.rpc('set_chesscom_username', { p_username: local });
  }
  stopUsernameWatch?.();
  stopUsernameWatch = useAppStore.subscribe((s, prev) => {
    const next = s.settings.username.trim();
    if (s.initialized && next && next !== prev.settings.username.trim()) {
      void supabase().rpc('set_chesscom_username', { p_username: next });
    }
  });
}

function freshPending(rows: ChallengeRow[]): ChallengeRow[] {
  const cutoff = Date.now() - CHALLENGE_TTL_MS;
  return rows.filter((c) => c.status === 'pending' && Date.parse(c.created_at) > cutoff);
}

export const useOnlineStore = create<OnlineState>((set, get) => {
  async function loadProfile(userId: string): Promise<ProfileRow | null> {
    const { data } = await supabase().from('profiles').select('id, username').eq('id', userId).maybeSingle();
    return (data as ProfileRow | null) ?? null;
  }

  async function refreshFriends() {
    const { data } = await supabase().from('friendships').select('*').order('created_at');
    const rows = (data ?? []) as FriendshipRow[];
    set({ friendships: rows });
    await get().rememberNames(rows.flatMap((f) => [f.requester, f.addressee]));
  }

  async function refreshChallenges() {
    const since = new Date(Date.now() - CHALLENGE_TTL_MS).toISOString();
    const { data } = await supabase()
      .from('challenges')
      .select('*')
      .eq('status', 'pending')
      .gt('created_at', since)
      .order('created_at', { ascending: false });
    const rows = (data ?? []) as ChallengeRow[];
    set({ challenges: rows });
    await get().rememberNames(rows.flatMap((c) => [c.from_user, c.to_user]));
  }

  async function refreshGames() {
    const { data } = await supabase()
      .from('games')
      .select('*')
      .eq('status', 'active')
      .order('updated_at', { ascending: false });
    const rows = (data ?? []) as OnlineGameRow[];
    set({ games: rows });
    await get().rememberNames(rows.flatMap((g) => [g.white, g.black]));
  }

  function onChallengeChange(payload: RealtimePostgresChangesPayload<ChallengeRow>) {
    const me = get().me;
    const row = payload.new as Partial<ChallengeRow>;
    if (me && row && 'id' in row && row.id) {
      const c = row as ChallengeRow;
      if (payload.eventType === 'INSERT' && c.to_user === me.id && c.status === 'pending') {
        set({ incoming: c });
      }
      if (c.status === 'accepted' && c.from_user === me.id && c.game_id) {
        set({ startedGameId: c.game_id });
      }
      if (c.status !== 'pending' && get().incoming?.id === c.id) set({ incoming: null });
    }
    void refreshChallenges();
  }

  function subscribe(userId: string) {
    const sb = supabase();
    unsubscribe();
    userChannel = sb
      .channel(`player-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => void refreshFriends())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'challenges' }, onChallengeChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games' }, () => void refreshGames())
      // Database changes only flow a few seconds after SUBSCRIBED, once the server confirms the
      // Postgres subscription: catch up on anything that happened in between (and after reconnects).
      .on('system', {}, (payload: { extension?: string; status?: string }) => {
        if (payload.extension === 'postgres_changes' && payload.status === 'ok') void get().refresh();
      })
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') void get().refresh();
      });

    // Safety net in case a realtime event is ever lost (sleeping laptop, flaky mobile data).
    safetyPoll = window.setInterval(() => {
      if (document.visibilityState === 'visible') void get().refresh();
    }, 20_000);

    const lobby = sb.channel('lobby', { config: { presence: { key: userId } } });
    lobbyChannel = lobby;
    lobby
      .on('presence', { event: 'sync' }, () => set({ onlineIds: Object.keys(lobby.presenceState()) }))
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') void lobby.track({ since: Date.now() });
      });
  }

  function unsubscribe() {
    const sb = supabase();
    if (userChannel) void sb.removeChannel(userChannel);
    if (lobbyChannel) void sb.removeChannel(lobbyChannel);
    userChannel = null;
    lobbyChannel = null;
    if (safetyPoll !== null) window.clearInterval(safetyPoll);
    safetyPoll = null;
  }

  async function enterSession(userId: string) {
    const me = await loadProfile(userId);
    if (!me) {
      // A Google account that has not picked its Kibitz username yet.
      set({ status: 'needsUsername', me: null });
      return;
    }
    set({ status: 'signedIn', me, names: { ...get().names, [me.id]: me.username } });
    rememberAccountName(me.username);
    subscribe(userId);
    void syncChesscomUsername(userId).catch(() => {});
  }

  return {
    status: 'idle',
    googleEnabled: false,
    me: null,
    friendships: [],
    challenges: [],
    games: [],
    names: {},
    onlineIds: [],
    incoming: null,
    startedGameId: null,

    init() {
      initPromise ??= (async () => {
        set({ status: 'loading' });
        void fetchGoogleEnabled().then((googleEnabled) => set({ googleEnabled }));
        // The password-reset email links back to /online?reset=1 with a one-time session.
        const recovering = new URLSearchParams(window.location.search).has(RESET_PARAM);
        const sb = supabase();
        const { data } = await sb.auth.getSession();
        if (data.session && recovering) set({ status: 'recovery' });
        else if (data.session) await enterSession(data.session.user.id);
        else set({ status: 'signedOut' });
        sb.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT' || !session) {
            unsubscribe();
            stopUsernameWatch?.();
            stopUsernameWatch = null;
            rememberAccountName(null);
            set({ status: 'signedOut', me: null, friendships: [], challenges: [], games: [], onlineIds: [] });
          } else if (event === 'PASSWORD_RECOVERY') {
            set({ status: 'recovery' });
          } else if (event === 'SIGNED_IN' && get().status === 'signedOut') {
            // Supabase asks not to call it from inside this callback.
            const id = session.user.id;
            window.setTimeout(() => void enterSession(id), 0);
          }
        });
      })();
      return initPromise;
    },

    async signUp(username, password) {
      const { data, error } = await supabase().auth.signUp({
        email: usernameToEmail(username),
        password,
        options: { data: { username: username.trim() } },
      });
      if (error) throw toOnlineError(error);
      if (!data.session || !data.user) throw new OnlineError('online.err.generic');
      await enterSession(data.user.id);
    },

    async signIn(username, password) {
      const { data, error } = await supabase().auth.signInWithPassword({
        email: loginEmail(username),
        password,
      });
      if (error) throw toOnlineError(error);
      await enterSession(data.user.id);
    },

    async signInWithGoogle() {
      const { error } = await supabase().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/account` },
      });
      if (error) throw toOnlineError(error);
    },

    async signUpWithEmail(email, password, username) {
      const clean = email.trim().toLowerCase();
      const name = username.trim();
      // The internal address of old username accounts cannot be registered by hand.
      if (clean.endsWith('@players.kibitz.invalid')) throw new OnlineError('online.err.email');
      // Check the username first so a taken name does not leave an account without one.
      const free = await rpc<boolean>('username_available', { p_username: name });
      if (!free) throw new OnlineError('online.err.taken');
      const { data, error } = await supabase().auth.signUp({ email: clean, password });
      if (error) throw toOnlineError(error);
      if (!data.session || !data.user) throw new OnlineError('online.err.generic');
      try {
        await rpc('claim_username', { p_username: name });
      } catch {
        // Taken in the meantime: the account asks for another name on the next screen.
      }
      await enterSession(data.user.id);
    },

    async requestPasswordReset(email) {
      const { error } = await supabase().auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/account?${RESET_PARAM}=1`,
      });
      if (error) throw toOnlineError(error);
    },

    async setNewPassword(password) {
      const { data, error } = await supabase().auth.updateUser({ password });
      if (error) throw toOnlineError(error);
      window.history.replaceState(null, '', '/account');
      await enterSession(data.user.id);
    },

    async claimUsername(username) {
      await rpc('claim_username', { p_username: username.trim() });
      const { data } = await supabase().auth.getUser();
      if (!data.user) throw new OnlineError('online.err.generic');
      await enterSession(data.user.id);
    },

    async signOut() {
      unsubscribe();
      await supabase().auth.signOut();
      set({ status: 'signedOut', me: null, friendships: [], challenges: [], games: [], onlineIds: [] });
    },

    async refresh() {
      await Promise.all([refreshFriends(), refreshChallenges(), refreshGames()]);
    },

    async sendFriendRequest(username) {
      await rpc('send_friend_request', { p_username: username.trim() });
      await refreshFriends();
    },

    async respondFriendRequest(id, accept) {
      await rpc('respond_friend_request', { p_id: id, p_accept: accept });
      await refreshFriends();
    },

    async removeFriend(id) {
      await rpc('remove_friend', { p_id: id });
      await refreshFriends();
    },

    async createChallenge(c) {
      await rpc('create_challenge', {
        p_to: c.to,
        p_fen: c.fen,
        p_custom: c.custom,
        p_initial_sec: c.initialSec,
        p_increment_sec: c.incrementSec,
        p_color: c.color,
        p_live_labels: c.liveLabels,
      });
      await refreshChallenges();
    },

    async acceptChallenge(id) {
      const gameId = await rpc<string>('accept_challenge', { p_id: id });
      set({ incoming: null });
      await Promise.all([refreshChallenges(), refreshGames()]);
      return gameId;
    },

    async declineChallenge(id) {
      await rpc('decline_challenge', { p_id: id });
      if (get().incoming?.id === id) set({ incoming: null });
      await refreshChallenges();
    },

    async cancelChallenge(id) {
      await rpc('cancel_challenge', { p_id: id });
      await refreshChallenges();
    },

    dismissIncoming() {
      set({ incoming: null });
    },

    clearStartedGame() {
      set({ startedGameId: null });
    },

    async rememberNames(ids) {
      const known = get().names;
      const missing = [...new Set(ids)].filter((id) => !known[id]);
      if (missing.length === 0) return;
      const { data } = await supabase().from('profiles').select('id, username').in('id', missing);
      const next = { ...get().names };
      for (const p of (data ?? []) as ProfileRow[]) next[p.id] = p.username;
      set({ names: next });
    },
  };
});

export { freshPending };
