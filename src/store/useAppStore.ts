import { create } from 'zustand';
import {
  DB_STUCK_EVENT,
  clearEvalCache,
  createDefaultSettings,
  loadSettings,
  saveSettingsPatch,
} from '../db';
import { configureSounds } from '../audio/sounds';
import type {
  BoardTheme,
  EngineDepth,
  EngineVariant,
  Language,
  PieceSet,
  SettingsRecord,
  ThemeMode,
} from '../types/models';

export type SyncState = 'idle' | 'checking' | 'error';

const SIDEBAR_STORAGE_KEY = 'outpost:sidebar-collapsed';

function readInitialSidebarCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function applyDomPreferences(settings: Pick<SettingsRecord, 'theme' | 'boardTheme' | 'language'>) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.boardTheme = settings.boardTheme;
  root.lang = settings.language;
}

interface AppStoreState {
  initialized: boolean;
  settings: SettingsRecord;
  sidebarCollapsed: boolean;
  syncState: SyncState;
  lastCheckedAt: number | null;
  syncError: string | null;

  hydrate: () => Promise<void>;
  updateSettings: (patch: Partial<Omit<SettingsRecord, 'id'>>) => Promise<void>;
  setLanguage: (lang: Language) => Promise<void>;
  toggleLanguage: () => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
  setBoardTheme: (boardTheme: BoardTheme) => Promise<void>;
  setPieceSet: (pieceSet: PieceSet) => Promise<void>;
  setEngineDepth: (depth: EngineDepth) => Promise<void>;
  setEngineVariant: (variant: EngineVariant) => Promise<void>;
  toggleSidebarCollapsed: () => void;
  setSyncStatus: (state: SyncState, lastCheckedAt?: number | null, error?: string | null) => void;
  clearCache: () => Promise<number>;
}

const initialSettings = createDefaultSettings();
applyDomPreferences(initialSettings);
configureSounds({
  enabled: initialSettings.soundEnabled,
  volume: initialSettings.soundVolume,
});

export const useAppStore = create<AppStoreState>((set, get) => ({
  initialized: false,
  settings: initialSettings,
  sidebarCollapsed: readInitialSidebarCollapsed(),
  syncState: 'idle',
  lastCheckedAt: null,
  syncError: null,

  hydrate: async () => {
    // If the database is stuck (e.g. blocked by an old tab that the phone has frozen), say so
    // instead of showing an empty Kibitz whose buttons do nothing.
    const stuck = window.setTimeout(() => window.dispatchEvent(new Event(DB_STUCK_EVENT)), 6000);
    try {
      const loaded = await loadSettings();
      applyDomPreferences(loaded);
      configureSounds({
        enabled: loaded.soundEnabled,
        volume: loaded.soundVolume,
      });
      set({
        initialized: true,
        settings: loaded,
        lastCheckedAt: loaded.lastSyncAt ?? null,
      });
    } catch {
      set({ initialized: true });
    } finally {
      window.clearTimeout(stuck);
    }
  },

  updateSettings: async (patch) => {
    const optimistic: SettingsRecord = {
      ...get().settings,
      ...patch,
      id: 'default',
    };
    applyDomPreferences(optimistic);
    configureSounds({
      enabled: optimistic.soundEnabled,
      volume: optimistic.soundVolume,
    });
    set({ settings: optimistic });

    const persisted = await saveSettingsPatch(patch);
    applyDomPreferences(persisted);
    configureSounds({
      enabled: persisted.soundEnabled,
      volume: persisted.soundVolume,
    });
    set({ settings: persisted });
  },

  setLanguage: async (language) => {
    await get().updateSettings({ language });
  },

  toggleLanguage: async () => {
    const next: Language = get().settings.language === 'az' ? 'en' : 'az';
    await get().updateSettings({ language: next });
  },

  setTheme: async (theme) => {
    await get().updateSettings({ theme, themeExplicit: true });
  },

  toggleTheme: async () => {
    const next: ThemeMode = get().settings.theme === 'dark' ? 'light' : 'dark';
    await get().updateSettings({ theme: next, themeExplicit: true });
  },

  setBoardTheme: async (boardTheme) => {
    await get().updateSettings({ boardTheme });
  },

  setPieceSet: async (pieceSet) => {
    await get().updateSettings({ pieceSet });
  },

  setEngineDepth: async (engineDepth) => {
    await get().updateSettings({ engineDepth });
  },

  setEngineVariant: async (engineVariant) => {
    await get().updateSettings({ engineVariant });
  },

  toggleSidebarCollapsed: () => {
    const next = !get().sidebarCollapsed;
    set({ sidebarCollapsed: next });
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
    }
  },

  setSyncStatus: (syncState, lastCheckedAt, syncError = null) => {
    set((prev) => ({
      syncState,
      lastCheckedAt: lastCheckedAt !== undefined ? lastCheckedAt : prev.lastCheckedAt,
      syncError,
    }));
  },

  clearCache: async () => {
    return clearEvalCache();
  },
}));
