/**
 * Online clocks. The server stores each side's remaining time at the moment of the last
 * move (`last_move_at`); a client only subtracts the time elapsed since then, using the
 * server's clock (estimated offset), so both players see the same numbers.
 */
export interface ClockSource {
  white_ms: number | null;
  black_ms: number | null;
  turn: 'w' | 'b';
  last_move_at: string;
  moves: readonly string[];
  status: string;
}

export interface LiveClocks {
  white: number | null;
  black: number | null;
  /** Whose clock is running, or null (game over, no clock, or opening moves). */
  running: 'w' | 'b' | null;
}

/** Each side's first move is free (matches make_move on the server). */
export function liveClocks(g: ClockSource, serverNowMs: number): LiveClocks {
  if (g.white_ms === null || g.black_ms === null) return { white: null, black: null, running: null };
  const running = g.status === 'active' && g.moves.length >= 2 ? g.turn : null;
  const elapsed = running ? Math.max(0, serverNowMs - Date.parse(g.last_move_at)) : 0;
  return {
    white: Math.max(0, g.white_ms - (running === 'w' ? elapsed : 0)),
    black: Math.max(0, g.black_ms - (running === 'b' ? elapsed : 0)),
    running,
  };
}

/** Offset to add to Date.now() to get server time, from one round trip. */
export function serverOffset(sentAt: number, receivedAt: number, serverIso: string): number {
  return Date.parse(serverIso) - (sentAt + receivedAt) / 2;
}

export interface TimeControl {
  initialSec: number;
  incrementSec: number;
}

export const TIME_CONTROLS: readonly TimeControl[] = [
  { initialSec: 180, incrementSec: 2 },
  { initialSec: 300, incrementSec: 0 },
  { initialSec: 600, incrementSec: 0 },
  { initialSec: 900, incrementSec: 10 },
  { initialSec: 0, incrementSec: 0 },
];

/** "3+2", "10+0"; empty string for no clock (callers show a translated label). */
export function formatTimeControl(initialSec: number, incrementSec: number): string {
  if (initialSec <= 0) return '';
  const mins = initialSec / 60;
  return `${Number.isInteger(mins) ? mins : mins.toFixed(1)}+${incrementSec}`;
}
