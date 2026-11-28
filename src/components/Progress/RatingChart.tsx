import { useMemo, useState } from 'react';
import { formatAxisDate, formatShortDate } from '../../utils/dates';
import type { RatingPoint } from '../../analytics/progressStats';
import type { Language } from '../../types/models';
import { useI18n } from '../../i18n/useI18n';
import './RatingChart.css';

interface RatingChartProps {
  points: readonly RatingPoint[];
  targetRating: number;
  lang: Language;
}

const VIEW_W = 760;
const VIEW_H = 260;
const PAD_LEFT = 54;
const PAD_RIGHT = 18;
const PAD_TOP = 18;
const PAD_BOTTOM = 34;

const PLOT_W = VIEW_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = VIEW_H - PAD_TOP - PAD_BOTTOM;

function computeNiceTicks(minVal: number, maxVal: number): {
  domainMin: number;
  domainMax: number;
  ticks: number[];
} {
  const rawSpan = Math.max(40, maxVal - minVal);
  const step =
    rawSpan <= 120 ? 25 : rawSpan <= 300 ? 50 : rawSpan <= 700 ? 100 : 200;
  const domainMin = Math.max(100, Math.floor((minVal - step * 0.4) / step) * step);
  const domainMax = Math.ceil((maxVal + step * 0.4) / step) * step;

  const ticks: number[] = [];
  for (let v = domainMin; v <= domainMax; v += step) {
    ticks.push(v);
  }
  return { domainMin, domainMax, ticks };
}

export function RatingChart({ points, targetRating, lang }: RatingChartProps) {
  const { t } = useI18n();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const layout = useMemo(() => {
    if (points.length === 0) return null;

    let minR = points[0]!.rating;
    let maxR = points[0]!.rating;
    for (const p of points) {
      if (p.rating < minR) minR = p.rating;
      if (p.rating > maxR) maxR = p.rating;
    }

    // Include targetRating in domain so the dashed goal line is always visible
    const includeTarget = Number.isFinite(targetRating) && targetRating > 0;
    const minWithTarget = includeTarget ? Math.min(minR, targetRating) : minR;
    const maxWithTarget = includeTarget ? Math.max(maxR, targetRating) : maxR;

    const { domainMin, domainMax, ticks } = computeNiceTicks(minWithTarget, maxWithTarget);
    const span = Math.max(1, domainMax - domainMin);

    const yFor = (r: number) => PAD_TOP + PLOT_H - ((r - domainMin) / span) * PLOT_H;
    const xFor = (idx: number) =>
      points.length === 1
        ? PAD_LEFT + PLOT_W / 2
        : PAD_LEFT + (idx / (points.length - 1)) * PLOT_W;

    const coords = points.map((p, idx) => ({
      point: p,
      x: xFor(idx),
      y: yFor(p.rating),
    }));

    const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const targetY = includeTarget ? yFor(targetRating) : null;

    // Pick up to 5 evenly spaced X-axis date ticks
    const xTickIndices: number[] = [];
    if (points.length === 1) {
      xTickIndices.push(0);
    } else {
      const tickCount = Math.min(5, points.length);
      for (let i = 0; i < tickCount; i += 1) {
        const idx = Math.round((i / (tickCount - 1)) * (points.length - 1));
        if (!xTickIndices.includes(idx)) xTickIndices.push(idx);
      }
    }

    return {
      coords,
      polylinePoints,
      ticks,
      yFor,
      targetY,
      xTickIndices,
    };
  }, [points, targetRating]);

  if (!layout) {
    return (
      <div className="rating-chart-empty">
        <p className="rating-chart-empty__text">{t('progress.chart.empty')}</p>
      </div>
    );
  }

  const activeCoord =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < layout.coords.length
      ? layout.coords[hoveredIdx]!
      : null;

  const latest = points[points.length - 1]!;
  const first = points[0]!;
  const delta = latest.rating - first.rating;

  return (
    <div className="rating-chart-wrap">
      <div className="rating-chart-meta font-mono">
        {activeCoord ? (
          <span>
            {formatShortDate(activeCoord.point.endTime, lang)} ·{' '}
            <strong>{activeCoord.point.rating}</strong> ·{' '}
            {t(`games.result.${activeCoord.point.result}`)} vs {activeCoord.point.opponent}
          </span>
        ) : (
          <span>
            {t('progress.chart.latest', { rating: latest.rating })}
            {points.length > 1
              ? ` · ${delta >= 0 ? `+${delta}` : `${delta}`} (${t('games.count', {
                  count: points.length,
                })})`
              : ''}
          </span>
        )}
      </div>

      <svg
        className="rating-chart-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label={t('progress.chart.title')}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {/* Horizontal hairline grid & Y-axis labels */}
        {layout.ticks.map((tick) => {
          const y = layout.yFor(tick);
          return (
            <g key={tick}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={VIEW_W - PAD_RIGHT}
                y2={y}
                className="rating-chart__grid"
              />
              <text
                x={PAD_LEFT - 10}
                y={y + 4}
                textAnchor="end"
                className="rating-chart__axis-label"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Dashed Target Rating line */}
        {layout.targetY !== null && (
          <g>
            <line
              x1={PAD_LEFT}
              y1={layout.targetY}
              x2={VIEW_W - PAD_RIGHT}
              y2={layout.targetY}
              className="rating-chart__target-line"
            />
            <text
              x={VIEW_W - PAD_RIGHT}
              y={Math.max(PAD_TOP + 10, layout.targetY - 6)}
              textAnchor="end"
              className="rating-chart__target-label"
            >
              {t('progress.chart.targetLabel', { rating: targetRating })}
            </text>
          </g>
        )}

        {/* X-axis baseline & date labels */}
        <line
          x1={PAD_LEFT}
          y1={PAD_TOP + PLOT_H}
          x2={VIEW_W - PAD_RIGHT}
          y2={PAD_TOP + PLOT_H}
          className="rating-chart__axis"
        />
        {layout.xTickIndices.map((idx) => {
          const coord = layout.coords[idx]!;
          return (
            <text
              key={idx}
              x={coord.x}
              y={VIEW_H - 10}
              textAnchor={
                idx === 0 && layout.coords.length > 1
                  ? 'start'
                  : idx === layout.coords.length - 1 && layout.coords.length > 1
                    ? 'end'
                    : 'middle'
              }
              className="rating-chart__axis-label"
            >
              {formatAxisDate(coord.point.endTime, lang)}
            </text>
          );
        })}

        {/* Rating line */}
        {layout.coords.length > 1 && (
          <polyline
            points={layout.polylinePoints}
            fill="none"
            className="rating-chart__line"
          />
        )}

        {/* Active vertical crosshair */}
        {activeCoord && (
          <line
            x1={activeCoord.x}
            y1={PAD_TOP}
            x2={activeCoord.x}
            y2={PAD_TOP + PLOT_H}
            className="rating-chart__crosshair"
          />
        )}

        {/* Data points + generous invisible hit targets */}
        {layout.coords.map((c, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <g key={c.point.gameId}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isHovered ? 4.5 : layout.coords.length <= 35 ? 2.75 : 2}
                className={
                  isHovered
                    ? 'rating-chart__dot rating-chart__dot--active'
                    : 'rating-chart__dot'
                }
              />
              <circle
                cx={c.x}
                cy={c.y}
                r={12}
                fill="transparent"
                className="rating-chart__hit"
                onMouseEnter={() => setHoveredIdx(idx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
