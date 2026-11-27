import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/Layout/AppShell';
import { ProgressPage, TodayPage } from './pages/PlaceholderPages';
import { GamesPage } from './pages/GamesPage';
import { ReviewPage } from './pages/ReviewPage';
import { PuzzlesPage } from './pages/PuzzlesPage';
import { OpeningsPage } from './pages/OpeningsPage';
import {
  OpeningCoursePage,
  OpeningsGlobalDrillPage,
} from './pages/OpeningCoursePage';
import { SettingsPage } from './pages/SettingsPage';
import { DevBoardPage } from './pages/DevBoardPage';
import { useChessComPoller } from './services/useChessComSync';
import { useAppStore } from './store/useAppStore';
import { backfillPersonalPuzzles } from './training/personalPuzzles';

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

  useChessComPoller();

  return (
    <BrowserRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/games" element={<GamesPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/review/:id" element={<ReviewPage />} />
          <Route path="/puzzles" element={<PuzzlesPage />} />
          <Route path="/openings" element={<OpeningsPage />} />
          <Route path="/openings/drill" element={<OpeningsGlobalDrillPage />} />
          <Route path="/openings/:courseId" element={<OpeningCoursePage />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/dev/board" element={<DevBoardPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}

export default App;
