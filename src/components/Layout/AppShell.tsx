import { useEffect, useState, type CSSProperties, type ComponentType, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LayoutGrid, Loader2, Moon, Sun, UserRound } from 'lucide-react';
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
import { ACCOUNT_EVENT, onlineConfigured, readAccountName } from '../../online/config';
import { DB_STUCK_EVENT } from '../../db';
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

/** Phones show these as tabs; every other section sits behind "More". */
const TAB_PATHS: ReadonlySet<string> = new Set(['/', '/play', '/online', '/games']);
const SETTINGS_ITEM: NavItem = { to: '/settings', labelKey: 'nav.settings', icon: SettingsNavIcon, colorVar: 'var(--muted)' };
const MOBILE_TABS = PRIMARY_NAV.filter((item) => TAB_PATHS.has(item.to));
const MOBILE_MORE = [...PRIMARY_NAV.filter((item) => !TAB_PATHS.has(item.to)), SETTINGS_ITEM];

function isUnder(pathname: string, to: string): boolean {
  return pathname === to || pathname.startsWith(`${to}/`);
}

/** The signed-in username (or null), kept in step with sign-in and sign-out. */
function useAccountName(): string | null {
  const [name, setName] = useState<string | null>(() => readAccountName());
  useEffect(() => {
    const on = () => setName(readAccountName());
    window.addEventListener(ACCOUNT_EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(ACCOUNT_EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return name;
}

/** Header account button: the initial of the signed-in username, or a person icon. */
function AccountAvatar({ name, size = 16 }: { name: string | null; size?: number }) {
  return name ? (
    <span className="account-avatar" aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  ) : (
    <UserRound size={size} strokeWidth={1.75} />
  );
}

/** Shown when the local database cannot open, so an empty Kibitz is not mistaken for lost data. */
function DbNotice() {
  const { t } = useI18n();
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const on = () => setStuck(true);
    window.addEventListener(DB_STUCK_EVENT, on);
    return () => window.removeEventListener(DB_STUCK_EVENT, on);
  }, []);
  if (!stuck) return null;
  return (
    <div className="db-notice" role="alert">
      <p>{t('db.stuck')}</p>
      <button type="button" className="btn btn-sm btn-primary" onClick={() => window.location.reload()}>
        {t('db.reload')}
      </button>
    </div>
  );
}

/** Phone navigation: four tabs and a "More" sheet (nine tabs did not fit a phone's width). */
function MobileTabbar() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  // The sheet belongs to the page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const moreActive = MOBILE_MORE.some((item) => isUnder(pathname, item.to));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenOn(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {open && (
        <>
          <div className="mobile-more__backdrop" onClick={() => setOpenOn(null)} aria-hidden="true" />
          <div className="mobile-more" id="mobile-more" role="dialog" aria-label={t('nav.more')}>
            {MOBILE_MORE.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  style={{ '--nav-color': item.colorVar } as CSSProperties}
                  className={isUnder(pathname, item.to) ? 'mobile-more__item mobile-more__item--active' : 'mobile-more__item'}
                  onClick={() => setOpenOn(null)}
                >
                  <Icon size={22} className="mobile-more__icon" />
                  <span>{t(item.labelKey)}</span>
                </NavLink>
              );
            })}
          </div>
        </>
      )}

      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        {MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              style={{ '--nav-color': item.colorVar } as CSSProperties}
              className={({ isActive }) =>
                isActive && !open ? 'mobile-tabbar__item mobile-tabbar__item--active' : 'mobile-tabbar__item'
              }
            >
              <Icon size={21} className="mobile-tabbar__icon" />
              <span className="mobile-tabbar__label">{t(item.labelKey)}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          className={open || moreActive ? 'mobile-tabbar__item mobile-tabbar__item--active' : 'mobile-tabbar__item'}
          aria-expanded={open}
          aria-controls="mobile-more"
          onClick={() => setOpenOn(open ? null : pathname)}
        >
          <LayoutGrid size={21} strokeWidth={1.9} className="mobile-tabbar__icon mobile-tabbar__icon--more" />
          <span className="mobile-tabbar__label">{t('nav.more')}</span>
        </button>
      </nav>
    </>
  );
}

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
  const accountName = useAccountName();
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
          {onlineConfigured && (
            <NavLink
              to="/account"
              aria-label={accountName ? `${t('nav.account')}: ${accountName}` : t('nav.signIn')}
              className={({ isActive }) =>
                isActive ? 'mobile-topbar__btn mobile-topbar__btn--active' : 'mobile-topbar__btn'
              }
            >
              <AccountAvatar name={accountName} />
            </NavLink>
          )}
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
            {onlineConfigured && (
              <NavLink
                to="/account"
                title={collapsed ? (accountName ?? t('nav.signIn')) : undefined}
                style={{ '--nav-color': 'var(--muted)' } as CSSProperties}
                className={({ isActive }) =>
                  isActive ? 'sidebar__link sidebar__link--active' : 'sidebar__link'
                }
              >
                <span className="sidebar__icon">
                  <AccountAvatar name={accountName} size={20} />
                </span>
                {!collapsed && <span className="sidebar__label">{accountName ?? t('nav.signIn')}</span>}
              </NavLink>
            )}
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
      <main className="shell__main">
        <DbNotice />
        {children}
      </main>

      {/* Mobile bottom tab bar */}
      <MobileTabbar />
    </div>
  );
}
