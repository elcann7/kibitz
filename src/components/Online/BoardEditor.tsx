import { useMemo, useState } from 'react';
import { Eraser } from 'lucide-react';
import { Board, getPieceImageUrl, type PieceCode, type Square } from '../Board';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n/useI18n';
import {
  POSITION_PRESETS,
  buildFen,
  checkStartPosition,
  placementFromFen,
  type PiecePlacement,
} from '../../online/position';
import './Online.css';

const FILES = 'abcdefgh';
const PIECES: readonly PieceCode[] = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

type Tool = PieceCode | 'erase';

export interface BoardEditorProps {
  fen: string;
  onChange: (fen: string) => void;
}

/** Click a piece in the palette, then click squares to place it (click again to remove). */
export function BoardEditor({ fen, onChange }: BoardEditorProps) {
  const { t } = useI18n();
  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const pieceSet = useAppStore((s) => s.settings.pieceSet);
  const [tool, setTool] = useState<Tool>('wQ');

  const placement = useMemo(() => placementFromFen(fen), [fen]);
  const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const check = useMemo(() => checkStartPosition(fen), [fen]);

  const update = (next: PiecePlacement, nextTurn: 'w' | 'b' = turn) => onChange(buildFen(next, nextTurn));

  const onSquare = (sq: Square) => {
    const next = { ...placement };
    if (tool === 'erase' || next[sq] === tool) delete next[sq];
    else next[sq] = tool;
    update(next);
  };

  const squares: Square[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    for (let f = 0; f < 8; f++) squares.push(`${FILES[f]}${rank}` as Square);
  }

  return (
    <div className="board-editor">
      <div className="board-editor__presets" role="group" aria-label={t('online.editor.presets')}>
        {POSITION_PRESETS.map((p) => (
          <button key={p.id} type="button" className="btn btn-sm" onClick={() => onChange(p.fen())}>
            {t(`online.preset.${p.id}`)}
          </button>
        ))}
      </div>

      <div className="board-editor__layout">
        <div className="board-editor__board">
          <Board fen={fen} interactive={false} movableColor="none" boardTheme={boardTheme} pieceSet={pieceSet} />
          <div className="board-editor__hit" aria-label={t('online.editor.boardLabel')}>
            {squares.map((sq) => (
              <button
                key={sq}
                type="button"
                className="board-editor__cell"
                aria-label={sq}
                onClick={() => onSquare(sq)}
              />
            ))}
          </div>
        </div>

        <div className="board-editor__side">
          <div className="board-editor__palette" role="radiogroup" aria-label={t('online.editor.palette')}>
            {PIECES.map((code) => (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={tool === code}
                aria-label={code}
                className={tool === code ? 'board-editor__piece board-editor__piece--on' : 'board-editor__piece'}
                onClick={() => setTool(code)}
              >
                <img src={getPieceImageUrl(code, pieceSet)} alt="" draggable={false} />
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={tool === 'erase'}
              className={tool === 'erase' ? 'board-editor__piece board-editor__piece--on' : 'board-editor__piece'}
              onClick={() => setTool('erase')}
              title={t('online.editor.erase')}
              aria-label={t('online.editor.erase')}
            >
              <Eraser size={18} strokeWidth={1.75} />
            </button>
          </div>

          <div className="play-option-group">
            <span className="play-option-label">{t('online.editor.toMove')}</span>
            <div className="play-segmented play-segmented--fit" role="group">
              {(['w', 'b'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={turn === c ? 'play-seg-btn play-seg-btn--active' : 'play-seg-btn'}
                  onClick={() => update(placement, c)}
                >
                  <span className={`side-swatch side-swatch--${c === 'w' ? 'white' : 'black'}`} aria-hidden="true" />
                  <span>{t(c === 'w' ? 'common.white' : 'common.black')}</span>
                </button>
              ))}
            </div>
          </div>

          <p className={check.ok ? 'board-editor__status' : 'board-editor__status board-editor__status--bad'} role="status">
            {check.ok ? t('online.editor.ok') : t(`online.editor.problem.${check.problem}`)}
          </p>
        </div>
      </div>
    </div>
  );
}
