import { useEffect, useState } from 'react';
import { Check, Cpu, Download, Trash2, X, Zap } from 'lucide-react';
import {
  fullEngineStore,
  type FullEngineSnapshot,
} from '../engine/fullEngineStore';
import { analysisEngine } from '../engine/stockfish';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import './AnalysisModePicker.css';

interface AnalysisModePickerProps {
  /** Single-row toolbar layout for GamesPage; card layout for Review & Settings. */
  compact?: boolean;
  /** Show the "Remove full engine" button when installed (used in Settings). */
  allowRemove?: boolean;
  /** Called right after switching into Deep mode (or finishing download into Deep mode). */
  onDeepActivated?: () => void;
}

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

export function AnalysisModePicker({
  compact = false,
  allowRemove = false,
  onDeepActivated,
}: AnalysisModePickerProps) {
  const { t } = useI18n();
  const engineVariant = useAppStore((s) => s.settings.engineVariant ?? 'lite');
  const setEngineVariant = useAppStore((s) => s.setEngineVariant);

  const [fullSnap, setFullSnap] = useState<FullEngineSnapshot>(() =>
    fullEngineStore.getSnapshot(),
  );
  const [wantsDeep, setWantsDeep] = useState<boolean>(false);

  useEffect(() => {
    return fullEngineStore.subscribe(setFullSnap);
  }, []);

  const isInstalled = fullSnap.state === 'installed';
  const isDownloading = fullSnap.state === 'downloading';
  const isError = fullSnap.state === 'error';
  const effectiveDeep = engineVariant === 'full' && isInstalled;
  const showDownloadBox =
    (wantsDeep || isDownloading || isError) && !isInstalled;

  const handleSelectFast = () => {
    setWantsDeep(false);
    if (engineVariant !== 'lite') {
      void setEngineVariant('lite');
    }
  };

  const handleSelectDeep = () => {
    if (isInstalled) {
      setWantsDeep(false);
      if (engineVariant !== 'full') {
        void setEngineVariant('full');
      }
      onDeepActivated?.();
      return;
    }
    setWantsDeep(true);
  };

  const handleStartDownload = async () => {
    setWantsDeep(true);
    const ok = await fullEngineStore.download();
    if (ok) {
      setWantsDeep(false);
      await setEngineVariant('full');
      onDeepActivated?.();
    }
  };

  const handleRemove = async () => {
    analysisEngine.terminate();
    await fullEngineStore.remove();
    if (engineVariant === 'full') {
      await setEngineVariant('lite');
    }
    setWantsDeep(false);
  };

  if (compact) {
    return (
      <div className="engine-picker engine-picker--compact">
        <div className="engine-picker__compact-row">
          <span className="engine-picker__compact-label">{t('engine.mode.label')}</span>
          <div className="engine-picker__tabs" role="radiogroup" aria-label={t('engine.mode.label')}>
            <button
              type="button"
              role="radio"
              aria-checked={!effectiveDeep && !showDownloadBox}
              className={
                !effectiveDeep && !showDownloadBox
                  ? 'engine-picker__tab engine-picker__tab--active'
                  : 'engine-picker__tab'
              }
              onClick={handleSelectFast}
            >
              <Zap size={13} strokeWidth={1.75} />
              <span>{t('engine.mode.fast')}</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={effectiveDeep || showDownloadBox}
              className={
                effectiveDeep || showDownloadBox
                  ? 'engine-picker__tab engine-picker__tab--active'
                  : 'engine-picker__tab'
              }
              onClick={handleSelectDeep}
            >
              <Cpu size={13} strokeWidth={1.75} />
              <span>{t('engine.mode.deep')}</span>
              {isInstalled && <Check size={12} strokeWidth={2.2} className="engine-picker__ok" />}
            </button>
          </div>
          {effectiveDeep && fullSnap.installedBytes ? (
            <span className="engine-picker__meta font-mono">
              Stockfish 19 Full
            </span>
          ) : null}
        </div>

        {showDownloadBox && (
          <div className="engine-picker__drawer">
            {isDownloading ? (
              <div className="engine-picker__progress-wrap">
                <div className="engine-picker__progress-head">
                  <span className="font-mono engine-picker__progress-text">
                    {t('engine.mode.downloading', {
                      loaded: formatMb(fullSnap.loadedBytes),
                      total: formatMb(fullSnap.totalBytes),
                      percent: fullSnap.percent,
                    })}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      fullEngineStore.cancelDownload();
                      setWantsDeep(false);
                    }}
                  >
                    <X size={12} strokeWidth={2} />
                    <span>{t('engine.mode.cancelDownload')}</span>
                  </button>
                </div>
                <div className="engine-picker__bar" aria-hidden="true">
                  <div
                    className="engine-picker__bar-fill"
                    style={{ width: `${fullSnap.percent}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="engine-picker__prompt-row">
                <p className="engine-picker__prompt-text">
                  {isError && fullSnap.error
                    ? t('engine.mode.downloadError', { error: fullSnap.error })
                    : t('engine.mode.downloadPrompt')}
                </p>
                <div className="engine-picker__prompt-actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => void handleStartDownload()}
                  >
                    <Download size={13} strokeWidth={1.75} />
                    <span>
                      {isError ? t('engine.mode.retryDownload') : t('engine.mode.downloadBtn')}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setWantsDeep(false)}
                  >
                    <span>{t('engine.mode.cancelDownload')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="engine-picker">
      <div className="engine-picker__cards" role="radiogroup" aria-label={t('engine.mode.label')}>
        <button
          type="button"
          role="radio"
          aria-checked={!effectiveDeep && !showDownloadBox}
          className={
            !effectiveDeep && !showDownloadBox
              ? 'engine-picker__card engine-picker__card--active'
              : 'engine-picker__card'
          }
          onClick={handleSelectFast}
        >
          <div className="engine-picker__card-head">
            <Zap size={15} strokeWidth={1.75} />
            <span className="engine-picker__card-title">{t('engine.mode.fast')}</span>
          </div>
          <span className="engine-picker__card-desc">{t('engine.mode.fastDesc')}</span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={effectiveDeep || showDownloadBox}
          className={
            effectiveDeep || showDownloadBox
              ? 'engine-picker__card engine-picker__card--active'
              : 'engine-picker__card'
          }
          onClick={handleSelectDeep}
        >
          <div className="engine-picker__card-head">
            <Cpu size={15} strokeWidth={1.75} />
            <span className="engine-picker__card-title">{t('engine.mode.deep')}</span>
            {isInstalled && <Check size={14} strokeWidth={2.2} className="engine-picker__ok" />}
          </div>
          <span className="engine-picker__card-desc">
            {isInstalled ? t('engine.mode.deepDescReady') : t('engine.mode.deepDescDownload')}
          </span>
        </button>
      </div>

      {showDownloadBox && (
        <div className="engine-picker__drawer">
          {isDownloading ? (
            <div className="engine-picker__progress-wrap">
              <div className="engine-picker__progress-head">
                <span className="font-mono engine-picker__progress-text">
                  {t('engine.mode.downloading', {
                    loaded: formatMb(fullSnap.loadedBytes),
                    total: formatMb(fullSnap.totalBytes),
                    percent: fullSnap.percent,
                  })}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    fullEngineStore.cancelDownload();
                    setWantsDeep(false);
                  }}
                >
                  <X size={12} strokeWidth={2} />
                  <span>{t('engine.mode.cancelDownload')}</span>
                </button>
              </div>
              <div className="engine-picker__bar" aria-hidden="true">
                <div
                  className="engine-picker__bar-fill"
                  style={{ width: `${fullSnap.percent}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="engine-picker__prompt-row">
              <p className="engine-picker__prompt-text">
                {isError && fullSnap.error
                  ? t('engine.mode.downloadError', { error: fullSnap.error })
                  : t('engine.mode.downloadPrompt')}
              </p>
              <div className="engine-picker__prompt-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => void handleStartDownload()}
                >
                  <Download size={13} strokeWidth={1.75} />
                  <span>
                    {isError ? t('engine.mode.retryDownload') : t('engine.mode.downloadBtn')}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setWantsDeep(false)}
                >
                  <span>{t('engine.mode.cancelDownload')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {allowRemove && isInstalled && fullSnap.installedBytes ? (
        <div className="engine-picker__footer">
          <span className="engine-picker__meta font-mono">
            {t('engine.mode.installedTag', { size: formatMb(fullSnap.installedBytes) })}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void handleRemove()}
          >
            <Trash2 size={13} strokeWidth={1.5} />
            <span>{t('engine.mode.removeBtn')}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
