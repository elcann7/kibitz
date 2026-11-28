import { useEffect, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BookOpen,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  History,
  Loader2,
  Moon,
  Settings,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n/useI18n';
import type { TranslationKey } from '../../i18n';
import './AppShell.css';

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: typeof CalendarCheck;
  end?: boolean;
}

const PRIMARY_NAV: readonly NavItem[] = [
  { to: '/', labelKey: 'nav.today', icon: CalendarCheck, end: true },
  { to: '/games', labelKey: 'nav.games', icon: History },
  { to: '/analysis', labelKey: 'nav.analysis', icon: Compass },
  { to: '/puzzles', labelKey: 'nav.puzzles', icon: Crosshair },
  { to: '/openings', labelKey: 'nav.openings', icon: BookOpen },
  { to: '/progress', labelKey: 'nav.progress', icon: TrendingUp },
];

function KibitzMark() {
  return (
    <svg
      className="sidebar__mark"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <rect x="8.5" y="8.5" width="7" height="7" fill="currentColor" />
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t, lang, toggleLanguage } = useI18n();
  const theme = useAppStore((s) => s.settings.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleCollapsed = useAppStore((s) => s.toggleSidebarCollapsed);
  const syncState = useAppStore((s) => s.syncState);
  const lastCheckedAt = useAppStore((s) => s.lastCheckedAt);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!lastCheckedAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, [lastCheckedAt]);

  const syncLabel = (() => {
    if (syncState === 'checking') return t('sync.checking');
    if (syncState === 'error') return t('sync.error');
    if (!lastCheckedAt) return t('sync.never');
    const diffSec = Math.max(0, Math.floor((nowMs - lastCheckedAt) / 1000));
    if (diffSec < 60) {
      return t('sync.lastCheckedSeconds', { seconds: diffSec });
    }
    return t('sync.lastCheckedMinutes', { minutes: Math.floor(diffSec / 60) });
  })();

  const themeToggleLabel =
    theme === 'dark' ? t('nav.switchToLight') : t('nav.switchToDark');

  return (
    <div className="shell">
      {/* Mobile compact utility topbar */}
      <header className="mobile-topbar">
        <NavLink to="/" className="sidebar__brand">
          <KibitzMark />
          <span className="sidebar__wordmark">{t('app.name')}</span>
        </NavLink>
        <div className="mobile-topbar__actions">
          <button
            type="button"
            className="mobile-topbar__btn"
            onClick={() => void toggleLanguage()}
            aria-label={t('nav.language')}
          >
            <span className="sidebar__lang-code">{lang.toUpperCase()}</span>
          </button>
          <button
            type="button"
            className="mobile-topbar__btn"
            onClick={() => void toggleTheme()}
            aria-label={themeToggleLabel}
          >
            {theme === 'dark' ? (
              <Sun size={16} strokeWidth={1.5} />
            ) : (
              <Moon size={16} strokeWidth={1.5} />
            )}
          </button>
          <NavLink
            to="/settings"
            aria-label={t('nav.settings')}
            className={({ isActive }) =>
              isActive
                ? 'mobile-topbar__btn mobile-topbar__btn--active'
                : 'mobile-topbar__btn'
            }
          >
            <Settings size={16} strokeWidth={1.5} />
          </NavLink>
        </div>
      </header>

      {/* Desktop & tablet sidebar */}
      <aside
        className={collapsed ? 'sidebar sidebar--collapsed' : 'sidebar'}
        aria-label="Primary navigation"
      >
        <div className="sidebar__inner">
        <div className="sidebar__header">
          <NavLink to="/" className="sidebar__brand" title={t('app.name')}>
            <KibitzMark />
            {!collapsed && <span className="sidebar__wordmark">{t('app.name')}</span>}
          </NavLink>
          {!collapsed && (
            <button
              type="button"
              className="sidebar__collapse-btn"
              onClick={toggleCollapsed}
              aria-label={t('nav.collapse')}
              title={t('nav.collapse')}
            >
              <ChevronLeft size={16} strokeWidth={1.5} />
            </button>
          )}
        </div>

        <nav className="sidebar__nav">
          {collapsed && (
            <button
              type="button"
              className="sidebar__link"
              onClick={toggleCollapsed}
              aria-label={t('nav.expand')}
              title={t('nav.expand')}
            >
              <ChevronRight size={18} strokeWidth={1.5} className="sidebar__icon" />
            </button>
          )}

          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const label = t(item.labelKey);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={collapsed ? label : undefined}
                className={({ isActive }) =>
                  isActive ? 'sidebar__link sidebar__link--active' : 'sidebar__link'
                }
              >
                <Icon size={18} strokeWidth={1.5} className="sidebar__icon" />
                {!collapsed && <span className="sidebar__label">{label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar__footer">
          <NavLink
            to="/settings"
            title={collapsed ? t('nav.settings') : undefined}
            className={({ isActive }) =>
              isActive ? 'sidebar__link sidebar__link--active' : 'sidebar__link'
            }
          >
            <Settings size={18} strokeWidth={1.5} className="sidebar__icon" />
            {!collapsed && <span className="sidebar__label">{t('nav.settings')}</span>}
          </NavLink>

          <div className="sidebar__controls">
            <button
              type="button"
              className="sidebar__control-btn"
              onClick={() => void toggleTheme()}
              aria-label={themeToggleLabel}
              title={themeToggleLabel}
            >
              {theme === 'dark' ? (
                <Sun size={15} strokeWidth={1.5} />
              ) : (
                <Moon size={15} strokeWidth={1.5} />
              )}
              {!collapsed && (
                <span>{theme === 'dark' ? t('settings.theme.dark') : t('settings.theme.light')}</span>
              )}
            </button>

            <button
              type="button"
              className="sidebar__control-btn"
              onClick={() => void toggleLanguage()}
              aria-label={t('nav.language')}
              title={t('nav.language')}
            >
              <span className="sidebar__lang-code">{lang.toUpperCase()}</span>
            </button>
          </div>

          <div className="sidebar__sync" title={syncLabel}>
            {syncState === 'checking' ? (
              <Loader2 size={13} strokeWidth={1.75} className="sidebar__spinner" />
            ) : (
              <span
                className={
                  syncState === 'error'
                    ? 'sidebar__sync-dot sidebar__sync-dot--error'
                    : lastCheckedAt
                      ? 'sidebar__sync-dot sidebar__sync-dot--ok'
                      : 'sidebar__sync-dot'
                }
              />
            )}
            {!collapsed && <span className="sidebar__sync-text">{syncLabel}</span>}
          </div>
        </div>
        </div>
      </aside>

      {/* Main screen content */}
      <main className="shell__main">{children}</main>

      {/* Mobile bottom tab bar (5 items) */}
      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const label = t(item.labelKey);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                isActive
                  ? 'mobile-tabbar__item mobile-tabbar__item--active'
                  : 'mobile-tabbar__item'
              }
            >
              <Icon size={20} strokeWidth={1.5} />
              <span className="mobile-tabbar__label">{label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
