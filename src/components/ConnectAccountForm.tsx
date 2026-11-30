import { useState, type FormEvent } from 'react';
import { ArrowRight, FileText } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { switchAndSyncAccount } from '../services/syncCoordinator';
import { requestPersistentStorage } from '../db';
import './ConnectAccountForm.css';

interface ConnectAccountFormProps {
  onConnected?: (username: string) => void;
  onOpenPastePgn?: () => void;
}

export function ConnectAccountForm({
  onConnected,
  onOpenPastePgn,
}: ConnectAccountFormProps) {
  const { t } = useI18n();
  const recentUsernames = useAppStore((s) => s.settings.recentUsernames);
  const currentUsername = useAppStore((s) => s.settings.username);

  const [username, setUsername] = useState(currentUsername);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const connectAccount = async (targetRaw: string) => {
    const cleaned = targetRaw.trim();
    if (!cleaned || submitting) return;
    setSubmitting(true);
    setErrorText(null);
    try {
      const outcome = await switchAndSyncAccount(cleaned);
      if (outcome.aborted) return;
      if (outcome.notFound) {
        setErrorText(t('account.notFound'));
        return;
      }
      if (outcome.rateLimited) {
        setErrorText(t('games.error429'));
        return;
      }
      if (!outcome.ok) {
        if (outcome.error === 'timeout-db') setErrorText(t('db.stuck'));
        else if (outcome.error === 'timeout-network' || outcome.error === 'timeout-sync') setErrorText(t('account.timeout'));
        else setErrorText(`${t('games.errorGeneric')} (${outcome.error ?? outcome.status ?? '?'})`);
        return;
      }
      void requestPersistentStorage();
      onConnected?.(cleaned);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await connectAccount(username);
  };

  return (
    <div className="connect-form-wrap">
      <div className="connect-form">
        <h1 className="connect-form__title">{t('onboarding.title')}</h1>
        <p className="connect-form__desc">{t('onboarding.description')}</p>

        <form className="connect-form__row" onSubmit={(e) => void handleSubmit(e)}>
          <label htmlFor="connect-username-input" className="sr-only">
            {t('onboarding.placeholder')}
          </label>
          <input
            id="connect-username-input"
            type="text"
            className="input connect-form__input"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              if (errorText) setErrorText(null);
            }}
            placeholder={t('onboarding.placeholder')}
            autoComplete="off"
            spellCheck={false}
            autoFocus
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!username.trim() || submitting}
          >
            <span>{submitting ? t('games.syncing') : t('onboarding.submit')}</span>
            <ArrowRight size={15} strokeWidth={2} />
          </button>
        </form>

        {errorText && (
          <p className="connect-form__error" role="alert">
            {errorText}
          </p>
        )}

        {(recentUsernames?.length ?? 0) > 0 && (
          <div className="connect-form__recent">
            <span className="connect-form__recent-label">{t('account.recentLabel')}</span>
            <div className="connect-form__recent-chips">
              {recentUsernames!.map((u) => (
                <button
                  key={u}
                  type="button"
                  className="connect-form__chip font-mono"
                  disabled={submitting}
                  onClick={() => {
                    setUsername(u);
                    void connectAccount(u);
                  }}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        )}

        {onOpenPastePgn && (
          <div className="connect-form__alt">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenPastePgn}>
              <FileText size={14} strokeWidth={1.75} />
              <span>{t('onboarding.orPastePgn')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
