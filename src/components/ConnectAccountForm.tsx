import { useState, type FormEvent } from 'react';
import { ArrowRight, FileText } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { syncChessComProfileRatings } from '../services/chesscom';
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
  const updateSettings = useAppStore((s) => s.updateSettings);
  const hydrate = useAppStore((s) => s.hydrate);
  const [username, setUsername] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = username.trim();
    if (!cleaned || submitting) return;
    setSubmitting(true);
    try {
      await updateSettings({
        username: cleaned,
        accountConnectedAt: Date.now(),
        accountConnectedUsername: cleaned.toLowerCase(),
      });
      await syncChessComProfileRatings(cleaned);
      await hydrate();
      onConnected?.(cleaned);
    } finally {
      setSubmitting(false);
    }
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
            onChange={(e) => setUsername(e.target.value)}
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
            <span>{t('onboarding.submit')}</span>
            <ArrowRight size={15} strokeWidth={1.75} />
          </button>
        </form>

        {onOpenPastePgn && (
          <div className="connect-form__alt">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenPastePgn}>
              <FileText size={14} strokeWidth={1.5} />
              <span>{t('onboarding.orPastePgn')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
