import { useEffect, useState, type CSSProperties, type ComponentType, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Loader2, Moon, Sun } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n/useI18n';
import type { TranslationKey } from '../../i18n';
import {
  AnalysisNavIcon,
  FriendsNavIcon,
  GamesNavIcon,
  LessonsNavIcon,
  OpeningsNavIcon,
  PlayNavIcon,
  ProgressNavIcon,
  PuzzlesNavIcon,
  SettingsNavIcon,
  TodayNavIcon,
  type NavIconProps,
} from './NavIcons';
import { onlineConfigured } from '../../online/config';
import './AppShell.css';

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: ComponentType<NavIconProps>;
  colorVar: string;
  end?: boolean;
}

const ALL_NAV: readonly NavItem[] = [
  { to: '/', labelKey: 'nav.today', icon: TodayNavIcon, colorVar: 'var(--nav-today)', end: true },
  { to: '/play', labelKey: 'nav.play', icon: PlayNavIcon, colorVar: 'var(--nav-play)' },
  { to: '/online', labelKey: 'nav.online', icon: FriendsNavIcon, colorVar: 'var(--nav-play)' },
  { to: '/games', labelKey: 'nav.games', icon: GamesNavIcon, colorVar: 'var(--nav-games)' },
  { to: '/analysis', labelKey: 'nav.analysis', icon: AnalysisNavIcon, colorVar: 'var(--nav-analysis)' },
  { to: '/puzzles', labelKey: 'nav.puzzles', icon: PuzzlesNavIcon, colorVar: 'var(--nav-puzzles)' },
  { to: '/openings', labelKey: 'nav.openings', icon: OpeningsNavIcon, colorVar: 'var(--nav-openings)' },
  { to: '/lessons', labelKey: 'nav.lessons', icon: LessonsNavIcon, colorVar: 'var(--nav-lessons)' },
  { to: '/progress', labelKey: 'nav.progress', icon: ProgressNavIcon, colorVar: 'var(--nav-progress)' },
];

// "Friends" appears only when this build is connected to the online backend.
const PRIMARY_NAV = ALL_NAV.filter((item) => item.to !== '/online' || onlineConfigured);

export function KibitzMark({ className = 'sidebar__mark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="2.5"
        y="2.5"
        width="19"
        height="19"
        rx="4"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M8 6.5V17.5M8 12.2L15.4 6.8M11.3 9.9L16 17.5"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
              <Sun size={16} strokeWidth={1.75} />
            ) : (
              <Moon size={16} strokeWidth={1.75} />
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
            <SettingsNavIcon size={17} />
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
                <ChevronLeft size={16} strokeWidth={1.75} />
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
                <ChevronRight size={18} strokeWidth={1.75} className="sidebar__icon" />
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
                  style={{ '--nav-color': item.colorVar } as CSSProperties}
                  className={({ isActive }) =>
                    isActive ? 'sidebar__link sidebar__link--active' : 'sidebar__link'
                  }
                >
                  <Icon size={20} className="sidebar__icon sidebar__icon--colored" />
                  {!collapsed && <span className="sidebar__label">{label}</span>}
                </NavLink>
              );
            })}
          </nav>

          <div className="sidebar__footer">
            <NavLink
              to="/settings"
              title={collapsed ? t('nav.settings') : undefined}
              style={{ '--nav-color': 'var(--muted)' } as CSSProperties}
              className={({ isActive }) =>
                isActive ? 'sidebar__link sidebar__link--active' : 'sidebar__link'
              }
            >
              <SettingsNavIcon size={20} className="sidebar__icon" />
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
                  <Sun size={15} strokeWidth={1.75} />
                ) : (
                  <Moon size={15} strokeWidth={1.75} />
                )}
                {!collapsed && (
                  <span>
                    {theme === 'dark' ? t('settings.theme.dark') : t('settings.theme.light')}
                  </span>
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

      {/* Mobile bottom tab bar */}
      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const label = t(item.labelKey);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              style={{ '--nav-color': item.colorVar } as CSSProperties}
              className={({ isActive }) =>
                isActive
                  ? 'mobile-tabbar__item mobile-tabbar__item--active'
                  : 'mobile-tabbar__item'
              }
            >
              <Icon size={19} className="mobile-tabbar__icon" />
              <span className="mobile-tabbar__label">{label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
