import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Loader2, LogOut, Send, Swords, UserPlus, X } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n';
import { onlineConfigured } from '../online/config';
import { EMAIL_RE, USERNAME_RE } from '../online/client';
import { OnlineError, freshPending, useOnlineStore } from '../online/store';
import { TIME_CONTROLS, formatTimeControl } from '../online/clock';
import { STANDARD_FEN, checkStartPosition } from '../online/position';
import type { ColorChoice, FriendshipRow } from '../online/types';
import { BoardEditor } from '../components/Online/BoardEditor';
import { ChallengeCard } from '../components/Online/ChallengeCard';
import '../components/Online/Online.css';
import './PlayPage.css';

function useErrorText() {
  const { t } = useI18n();
  return (e: unknown) => t(e instanceof OnlineError ? e.key : ('online.err.generic' as TranslationKey));
}

export function OnlinePage() {
  const { t } = useI18n();
  const status = useOnlineStore((s) => s.status);

  useEffect(() => {
    if (onlineConfigured) void useOnlineStore.getState().init();
  }, []);

  return (
    <div className="play-page online-page">
      <header className="play-header">
        <h1 className="play-header__title">{t('online.title')}</h1>
        <p className="play-header__subtitle">{t('online.subtitle')}</p>
      </header>
      {!onlineConfigured ? (
        <p className="online-empty">{t('online.notConfigured')}</p>
      ) : status === 'signedIn' ? (
        <Lobby />
      ) : status === 'signedOut' ? (
        <AuthCard />
      ) : status === 'needsUsername' ? (
        <UsernameCard />
      ) : status === 'recovery' ? (
        <NewPasswordCard />
      ) : (
        <p className="online-empty">
          <Loader2 size={16} className="games-spin" /> {t('online.loading')}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ sign in / sign up
/** Google's "G" mark, as Google's sign-in branding asks for. */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/**
 * New accounts: Google (when switched on) or an email such as Gmail plus a password; the
 * username friends see is chosen right after. Older username + password accounts sign in
 * through the same form (no "@" means a username).
 */
function AuthCard() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const googleEnabled = useOnlineStore((s) => s.googleEnabled);
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [identifier, setIdentifier] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'google' | 'form' | 'reset' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const forgot = async () => {
    setError(null);
    setResetSent(false);
    const email = identifier.trim();
    if (!EMAIL_RE.test(email)) return setError(t('online.err.resetEmail'));
    setBusy('reset');
    try {
      await useOnlineStore.getState().requestPasswordReset(email);
      setResetSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const google = async () => {
    setError(null);
    setBusy('google');
    try {
      await useOnlineStore.getState().signInWithGoogle();
    } catch (err) {
      setError(errorText(err));
      setBusy(null);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const id = identifier.trim();
    if (mode === 'signup' && !USERNAME_RE.test(newUsername.trim())) return setError(t('online.err.username'));
    if (mode === 'signup' && !EMAIL_RE.test(id)) return setError(t('online.err.email'));
    if (mode === 'signin' && !id.includes('@') && !USERNAME_RE.test(id)) return setError(t('online.err.email'));
    if (password.length < 6) return setError(t('online.err.password'));
    setBusy('form');
    try {
      const store = useOnlineStore.getState();
      if (mode === 'signup') await store.signUpWithEmail(id, password, newUsername);
      else await store.signIn(id, password);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="online-card online-auth">
      <h2 className="online-card__title">{t('online.auth.googleTitle')}</h2>
      {googleEnabled && (
        <>
          <button type="button" className="btn online-google-btn" onClick={() => void google()} disabled={busy !== null}>
            {busy === 'google' ? <Loader2 size={16} className="games-spin" /> : <GoogleMark />}
            <span>{t('online.auth.google')}</span>
          </button>
          <p className="online-auth__or">{t('online.auth.orEmail')}</p>
        </>
      )}
      <div className="play-segmented play-segmented--fit" role="tablist">
        {(['signup', 'signin'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            className={mode === m ? 'play-seg-btn play-seg-btn--active' : 'play-seg-btn'}
            onClick={() => {
              setMode(m);
              setError(null);
            }}
          >
            {t(m === 'signup' ? 'online.auth.signup' : 'online.auth.signin')}
          </button>
        ))}
      </div>
      <form className="online-auth__form" onSubmit={(e) => void submit(e)}>
        {mode === 'signup' && (
          <label className="online-field">
            <span>{t('online.auth.usernamePublic')}</span>
            <input
              className="input"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={20}
            />
          </label>
        )}
        <label className="online-field">
          <span>{t(mode === 'signup' ? 'online.auth.email' : 'online.auth.emailOrUsername')}</span>
          <input
            className="input"
            type={mode === 'signup' ? 'email' : 'text'}
            inputMode="email"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={120}
          />
        </label>
        <label className="online-field">
          <span>{t('online.auth.password')}</span>
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          />
        </label>
        {error && (
          <p className="online-error" role="alert">
            {error}
          </p>
        )}
        {resetSent && (
          <p className="online-ok" role="status">
            {t('online.auth.resetSent')}
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy !== null}>
          {busy === 'form' && <Loader2 size={15} className="games-spin" />}
          <span>{t(mode === 'signup' ? 'online.auth.create' : 'online.auth.signin')}</span>
        </button>
      </form>
      {mode === 'signin' && (
        <button type="button" className="online-link-btn" onClick={() => void forgot()} disabled={busy !== null}>
          {busy === 'reset' ? t('online.auth.resetSending') : t('online.auth.forgot')}
        </button>
      )}
      <p className="online-auth__note">{t('online.auth.emailNote')}</p>
    </section>
  );
}

/** Opened from the password-reset email. */
function NewPasswordCard() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) return setError(t('online.err.password'));
    setBusy(true);
    try {
      await useOnlineStore.getState().setNewPassword(password);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="online-card online-auth">
      <h2 className="online-card__title">{t('online.auth.newPasswordTitle')}</h2>
      <form className="online-auth__form" onSubmit={(e) => void submit(e)}>
        <label className="online-field">
          <span>{t('online.auth.newPassword')}</span>
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            autoFocus
          />
        </label>
        {error && (
          <p className="online-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <Loader2 size={15} className="games-spin" />}
          <span>{t('online.auth.savePassword')}</span>
        </button>
      </form>
    </section>
  );
}

/** After the first Google sign-in: the name friends will find you by. */
function UsernameCard() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!USERNAME_RE.test(username.trim())) return setError(t('online.err.username'));
    setBusy(true);
    try {
      await useOnlineStore.getState().claimUsername(username.trim());
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="online-card online-auth">
      <h2 className="online-card__title">{t('online.auth.pickTitle')}</h2>
      <p className="online-auth__note">{t('online.auth.pickNote')}</p>
      <form className="online-auth__form" onSubmit={(e) => void submit(e)}>
        <label className="online-field">
          <span>{t('online.auth.username')}</span>
          <input
            className="input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={20}
            autoFocus
          />
        </label>
        {error && (
          <p className="online-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <Loader2 size={15} className="games-spin" />}
          <span>{t('online.auth.pick')}</span>
        </button>
      </form>
      <button type="button" className="online-link-btn" onClick={() => void useOnlineStore.getState().signOut()}>
        {t('online.signOut')}
      </button>
    </section>
  );
}

// ------------------------------------------------------------------------- lobby
function Lobby() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const errorText = useErrorText();
  const me = useOnlineStore((s) => s.me)!;
  const names = useOnlineStore((s) => s.names);
  const challengesAll = useOnlineStore((s) => s.challenges);
  const games = useOnlineStore((s) => s.games);
  const [composeFor, setComposeFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const challenges = freshPending(challengesAll);
  const incoming = challenges.filter((c) => c.to_user === me.id);
  const outgoing = challenges.filter((c) => c.from_user === me.id);

  const run = async (id: string, fn: () => Promise<void>) => {
    setError(null);
    setBusyId(id);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="online-me">
        <span>
          {t('online.signedInAs')} <strong>{me.username}</strong>
        </span>
        <button type="button" className="btn btn-sm" onClick={() => void useOnlineStore.getState().signOut()}>
          <LogOut size={14} strokeWidth={1.75} />
          <span>{t('online.signOut')}</span>
        </button>
      </div>
      {error && (
        <p className="online-error" role="alert">
          {error}
        </p>
      )}

      <div className="online-layout">
        <FriendsCard onChallenge={setComposeFor} />

        <div className="online-column">
          {games.length > 0 && (
            <section className="online-card">
              <h2 className="online-card__title">{t('online.games.active')}</h2>
              <ul className="online-list">
                {games.map((g) => {
                  const opp = g.white === me.id ? g.black : g.white;
                  return (
                    <li key={g.id} className="online-row">
                      <span className="online-row__name">{t('online.games.vs', { name: names[opp] ?? '…' })}</span>
                      <Link className="btn btn-sm btn-primary" to={`/online/game/${g.id}`}>
                        {t('online.games.resume')}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="online-card">
            <h2 className="online-card__title">{t('online.challenges.title')}</h2>
            {incoming.length === 0 && outgoing.length === 0 && (
              <p className="online-muted">{t('online.challenges.none')}</p>
            )}
            {incoming.map((c) => {
              const valid = checkStartPosition(c.start_fen).ok;
              return (
                <ChallengeCard
                  key={c.id}
                  challenge={c}
                  incoming
                  otherName={names[c.from_user] ?? '…'}
                  actions={
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={!valid || busyId === c.id}
                        onClick={() =>
                          void run(c.id, async () => {
                            const gameId = await useOnlineStore.getState().acceptChallenge(c.id);
                            navigate(`/online/game/${gameId}`);
                          })
                        }
                      >
                        <Check size={14} strokeWidth={2} />
                        <span>{t('online.challenges.accept')}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyId === c.id}
                        onClick={() => void run(c.id, () => useOnlineStore.getState().declineChallenge(c.id))}
                      >
                        <X size={14} strokeWidth={2} />
                        <span>{t('online.challenges.decline')}</span>
                      </button>
                    </>
                  }
                />
              );
            })}
            {outgoing.map((c) => (
              <ChallengeCard
                key={c.id}
                challenge={c}
                incoming={false}
                otherName={names[c.to_user] ?? '…'}
                actions={
                  <>
                    <span className="online-waiting">
                      <Loader2 size={14} className="games-spin" />
                      {t('online.challenges.waiting', { name: names[c.to_user] ?? '…' })}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busyId === c.id}
                      onClick={() => void run(c.id, () => useOnlineStore.getState().cancelChallenge(c.id))}
                    >
                      {t('common.cancel')}
                    </button>
                  </>
                }
              />
            ))}
          </section>
        </div>
      </div>

      {composeFor && <ChallengeComposer friend={composeFor} onClose={() => setComposeFor(null)} />}
    </>
  );
}

// ----------------------------------------------------------------------- friends
function FriendsCard({ onChallenge }: { onChallenge: (username: string) => void }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const me = useOnlineStore((s) => s.me)!;
  const friendships = useOnlineStore((s) => s.friendships);
  const names = useOnlineStore((s) => s.names);
  const onlineIds = useOnlineStore((s) => s.onlineIds);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<number | null>(null);

  const other = (f: FriendshipRow) => (f.requester === me.id ? f.addressee : f.requester);
  const online = useMemo(() => new Set(onlineIds), [onlineIds]);
  const friends = friendships
    .filter((f) => f.status === 'accepted')
    .sort((a, b) => Number(online.has(other(b))) - Number(online.has(other(a))));
  const requests = friendships.filter((f) => f.status === 'pending' && f.addressee === me.id);
  const sent = friendships.filter((f) => f.status === 'pending' && f.requester === me.id);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const u = name.trim();
    if (!u) return;
    if (!USERNAME_RE.test(u)) return setNotice({ ok: false, text: t('online.err.username') });
    setBusy(true);
    setNotice(null);
    try {
      await useOnlineStore.getState().sendFriendRequest(u);
      setNotice({ ok: true, text: t('online.friends.sent', { name: u }) });
      setName('');
    } catch (err) {
      setNotice({ ok: false, text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const act = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      setNotice({ ok: false, text: errorText(err) });
    }
  };

  return (
    <section className="online-card">
      <h2 className="online-card__title">{t('online.friends.title')}</h2>
      <form className="online-add" onSubmit={(e) => void add(e)}>
        <input
          className="input"
          placeholder={t('online.friends.placeholder')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
        />
        <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
          {busy ? <Loader2 size={15} className="games-spin" /> : <UserPlus size={15} strokeWidth={1.75} />}
          <span>{t('online.friends.add')}</span>
        </button>
      </form>
      {notice && <p className={notice.ok ? 'online-ok' : 'online-error'}>{notice.text}</p>}

      {requests.length > 0 && (
        <>
          <h3 className="online-card__sub">{t('online.friends.requests')}</h3>
          <ul className="online-list">
            {requests.map((f) => (
              <li key={f.id} className="online-row">
                <span className="online-row__name">{names[f.requester] ?? '…'}</span>
                <span className="online-row__actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => void act(() => useOnlineStore.getState().respondFriendRequest(f.id, true))}
                  >
                    {t('online.friends.accept')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void act(() => useOnlineStore.getState().respondFriendRequest(f.id, false))}
                  >
                    {t('online.friends.ignore')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className="online-card__sub">{t('online.friends.list', { n: friends.length })}</h3>
      {friends.length === 0 ? (
        <p className="online-muted">{t('online.friends.empty')}</p>
      ) : (
        <ul className="online-list">
          {friends.map((f) => {
            const id = other(f);
            const isOnline = online.has(id);
            return (
              <li key={f.id} className="online-row">
                <span className="online-row__name">
                  <span
                    className={isOnline ? 'online-dot online-dot--on' : 'online-dot'}
                    title={t(isOnline ? 'online.friends.online' : 'online.friends.offline')}
                  />
                  {names[id] ?? '…'}
                </span>
                <span className="online-row__actions">
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => onChallenge(names[id] ?? '')}>
                    <Swords size={14} strokeWidth={1.75} />
                    <span>{t('online.friends.challenge')}</span>
                  </button>
                  {confirmRemove === f.id ? (
                    <button
                      type="button"
                      className="btn btn-sm play-btn--danger"
                      onClick={() => void act(() => useOnlineStore.getState().removeFriend(f.id))}
                      onBlur={() => setConfirmRemove(null)}
                    >
                      {t('online.friends.confirmRemove')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      aria-label={t('online.friends.remove')}
                      title={t('online.friends.remove')}
                      onClick={() => setConfirmRemove(f.id)}
                    >
                      <X size={14} strokeWidth={1.75} />
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {sent.length > 0 && (
        <>
          <h3 className="online-card__sub">{t('online.friends.sentList')}</h3>
          <ul className="online-list">
            {sent.map((f) => (
              <li key={f.id} className="online-row">
                <span className="online-row__name online-muted">{names[f.addressee] ?? '…'}</span>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => void act(() => useOnlineStore.getState().removeFriend(f.id))}
                >
                  {t('common.cancel')}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// ------------------------------------------------------------------- new challenge
function ChallengeComposer({ friend, onClose }: { friend: string; onClose: () => void }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [custom, setCustom] = useState(false);
  const [fen, setFen] = useState(STANDARD_FEN);
  const [tc, setTc] = useState(2);
  const [color, setColor] = useState<ColorChoice>('random');
  const [liveLabels, setLiveLabels] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startFen = custom ? fen : STANDARD_FEN;
  const check = checkStartPosition(startFen);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const send = async () => {
    if (!check.ok) return;
    setBusy(true);
    setError(null);
    try {
      const time = TIME_CONTROLS[tc] ?? TIME_CONTROLS[0]!;
      await useOnlineStore.getState().createChallenge({
        to: friend,
        fen: check.fen,
        custom,
        initialSec: time.initialSec,
        incrementSec: time.incrementSec,
        color,
        liveLabels,
      });
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="play-dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="compose-title">
      <div className={custom ? 'play-dialog online-compose online-compose--wide' : 'play-dialog online-compose'}>
        <div className="online-compose__head">
          <h2 id="compose-title" className="play-dialog__title">
            {t('online.compose.title', { name: friend })}
          </h2>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose} aria-label={t('common.cancel')}>
            <X size={16} />
          </button>
        </div>

        <div className="play-option-group">
          <span className="play-option-label">{t('online.terms.position')}</span>
          <div className="play-segmented play-segmented--fit" role="group">
            <button
              type="button"
              className={!custom ? 'play-seg-btn play-seg-btn--active' : 'play-seg-btn'}
              onClick={() => setCustom(false)}
            >
              {t('online.terms.standard')}
            </button>
            <button
              type="button"
              className={custom ? 'play-seg-btn play-seg-btn--active' : 'play-seg-btn'}
              onClick={() => setCustom(true)}
            >
              {t('online.terms.custom')}
            </button>
          </div>
        </div>

        {custom && <BoardEditor fen={fen} onChange={setFen} />}

        <div className="play-option-group">
          <span className="play-option-label">{t('online.terms.clock')}</span>
          <div className="play-segmented" role="group">
            {TIME_CONTROLS.map((c, i) => (
              <button
                key={i}
                type="button"
                className={tc === i ? 'play-seg-btn play-seg-btn--active font-mono' : 'play-seg-btn font-mono'}
                onClick={() => setTc(i)}
              >
                {formatTimeControl(c.initialSec, c.incrementSec) || t('online.tc.none')}
              </button>
            ))}
          </div>
        </div>

        <div className="play-option-group">
          <span className="play-option-label">{t('online.compose.yourColor')}</span>
          <div className="play-segmented" role="group">
            {(['white', 'random', 'black'] as const).map((c) => (
              <button
                key={c}
                type="button"
                className={color === c ? 'play-seg-btn play-seg-btn--active' : 'play-seg-btn'}
                onClick={() => setColor(c)}
              >
                {c !== 'random' && <span className={`side-swatch side-swatch--${c}`} aria-hidden="true" />}
                <span>{t(c === 'random' ? 'play.sideRandom' : c === 'white' ? 'common.white' : 'common.black')}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="play-coach-row">
          <div className="play-coach-row__info">
            <span className="play-option-label">{t('online.terms.labels')}</span>
            <p className="play-coach-row__hint">{t('online.compose.labelsHint')}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={liveLabels}
            aria-label={t('online.terms.labels')}
            className={liveLabels ? 'switch switch--checked' : 'switch'}
            onClick={() => setLiveLabels((v) => !v)}
          >
            <span className="switch__thumb" />
          </button>
        </div>

        <p className="online-muted">{t('online.compose.agree')}</p>
        {error && (
          <p className="online-error" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="btn btn-primary play-start-btn" disabled={!check.ok || busy} onClick={() => void send()}>
          {busy ? <Loader2 size={16} className="games-spin" /> : <Send size={16} strokeWidth={2} />}
          <span>{t('online.compose.send')}</span>
        </button>
      </div>
    </div>
  );
}
