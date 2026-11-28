/** Rows as stored in the Supabase tables (see supabase/migrations). */
export interface ProfileRow {
  id: string;
  username: string;
}

export interface FriendshipRow {
  id: number;
  requester: string;
  addressee: string;
  status: 'pending' | 'accepted';
  created_at: string;
}

export type ColorChoice = 'white' | 'black' | 'random';

export interface ChallengeRow {
  id: string;
  from_user: string;
  to_user: string;
  start_fen: string;
  custom: boolean;
  initial_sec: number;
  increment_sec: number;
  from_color: ColorChoice;
  live_labels: boolean;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  game_id: string | null;
  created_at: string;
}

export type GameEnd = 'checkmate' | 'stalemate' | 'repetition' | 'insufficient' | 'fiftyMove';

export interface OnlineGameRow {
  id: string;
  white: string;
  black: string;
  start_fen: string;
  custom: boolean;
  initial_sec: number;
  increment_sec: number;
  live_labels: boolean;
  moves: string[];
  turn: 'w' | 'b';
  white_ms: number | null;
  black_ms: number | null;
  last_move_at: string;
  draw_offer: string | null;
  status: 'active' | 'finished' | 'aborted';
  result: '1-0' | '0-1' | '1/2-1/2' | null;
  termination: string | null;
  created_at: string;
  updated_at: string;
}

export interface NewChallenge {
  to: string;
  fen: string;
  custom: boolean;
  initialSec: number;
  incrementSec: number;
  color: ColorChoice;
  liveLabels: boolean;
}

/** Challenges older than this are treated as expired (the server refuses to accept them). */
export const CHALLENGE_TTL_MS = 15 * 60 * 1000;
