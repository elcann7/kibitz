import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/Layout/AppShell';
import {
  OpeningsPage,
  ProgressPage,
  PuzzlesPage,
  TodayPage,
} from './pages/PlaceholderPages';
import { GamesPage } from './pages/GamesPage';
import { ReviewPage } from './pages/ReviewPage';
import { SettingsPage } from './pages/SettingsPage';
import { DevBoardPage } from './pages/DevBoardPage';
import { useChessComPoller } from './services/useChessComSync';
import { useAppStore } from './store/useAppStore';

export function App() {
  const hydrate = useAppStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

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
