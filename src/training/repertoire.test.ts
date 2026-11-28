import { describe, expect, it } from 'vitest';
import { extractRepertoire, positionKey } from './repertoire';
import type { AnalysisRecord, GameRecord } from '../types/models';

const START = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

function game(id: string, color: 'white' | 'black'): GameRecord {
  return { id, playerColor: color, source: 'chess.com', openingName: 'Test Opening' } as GameRecord;
}

function analysis(gameId: string, moves: Array<Partial<AnalysisRecord['moves'][number]>>): AnalysisRecord {
  return { gameId, openingName: 'Test Opening', moves } as AnalysisRecord;
}

const blackMistake = (cls: string, uci: string, san: string) => ({
  moveNumber: 1,
  color: 'black' as const,
  classification: cls as never,
  fenBefore: START,
  uci,
  san,
  result: { bestUci: 'e7e5' } as never,
});

describe('personal repertoire', () => {
  it('merges the same position from different games and keeps the worst class', () => {
    const pos = extractRepertoire(
      [
        { game: game('g1', 'black'), analysis: analysis('g1', [blackMistake('inaccuracy', 'f7f6', 'f6')]) },
        { game: game('g2', 'black'), analysis: analysis('g2', [blackMistake('blunder', 'g7g5', 'g5')]) },
      ],
      (g, c) => g.playerColor === c,
    );
    expect(pos).toHaveLength(1);
    expect(pos[0]!.id).toBe(positionKey(START));
    expect(pos[0]!.gameIds).toEqual(['g1', 'g2']);
    expect(pos[0]!.worst).toBe('blunder');
    expect(pos[0]!.bestSan).toBe('e5');
  });

  it("ignores the opponent's mistakes, good moves and moves after move 15", () => {
    const pos = extractRepertoire(
      [
        {
          game: game('g1', 'white'),
          analysis: analysis('g1', [blackMistake('blunder', 'g7g5', 'g5'), { ...blackMistake('best', 'e7e5', 'e5'), color: 'white' as const }]),
        },
        { game: game('g2', 'black'), analysis: analysis('g2', [{ ...blackMistake('mistake', 'g7g5', 'g5'), moveNumber: 16 }]) },
      ],
      (g, c) => g.playerColor === c,
    );
    expect(pos).toHaveLength(0);
  });
});
