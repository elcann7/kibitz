import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { reclassifyStoredAnalyses } from './engine/reclassifyStored';
import { AppShell } from './components/Layout/AppShell';
import { TodayPage } from './pages/TodayPage';
import { PlayPage } from './pages/PlayPage';
import { GamesPage } from './pages/GamesPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { ReviewPage } from './pages/ReviewPage';
import { PuzzlesPage } from './pages/PuzzlesPage';
import { OpeningsPage } from './pages/OpeningsPage';
import {
  OpeningCoursePage,
  OpeningsGlobalDrillPage,
} from './pages/OpeningCoursePage';
import { ProgressPage } from './pages/ProgressPage';
import { SettingsPage } from './pages/SettingsPage';
import { useChessComPoller, useLichessSync } from './services/useChessComSync';
import { useAppStore } from './store/useAppStore';
import { RepertoirePage } from './pages/RepertoirePage';
import { LessonsPage } from './pages/LessonsPage';
import { LessonPage } from './pages/LessonPage';
import { EndgamePage } from './pages/EndgamePage';
import { backfillPersonalPuzzles } from './training/personalPuzzles';
import { OnlineGate } from './components/Online/OnlineGate';

// Online play pulls in the Supabase client, so it loads only when opened.
const OnlinePage = lazy(() => import('./pages/OnlinePage').then((m) => ({ default: m.OnlinePage })));
const AccountPage = lazy(() => import('./pages/AccountPage').then((m) => ({ default: m.AccountPage })));
const OnlineGamePage = lazy(() => import('./pages/OnlineGamePage').then((m) => ({ default: m.OnlineGamePage })));

export function App() {
  const hydrate = useAppStore((s) => s.hydrate);
  const initialized = useAppStore((s) => s.initialized);
  const username = useAppStore((s) => s.settings.username);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Backfill personal mistake puzzles from existing analyses on load (and when username changes)
  useEffect(() => {
    if (!initialized) return;
    void backfillPersonalPuzzles(username);
  }, [initialized, username]);

  // Re-label analyses made under older classification rules, in the background.
  useEffect(() => {
    if (!initialized) return;
    const timer = window.setTimeout(() => void reclassifyStoredAnalyses(), 2000);
    return () => window.clearTimeout(timer);
  }, [initialized]);

  useChessComPoller();

  useLichessSync();

  return (
    <BrowserRouter>
      <ScrollToTop />
      <AppShell>
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/play" element={<PlayPage />} />
          <Route path="/online" element={<Suspense fallback={null}><OnlinePage /></Suspense>} />
          <Route path="/online/game/:id" element={<Suspense fallback={null}><OnlineGamePage /></Suspense>} />
          <Route path="/account" element={<Suspense fallback={null}><AccountPage /></Suspense>} />
          <Route path="/games" element={<GamesPage />} />
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/review/:id" element={<ReviewPage />} />
          <Route path="/puzzles" element={<PuzzlesPage />} />
          <Route path="/openings" element={<OpeningsPage />} />
          <Route path="/openings/drill" element={<OpeningsGlobalDrillPage />} />
          <Route path="/openings/mine" element={<RepertoirePage />} />
          <Route path="/lessons" element={<LessonsPage />} />
          <Route path="/lessons/endgame/:id" element={<EndgamePage />} />
          <Route path="/lessons/:id" element={<LessonPage />} />
          <Route path="/openings/:courseId" element={<OpeningCoursePage />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <OnlineGate />
      </AppShell>
    </BrowserRouter>
  );
}

export default App;

/** A new page starts at the top (the browser kept the previous page's scroll position). */
function ScrollToTop() {
  const { pathname } = useLocation();
  const navType = useNavigationType();
  useEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navType]);
  return null;
}
