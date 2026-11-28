import { useMemo, type MouseEvent } from 'react';
import type { AnalysedMoveRecord } from '../../types/models';
import type { Classification } from '../../engine/types';
import './EvalGraph.css';

interface EvalGraphProps {
  /** White win% for every position, length = moves.length + 1. */
  winsWhite: readonly number[];
  moves: readonly AnalysedMoveRecord[];
  /** Currently selected ply index (-1 for initial position, 0..moves.length-1). */
  currentPly: number;
  onSelectPly: (ply: number) => void;
  ariaLabel: string;
}

const DOT_CLASSES = new Set<Classification>([
  'brilliant',
  'great',
  'mistake',
  'miss',
  'blunder',
]);

const CLASS_CSS_VAR: Record<Classification, string> = {
  brilliant: 'var(--class-brilliant)',
  great: 'var(--class-great)',
  best: 'var(--class-best)',
  excellent: 'var(--class-excellent)',
  good: 'var(--class-good)',
  book: 'var(--class-book)',
  inaccuracy: 'var(--class-inaccuracy)',
  mistake: 'var(--class-mistake)',
  miss: 'var(--class-miss)',
  blunder: 'var(--class-blunder)',
};

const WIDTH = 360;
const HEIGHT = 140;
const PAD_X = 6;
const PAD_Y = 6;

export function EvalGraph({
  winsWhite,
  moves,
  currentPly,
  onSelectPly,
  ariaLabel,
}: EvalGraphProps) {
  const count = Math.max(2, winsWhite.length);
  const innerW = WIDTH - PAD_X * 2;
  const innerH = HEIGHT - PAD_Y * 2;

  const points = useMemo(() => {
    const denom = Math.max(1, winsWhite.length - 1);
    return winsWhite.map((w, idx) => {
      const clamped = Math.max(0, Math.min(100, w));
      const x = PAD_X + (idx / denom) * innerW;
      const y = PAD_Y + ((100 - clamped) / 100) * innerH;
      return { x, y, idx };
    });
  }, [winsWhite, innerW, innerH]);

  const { areaPath, linePath } = useMemo(() => {
    if (points.length === 0) return { areaPath: '', linePath: '' };
    const lineSegs = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    const last = points[points.length - 1]!;
    const first = points[0]!;
    const bottomY = PAD_Y + innerH;
    const area = `${lineSegs} L${last.x.toFixed(1)},${bottomY.toFixed(1)} L${first.x.toFixed(1)},${bottomY.toFixed(1)} Z`;
    return { areaPath: area, linePath: lineSegs };
  }, [points, innerH]);

  const dots = useMemo(() => {
    const out: Array<{ x: number; y: number; ply: number; cls: Classification; san: string }> = [];
    for (let i = 0; i < moves.length; i += 1) {
      const m = moves[i]!;
      if (!DOT_CLASSES.has(m.classification)) continue;
      const pt = points[i + 1];
      if (!pt) continue;
      out.push({ x: pt.x, y: pt.y, ply: i, cls: m.classification, san: m.san });
    }
    return out;
  }, [moves, points]);

  const activeIndex = Math.max(0, Math.min(winsWhite.length - 1, currentPly + 1));
  const activePoint = points[activeIndex];
  const midY = PAD_Y + innerH / 2;

  const handleSvgClick = (event: MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const ratio = Math.max(0, Math.min(1, (relX - PAD_X) / innerW));
    const idx = Math.round(ratio * (count - 1));
    onSelectPly(idx - 1);
  };

  return (
    <div className="eval-graph">
      <svg
        className="eval-graph__svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={ariaLabel}
        onClick={handleSvgClick}
      >
        {/* Background black side */}
        <rect
          x={PAD_X}
          y={PAD_Y}
          width={innerW}
          height={innerH}
          className="eval-graph__bg"
        />

        {/* White advantage area fill */}
        {areaPath && <path d={areaPath} className="eval-graph__area" />}

        {/* 50% equal midline */}
        <line
          x1={PAD_X}
          y1={midY}
          x2={PAD_X + innerW}
          y2={midY}
          className="eval-graph__midline"
        />

        {/* Curve stroke */}
        {linePath && <path d={linePath} className="eval-graph__line" />}

        {/* Current move cursor */}
        {activePoint && (
          <g className="eval-graph__cursor">
            <line
              x1={activePoint.x}
              y1={PAD_Y}
              x2={activePoint.x}
              y2={PAD_Y + innerH}
              className="eval-graph__cursor-line"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r={3.5}
              className="eval-graph__cursor-dot"
            />
          </g>
        )}

        {/* Key classification markers */}
        {dots.map((dot) => (
          <circle
            key={dot.ply}
            cx={dot.x}
            cy={dot.y}
            r={3.3}
            fill={CLASS_CSS_VAR[dot.cls]}
            stroke="var(--class-ink)"
            strokeWidth={1}
            className="eval-graph__dot"
            onClick={(e) => {
              e.stopPropagation();
              onSelectPly(dot.ply);
            }}
          >
            <title>{`${dot.san} (${dot.cls})`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}
