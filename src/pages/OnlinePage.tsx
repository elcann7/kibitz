import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Loader2, LogOut, Send, Swords, UserPlus, X } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n';
import { onlineConfigured } from '../online/config';
import { USERNAME_RE } from '../online/client';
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
      ) : (
        <p className="online-empty">
          <Loader2 size={16} className="games-spin" /> {t('online.loading')}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ sign in / sign up
function AuthCard() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!USERNAME_RE.test(username.trim())) return setError(t('online.err.username'));
    if (password.length < 6) return setError(t('online.err.password'));
    setBusy(true);
    try {
      const store = useOnlineStore.getState();
      if (mode === 'signup') await store.signUp(username.trim(), password);
      else await store.signIn(username.trim(), password);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="online-card online-auth">
      <div className="play-segmented" role="tablist">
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
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <Loader2 size={15} className="games-spin" />}
          <span>{t(mode === 'signup' ? 'online.auth.create' : 'online.auth.signin')}</span>
        </button>
      </form>
      <p className="online-auth__note">{t('online.auth.note')}</p>
      {mode === 'signup' && <p className="online-auth__note">{t('online.auth.noEmail')}</p>}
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
