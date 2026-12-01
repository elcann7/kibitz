import {
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Download, Trash2, Upload, Volume2 } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { exportDatabase, importDatabase } from '../db';
import { playSound, type SoundEffect } from '../audio/sounds';
import { PIECE_SETS } from '../data/pieceSets';
import { AnalysisModePicker } from '../components/AnalysisModePicker';
import { getPieceImageUrl, type PieceCode } from '../components/Board';
import { computeDefaultTargetRating } from '../services/chesscom';
import { switchAndSyncAccount } from '../services/syncCoordinator';
import type { BoardTheme, EngineDepth } from '../types/models';
import './SettingsPage.css';

const BOARD_THEMES: readonly BoardTheme[] = ['cafe', 'green', 'blue', 'olive', 'walnut', 'slate'];
const PIECE_PREVIEW_CODES: readonly PieceCode[] = ['wK', 'wQ', 'wR', 'wB', 'wN', 'bK', 'bQ', 'bN'];
const ENGINE_DEPTHS: readonly EngineDepth[] = [14, 16, 18, 20];
const SOUND_TESTS: ReadonlyArray<{ effect: SoundEffect; labelKey: 'settings.sound.move' | 'settings.sound.capture' | 'settings.sound.check' | 'settings.sound.success' | 'settings.sound.fail' }> = [
  { effect: 'move', labelKey: 'settings.sound.move' },
  { effect: 'capture', labelKey: 'settings.sound.capture' },
  { effect: 'check', labelKey: 'settings.sound.check' },
  { effect: 'success', labelKey: 'settings.sound.success' },
  { effect: 'fail', labelKey: 'settings.sound.fail' },
];

