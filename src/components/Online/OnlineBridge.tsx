import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Swords, X } from 'lucide-react';
import { useI18n } from '../../i18n/useI18n';
import { playSound } from '../../audio/sounds';
import { useOnlineStore } from '../../online/store';
import { formatTimeControl } from '../../online/clock';
import './Online.css';

/**
 * Runs on every page while the player is signed in to online play: shows a notice when a
 * friend sends a challenge, and opens the game when a friend accepts mine.
 */
export default function OnlineBridge() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const status = useOnlineStore((s) => s.status);
  const incoming = useOnlineStore((s) => s.incoming);
  const names = useOnlineStore((s) => s.names);
  const startedGameId = useOnlineStore((s) => s.startedGameId);

  useEffect(() => {
    void useOnlineStore.getState().init();
  }, []);

  useEffect(() => {
    if (!startedGameId) return;
    useOnlineStore.getState().clearStartedGame();
    playSound('success', true);
    navigate(`/online/game/${startedGameId}`);
  }, [navigate, startedGameId]);

  useEffect(() => {
    if (incoming) playSound('check', true);
  }, [incoming]);

  if (status !== 'signedIn' || !incoming || location.pathname === '/online') return null;

  const tc = formatTimeControl(incoming.initial_sec, incoming.increment_sec) || t('online.tc.none');
  return (
    <div className="online-toast" role="status">
      <Swords size={18} strokeWidth={1.75} aria-hidden="true" />
      <div className="online-toast__text">
        <strong>{t('online.challenge.from', { name: names[incoming.from_user] ?? '…' })}</strong>
        <span className="font-mono">
          {tc}
          {incoming.custom ? ` · ${t('online.terms.custom')}` : ''}
        </span>
      </div>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        onClick={() => {
          useOnlineStore.getState().dismissIncoming();
          navigate('/online');
        }}
      >
        {t('online.toast.view')}
      </button>
      <button
        type="button"
        className="btn btn-sm btn-ghost"
        aria-label={t('common.cancel')}
        onClick={() => useOnlineStore.getState().dismissIncoming()}
      >
        <X size={14} />
      </button>
    </div>
  );
}
