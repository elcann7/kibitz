import { Suspense, lazy, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { hasStoredSession, onlineConfigured } from '../../online/config';

const OnlineBridge = lazy(() => import('./OnlineBridge'));

/**
 * Loads the online code (and the Supabase library) only for players who use online play:
 * when a session is stored in this browser or the player opens the Online pages.
 */
export function OnlineGate() {
  const { pathname } = useLocation();
  const [enabled, setEnabled] = useState(false);
  const wanted =
    onlineConfigured && (hasStoredSession() || pathname.startsWith('/online') || pathname.startsWith('/account'));
  if (wanted && !enabled) setEnabled(true);
  if (!enabled) return null;
  return (
    <Suspense fallback={null}>
      <OnlineBridge />
    </Suspense>
  );
}