export function SettingsPage() {
  const { t, lang, setLanguage } = useI18n();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setTheme = useAppStore((s) => s.setTheme);
  const setBoardTheme = useAppStore((s) => s.setBoardTheme);
  const setPieceSet = useAppStore((s) => s.setPieceSet);
  const setEngineDepth = useAppStore((s) => s.setEngineDepth);
  const clearCache = useAppStore((s) => s.clearCache);
  const hydrate = useAppStore((s) => s.hydrate);

  const [usernameDraft, setUsernameDraft] = useState<string | null>(null);
  const [lichessDraft, setLichessDraft] = useState<string | null>(null);
  const [lichessSaved, setLichessSaved] = useState(false);
  const [usernameSaving, setUsernameSaving] = useState(false);
  const [usernameFeedback, setUsernameFeedback] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);
  const [targetRatingDraft, setTargetRatingDraft] = useState<string | null>(null);
  const [targetRatingFeedback, setTargetRatingFeedback] = useState<string | null>(null);
  const [dataFeedback, setDataFeedback] = useState<{ text: string; isError?: boolean } | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const displayedUsername = usernameDraft ?? settings.username;
  const effectiveTargetRating =
    settings.targetRating ?? computeDefaultTargetRating(settings.chessComRapidRating);
  const displayedTargetRating = targetRatingDraft ?? String(effectiveTargetRating);

  const maxThreads =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? Math.max(1, Math.min(8, navigator.hardwareConcurrency))
      : 4;

  const threadOptions = Array.from({ length: maxThreads }, (_, i) => i + 1);
  const isCrossOriginIsolated =
    typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

  const applyAccountSwitch = async (targetRaw: string) => {
    const cleaned = targetRaw.trim();
    if (usernameSaving) return;
    setUsernameSaving(true);
    setUsernameFeedback(null);
    try {
      const outcome = await switchAndSyncAccount(cleaned);
      setUsernameDraft(null);
      if (outcome.aborted) return;
      if (!cleaned) {
        setUsernameFeedback({ text: t('settings.username.saved') });
      } else if (outcome.notFound) {
        setUsernameFeedback({ text: t('account.notFound'), isError: true });
      } else if (outcome.rateLimited) {
        setUsernameFeedback({ text: t('games.error429'), isError: true });
      } else if (!outcome.ok) {
        setUsernameFeedback({ text: t('games.errorGeneric'), isError: true });
      } else {
        setUsernameFeedback({ text: t('settings.username.synced') });
      }
    } finally {
      setUsernameSaving(false);
    }
  };

  const handleSaveUsername = async (event: FormEvent) => {
    event.preventDefault();
    await applyAccountSwitch(displayedUsername);
  };

  const handleSaveTargetRating = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = Number(displayedTargetRating);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.round(Math.max(400, Math.min(3000, parsed)));
    await updateSettings({ targetRating: clamped, targetRatingExplicit: true });
    setTargetRatingDraft(null);
    setTargetRatingFeedback(t('settings.targetRating.saved'));
    window.setTimeout(() => setTargetRatingFeedback(null), 2500);
  };

  const handleExport = async () => {
    const bundle = await exportDatabase();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kibitz-backup-${dateStamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDataFeedback({ text: t('settings.data.exported') });
  };

  const handleImportChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      await importDatabase(parsed);
      await hydrate();
      setDataFeedback({ text: t('settings.data.imported') });
    } catch {
      setDataFeedback({ text: t('settings.data.importError'), isError: true });
    }
  };

  const handleClearCache = async () => {
    const count = await clearCache();
    setDataFeedback({ text: t('settings.data.cacheCleared', { count }) });
  };

  return (
    <div className="settings-page">
      <header className="settings-header">
        <h1 className="settings-header__title">{t('settings.title')}</h1>
        <p className="settings-header__subtitle">{t('settings.subtitle')}</p>
      </header>

      {/* Account */}
      <section className="settings-section" aria-labelledby="settings-account">
        <h2 id="settings-account" className="settings-section__title">
          {t('settings.section.account')}
        </h2>

        <div className="settings-row">
          <div className="settings-row__info">
            <label htmlFor="settings-username-input" className="settings-row__label">
              {t('settings.username.label')}
            </label>
            <p className="settings-row__hint">{t('settings.username.hint')}</p>
          </div>
          <div className="settings-row__control">
            <form className="settings-username-form" onSubmit={(e) => void handleSaveUsername(e)}>
              <input
                id="settings-username-input"
                type="text"
                className="input"
                value={displayedUsername}
                onChange={(e) => setUsernameDraft(e.target.value)}
                placeholder={t('settings.username.placeholder')}
                autoComplete="off"
                spellCheck={false}
              />
              <button type="submit" className="btn btn-primary" disabled={usernameSaving}>
                {usernameSaving ? t('games.syncing') : t('common.save')}
              </button>
            </form>
          </div>
        </div>
        {usernameFeedback && (
          <p
            role={usernameFeedback.isError ? 'alert' : 'status'}
            className={
              usernameFeedback.isError
                ? 'settings-feedback settings-feedback--error'
                : 'settings-feedback'
            }
          >
            {usernameFeedback.text}
          </p>
        )}

        <div className="settings-row">
          <div className="settings-row__info">
            <label htmlFor="settings-lichess-input" className="settings-row__label">
              {t('settings.lichess.label')}
            </label>
            <p className="settings-row__hint">{t('settings.lichess.hint')}</p>
          </div>
          <div className="settings-row__control">
            <form
              className="settings-username-form"
              onSubmit={(e) => {
                e.preventDefault();
                void updateSettings({ lichessUsername: (lichessDraft ?? settings.lichessUsername ?? '').trim() }).then(() => {
                  setLichessDraft(null);
                  setLichessSaved(true);
                });
              }}
            >
              <input
                id="settings-lichess-input"
                type="text"
                className="input"
                value={lichessDraft ?? settings.lichessUsername ?? ''}
                onChange={(e) => {
                  setLichessDraft(e.target.value);
                  setLichessSaved(false);
                }}
                placeholder={t('settings.lichess.placeholder')}
                autoComplete="off"
                spellCheck={false}
              />
              <button type="submit" className="btn btn-primary">
                {t('common.save')}
              </button>
            </form>
          </div>
        </div>
        {lichessSaved && (
          <p role="status" className="settings-feedback">
            {t('settings.lichess.saved')}
          </p>
        )}

        {(settings.recentUsernames?.length ?? 0) > 0 && (
          <div className="settings-recent-accounts">
            <span className="settings-recent-accounts__label">{t('account.recentLabel')}</span>
            <div className="settings-recent-accounts__chips">
              {settings.recentUsernames!.map((recentUser) => {
                const isCurrent =
                  recentUser.trim().toLowerCase() === settings.username.trim().toLowerCase();
                return (
                  <button
                    key={recentUser}
                    type="button"
                    disabled={usernameSaving || isCurrent}
                    className={
                      isCurrent
                        ? 'recent-user-chip recent-user-chip--active font-mono'
                        : 'recent-user-chip font-mono'
                    }
                    onClick={() => void applyAccountSwitch(recentUser)}
                  >
                    {recentUser}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="settings-row">
          <div className="settings-row__info">
            <label htmlFor="settings-target-rating-input" className="settings-row__label">
              {t('settings.targetRating.label')}
            </label>
            <p className="settings-row__hint">{t('settings.targetRating.hint')}</p>
          </div>
          <div className="settings-row__control">
            <form
              className="settings-username-form"
              onSubmit={(e) => void handleSaveTargetRating(e)}
            >
              <input
                id="settings-target-rating-input"
                type="number"
                min={400}
                max={3000}
                step={50}
                className="input font-mono"
                value={displayedTargetRating}
                onChange={(e) => setTargetRatingDraft(e.target.value)}
              />
              <button type="submit" className="btn btn-primary">
                {t('common.save')}
              </button>
            </form>
          </div>
        </div>
        {targetRatingFeedback && <p className="settings-feedback">{targetRatingFeedback}</p>}
      </section>

      {/* Appearance */}
      <section className="settings-section" aria-labelledby="settings-appearance">
        <h2 id="settings-appearance" className="settings-section__title">
          {t('settings.section.appearance')}
        </h2>

        <div className="settings-row">
          <div className="settings-row__info">
            <span className="settings-row__label">{t('settings.language.label')}</span>
            <p className="settings-row__hint">{t('settings.language.hint')}</p>
          </div>
          <div className="segmented" role="group" aria-label={t('settings.language.label')}>
            <button
              type="button"
              className={lang === 'az' ? 'segmented__btn segmented__btn--active' : 'segmented__btn'}
              onClick={() => void setLanguage('az')}
            >
              Azərbaycan (AZ)
            </button>
            <button
              type="button"
              className={lang === 'en' ? 'segmented__btn segmented__btn--active' : 'segmented__btn'}
              onClick={() => void setLanguage('en')}
            >
              English (EN)
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div className="settings-row__info">
            <span className="settings-row__label">{t('settings.theme.label')}</span>
          </div>
          <div className="segmented" role="group" aria-label={t('settings.theme.label')}>
            <button
              type="button"
              className={
                settings.theme === 'dark'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => void setTheme('dark')}
            >
              {t('settings.theme.dark')}
            </button>
            <button
              type="button"
              className={
                settings.theme === 'light'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => void setTheme('light')}
            >
              {t('settings.theme.light')}
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div className="settings-row__info">
            <span className="settings-row__label">{t('settings.boardTheme.label')}</span>
          </div>
          <div className="board-theme-list" role="radiogroup" aria-label={t('settings.boardTheme.label')}>
            {BOARD_THEMES.map((themeKey) => {
              const active = settings.boardTheme === themeKey;
              return (
                <button
                  key={themeKey}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={
                    active
                      ? 'board-theme-option board-theme-option--active'
                      : 'board-theme-option'
                  }
                  onClick={() => void setBoardTheme(themeKey)}
                >
                  <span className="board-theme-swatch" data-board-theme={themeKey} aria-hidden="true">
                    <span className="board-theme-swatch__light" />
                    <span className="board-theme-swatch__dark" />
                    <span className="board-theme-swatch__dark" />
                    <span className="board-theme-swatch__light" />
                  </span>
                  <span>{t(`settings.boardTheme.${themeKey}`)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="settings-row settings-row--stacked">
          <div className="settings-row__info">
            <span className="settings-row__label">{t('settings.pieceSet.label')}</span>
            <p className="settings-row__hint">{t('settings.pieceSet.cburnettNote')}</p>
          </div>
          <div
            className="piece-set-list"
            role="radiogroup"
            aria-label={t('settings.pieceSet.label')}
          >
            {PIECE_SETS.map((set) => {
              const active = settings.pieceSet === set.id;
              return (
                <button
                  key={set.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={
                    active
                      ? 'piece-set-option piece-set-option--active'
                      : 'piece-set-option'
                  }
                  onClick={() => void setPieceSet(set.id)}
                >
                  <span className="piece-set-option__head">
                    <span className="piece-set-option__radio" aria-hidden="true" />
                    <span className="piece-set-option__label">{set.label}</span>
                  </span>
                  <span
                    className="piece-set-option__strip"
                    data-board-theme={settings.boardTheme}
                    aria-hidden="true"
                  >
                    {PIECE_PREVIEW_CODES.map((code, idx) => (
                      <span
                        key={code}
                        className={
                          idx % 2 === 0
                            ? 'piece-set-option__cell piece-set-option__cell--light'
                            : 'piece-set-option__cell piece-set-option__cell--dark'
                        }
                      >
                        <img
                          src={getPieceImageUrl(code, set.id)}
                          alt=""
                          draggable={false}
                        />
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Sound */}
      <section className="settings-section" aria-labelledby="settings-sound">
        <h2 id="settings-sound" className="settings-section__title">
          {t('settings.section.sound')}
        </h2>

        <div className="settings-row">
          <div className="settings-row__info">
            <span className="settings-row__label">{t('settings.sound.enabled')}</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.soundEnabled}
            aria-label={t('settings.sound.enabled')}
            className={settings.soundEnabled ? 'switch switch--checked' : 'switch'}
            onClick={() => void updateSettings({ soundEnabled: !settings.soundEnabled })}
          >
            <span className="switch__thumb" />
          </button>
        </div>

        <div className="settings-row">
          <div className="settings-row__info">
            <label htmlFor="settings-volume" className="settings-row__label">
              {t('settings.sound.volume')}
            </label>
          </div>
          <div className="volume-control">
            <input
              id="settings-volume"
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(settings.soundVolume * 100)}
              disabled={!settings.soundEnabled}
              className="volume-slider"
              style={
                {
                  '--range-pct': `${Math.round(settings.soundVolume * 100)}%`,
                } as CSSProperties
              }
              onChange={(e) => {
                const nextVol = Number(e.target.value) / 100;
                void updateSettings({ soundVolume: nextVol });
              }}
            />
            <span className="volume-value">{Math.round(settings.soundVolume * 100)}%</span>
          </div>
        </div>

        <div className="settings-row">
          <div className="settings-row__info">
            <span className="settings-row__label">{t('settings.sound.test')}</span>
          </div>
          <div className="sound-test-bar">
            {SOUND_TESTS.map((item) => (
              <button
                key={item.effect}
                type="button"
                className="btn btn-sm"
                onClick={() => playSound(item.effect, true)}
              >
                <Volume2 size={14} strokeWidth={1.5} />
                <span>{t(item.labelKey)}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Analysis Engine */}
      <section className="settings-section" aria-labelledby="settings-engine">
        <h2 id="settings-engine" className="settings-section__title">
          {t('settings.section.engine')}
        </h2>

        <AnalysisModePicker allowRemove />

        <div className="settings-row">
          <div className="settings-row__info">
            <span className="settings-row__label">{t('settings.engine.depth')}</span>
            <p className="settings-row__hint">{t('settings.engine.depthHint')}</p>
          </div>
          <div className="segmented" role="group" aria-label={t('settings.engine.depth')}>
            {ENGINE_DEPTHS.map((depth) => (
              <button
                key={depth}
                type="button"
                className={
                  settings.engineDepth === depth
                    ? 'segmented__btn segmented__btn--active font-mono'
                    : 'segmented__btn font-mono'
                }
                onClick={() => void setEngineDepth(depth)}
              >
                {depth}
              </button>
            ))}
          </div>
        </div>

        <div className="settings-row">
          <div className="settings-row__info">
            <label htmlFor="settings-threads" className="settings-row__label">
              {t('settings.engine.threads')}
            </label>
            <p className="settings-row__hint">{t('settings.engine.threadsHint')}</p>
            <p className="settings-isolation-note">
              {isCrossOriginIsolated
                ? t('settings.engine.isolatedYes')
                : t('settings.engine.isolatedNo')}
            </p>
          </div>
          <select
            id="settings-threads"
            className="select font-mono"
            value={Math.min(settings.engineThreads, maxThreads)}
            onChange={(e) => void updateSettings({ engineThreads: Number(e.target.value) })}
          >
            {threadOptions.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        <div className="settings-row">
          <div className="settings-row__info">
            <span className="settings-row__label">{t('settings.engine.autoAnalyse')}</span>
            <p className="settings-row__hint">{t('settings.engine.autoAnalyseHint')}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoAnalyse}
            aria-label={t('settings.engine.autoAnalyse')}
            className={settings.autoAnalyse ? 'switch switch--checked' : 'switch'}
            onClick={() => void updateSettings({ autoAnalyse: !settings.autoAnalyse })}
          >
            <span className="switch__thumb" />
          </button>
        </div>
      </section>

      {/* Data */}
      <section className="settings-section" aria-labelledby="settings-data">
        <h2 id="settings-data" className="settings-section__title">
          {t('settings.section.data')}
        </h2>
        <p className="settings-row__hint">{t('settings.data.hint')}</p>

        <div className="settings-data-actions">
          <button type="button" className="btn" onClick={() => void handleExport()}>
            <Download size={15} strokeWidth={1.5} />
            <span>{t('settings.data.export')}</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} strokeWidth={1.5} />
            <span>{t('settings.data.import')}</span>
          </button>

          <button type="button" className="btn" onClick={() => void handleClearCache()}>
            <Trash2 size={15} strokeWidth={1.5} />
            <span>{t('settings.data.clearCache')}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => void handleImportChange(e)}
          />
        </div>

        {dataFeedback && (
          <p
            className={
              dataFeedback.isError
                ? 'settings-feedback settings-feedback--error'
                : 'settings-feedback'
            }
          >
            {dataFeedback.text}
          </p>
        )}
      </section>

      {/* About & Licences */}
      <section className="settings-section" aria-labelledby="settings-about">
        <h2 id="settings-about" className="settings-section__title">
          {t('settings.section.about')}
        </h2>
        <p className="settings-row__hint">{t('settings.about.desc')}</p>
        <ul className="settings-about-list">
          <li>{t('settings.about.appLicence')}</li>
          <li>{t('settings.about.stockfish')}</li>
          <li>{t('settings.about.chessjs')}</li>
          <li>{t('settings.about.lichess')}</li>
          <li>{t('settings.about.fonts')}</li>
        </ul>

        <div className="settings-credits-block">
          <h3 className="settings-credits-block__title">{t('settings.about.piecesTitle')}</h3>
          <div className="settings-credits-wrap">
            <table className="settings-credits-table">
              <thead>
                <tr>
                  <th>{t('settings.about.colSet')}</th>
                  <th>{t('settings.about.colAuthor')}</th>
                  <th>{t('settings.about.colLicence')}</th>
                </tr>
              </thead>
              <tbody>
                {PIECE_SETS.map((set) => (
                  <tr key={set.id}>
                    <td className="font-mono">{set.id}</td>
                    <td>{set.author}</td>
                    <td className="font-mono">{set.licence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="settings-row__hint">{t('settings.about.piecesNonCommercial')}</p>
        </div>
      </section>
    </div>
  );
}
