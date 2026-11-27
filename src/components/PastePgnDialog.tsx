import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { db } from '../db';
import { analysisQueue } from '../engine/analysisQueue';
import { buildGameRecordFromPgn } from '../services/pgn';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import type { PlayerColor } from '../types/models';
import './PastePgnDialog.css';

interface PastePgnDialogProps {
  open: boolean;
  onClose: () => void;
  onImported: (gameId: string) => void;
}

type SideChoice = 'auto' | PlayerColor;

export function PastePgnDialog({ open, onClose, onImported }: PastePgnDialogProps) {
  const { t } = useI18n();
  const username = useAppStore((s) => s.settings.username);
  const autoAnalyse = useAppStore((s) => s.settings.autoAnalyse);

  const [pgnText, setPgnText] = useState('');
  const [sideChoice, setSideChoice] = useState<SideChoice>('auto');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const record = buildGameRecordFromPgn({
        pgn: pgnText,
        username,
        playerColorOverride: sideChoice === 'auto' ? undefined : sideChoice,
        autoAnalyse,
      });

      const existing = await db.games.get(record.id);
      if (!existing) {
        await db.games.put(record);
        if (autoAnalyse) {
          await analysisQueue.enqueue(record.id, true);
        }
      }

      setPgnText('');
      setSideChoice('auto');
      onImported(record.id);
      onClose();
    } catch {
      setError(t('pgnDialog.invalid'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="pgn-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pgn-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pgn-dialog">
        <div className="pgn-dialog__header">
          <h2 id="pgn-dialog-title" className="pgn-dialog__title">
            {t('pgnDialog.title')}
          </h2>
          <button
            type="button"
            className="pgn-dialog__close"
            onClick={onClose}
            aria-label={t('common.cancel')}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <p className="pgn-dialog__hint">{t('pgnDialog.hint')}</p>

        <form className="pgn-dialog__form" onSubmit={(e) => void handleSubmit(e)}>
          <textarea
            className="pgn-dialog__textarea font-mono"
            rows={10}
            value={pgnText}
            onChange={(e) => {
              setPgnText(e.target.value);
              if (error) setError(null);
            }}
            placeholder={t('pgnDialog.placeholder')}
            spellCheck={false}
            autoFocus
          />

          <div className="pgn-dialog__side-row">
            <label htmlFor="pgn-side-select" className="pgn-dialog__side-label">
              {t('pgnDialog.yourSide')}
            </label>
            <select
              id="pgn-side-select"
              className="select"
              value={sideChoice}
              onChange={(e) => setSideChoice(e.target.value as SideChoice)}
            >
              <option value="auto">{t('pgnDialog.sideAuto')}</option>
              <option value="white">{t('common.white')}</option>
              <option value="black">{t('common.black')}</option>
            </select>
          </div>

          {error && <p className="pgn-dialog__error">{error}</p>}

          <div className="pgn-dialog__actions">
            <button type="button" className="btn" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!pgnText.trim() || submitting}
            >
              {autoAnalyse ? t('pgnDialog.importAndAnalyse') : t('pgnDialog.importOnly')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
