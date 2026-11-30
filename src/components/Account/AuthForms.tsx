/**
 * Kibitz account forms (the /account page): sign in, create an account, pick the username
 * after a Google sign-in, set a new password from the reset email.
 */
import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { useI18n } from '../../i18n/useI18n';
import type { TranslationKey } from '../../i18n';
import { EMAIL_RE, USERNAME_RE } from '../../online/client';
import { OnlineError, useOnlineStore } from '../../online/store';
import '../Online/Online.css';
import '../../pages/PlayPage.css';

export function useErrorText() {
  const { t } = useI18n();
  return (e: unknown) => t(e instanceof OnlineError ? e.key : ('online.err.generic' as TranslationKey));
}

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
export function AuthCard({ initialMode = 'signin' }: { initialMode?: 'signin' | 'signup' }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const googleEnabled = useOnlineStore((s) => s.googleEnabled);
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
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
export function NewPasswordCard() {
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
export function UsernameCard() {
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
