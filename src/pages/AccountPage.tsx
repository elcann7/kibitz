/**
 * /account: one place for the Kibitz account (sign in, create an account, profile, sign out).
 * Linked from the account button in the header; the Friends page sends signed-out players here.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, LogOut } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { useAppStore } from '../store/useAppStore';
import { onlineConfigured } from '../online/config';
import { supabase } from '../online/client';
import { useOnlineStore } from '../online/store';
import { AuthCard, NewPasswordCard, UsernameCard, useErrorText } from '../components/Account/AuthForms';
import '../components/Online/Online.css';
import './PlayPage.css';

const INTERNAL_DOMAIN = '@players.kibitz.invalid';

export function AccountPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const status = useOnlineStore((s) => s.status);
  const next = params.get('next');

  useEffect(() => {
    if (onlineConfigured) void useOnlineStore.getState().init();
  }, []);

  // Came here from another page (e.g. Friends): go back there once signed in.
  useEffect(() => {
    if (status === 'signedIn' && next?.startsWith('/') && !next.startsWith('//')) navigate(next, { replace: true });
  }, [status, next, navigate]);

  return (
    <div className="play-page account-page">
      <header className="play-header">
        <h1 className="play-header__title">{t('profile.title')}</h1>
        <p className="play-header__subtitle">{t('profile.subtitle')}</p>
      </header>
      {!onlineConfigured ? (
        <p className="online-empty">{t('online.notConfigured')}</p>
      ) : status === 'signedOut' ? (
        <AuthCard initialMode={params.get('mode') === 'signup' ? 'signup' : 'signin'} />
      ) : status === 'needsUsername' ? (
        <UsernameCard />
      ) : status === 'recovery' ? (
        <NewPasswordCard />
      ) : status === 'signedIn' ? (
        <ProfileCard />
      ) : (
        <p className="online-empty">
          <Loader2 size={16} className="games-spin" /> {t('online.loading')}
        </p>
      )}
    </div>
  );
}

function ProfileCard() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const me = useOnlineStore((s) => s.me);
  const chesscom = useAppStore((s) => s.settings.username);
  const [email, setEmail] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    void supabase()
      .auth.getUser()
      .then(({ data }) => {
        if (live) setEmail(data.user?.email ?? null);
      });
    return () => {
      live = false;
    };
  }, []);

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (password.length < 6) return setNotice({ ok: false, text: t('online.err.password') });
    setBusy(true);
    try {
      const { error } = await supabase().auth.updateUser({ password });
      if (error) throw error;
      setPassword('');
      setChanging(false);
      setNotice({ ok: true, text: t('profile.passwordSaved') });
    } catch (err) {
      setNotice({ ok: false, text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  if (!me) return null;
  const realEmail = email && !email.endsWith(INTERNAL_DOMAIN) ? email : null;

  return (
    <section className="online-card account-profile">
      <dl className="account-profile__rows">
        <div>
          <dt>{t('profile.username')}</dt>
          <dd>{me.username}</dd>
        </div>
        <div>
          <dt>{t('profile.email')}</dt>
          <dd>{realEmail ?? <span className="online-muted">{t('profile.noEmail')}</span>}</dd>
        </div>
        <div>
          <dt>{t('profile.chesscom')}</dt>
          <dd>
            {chesscom.trim() ? (
              chesscom
            ) : (
              <Link to="/games" className="online-link-btn">
                {t('profile.connect')}
              </Link>
            )}
          </dd>
        </div>
      </dl>

      {notice && (
        <p className={notice.ok ? 'online-ok' : 'online-error'} role={notice.ok ? 'status' : 'alert'}>
          {notice.text}
        </p>
      )}

      {changing ? (
        <form className="online-auth__form" onSubmit={(e) => void savePassword(e)}>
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
          <div className="online-prompt__actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy && <Loader2 size={15} className="games-spin" />}
              <span>{t('profile.savePassword')}</span>
            </button>
            <button type="button" className="btn" onClick={() => setChanging(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      ) : (
        <div className="online-prompt__actions">
          <button type="button" className="btn" onClick={() => setChanging(true)}>
            {t('profile.changePassword')}
          </button>
          <button type="button" className="btn" onClick={() => void useOnlineStore.getState().signOut()}>
            <LogOut size={15} strokeWidth={1.75} />
            <span>{t('online.signOut')}</span>
          </button>
        </div>
      )}
    </section>
  );
}
