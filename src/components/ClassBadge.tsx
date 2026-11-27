import type { MoveClass } from '../types/models';
import './ClassBadge.css';

export type ClassBadgeSize = 'board' | 'list' | 'summary';

export interface ClassBadgeProps {
  classification: MoveClass;
  size?: ClassBadgeSize;
  animate?: boolean;
  label?: string;
  className?: string;
}

const LABELS: Record<MoveClass, string> = {
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  miss: 'Miss',
  blunder: 'Blunder',
};

function BadgeGlyph({ classification }: { classification: MoveClass }) {
  switch (classification) {
    case 'brilliant':
      return <span className="class-badge__glyph">!!</span>;
    case 'great':
      return <span className="class-badge__glyph">!</span>;
    case 'inaccuracy':
      return <span className="class-badge__glyph">?!</span>;
    case 'mistake':
      return <span className="class-badge__glyph">?</span>;
    case 'blunder':
      return <span className="class-badge__glyph">??</span>;
    case 'best':
      return (
        <svg className="class-badge__svg" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 2.5l2.72 5.52 6.09.89-4.4 4.29 1.04 6.06L12 16.4l-5.45 2.86 1.04-6.06-4.4-4.29 6.09-.89L12 2.5z"
          />
        </svg>
      );
    case 'excellent':
      return (
        <svg className="class-badge__svg" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M4.5 12.75l5 5 10-11"
          />
        </svg>
      );
    case 'good':
      return (
        <svg className="class-badge__svg" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M5 12.75l4.75 4.75 9.5-10.25"
          />
        </svg>
      );
    case 'book':
      return (
        <svg className="class-badge__svg" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 6.5c-1.8-1.3-4.3-1.8-7-1.5v12.5c2.7-.3 5.2.2 7 1.5m0-12.5c1.8-1.3 4.3-1.8 7-1.5v12.5c-2.7-.3-5.2.2-7 1.5m0-12.5V19"
          />
        </svg>
      );
    case 'miss':
      return (
        <svg className="class-badge__svg" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            d="M6.5 6.5l11 11M17.5 6.5l-11 11"
          />
        </svg>
      );
  }
}

export function ClassBadge({
  classification,
  size = 'list',
  animate = false,
  label,
  className,
}: ClassBadgeProps) {
  const shouldPulse = animate && (classification === 'brilliant' || classification === 'great');
  const title = label ?? LABELS[classification];

  const classes = [
    'class-badge',
    `class-badge--${size}`,
    `class-badge--${classification}`,
    animate ? 'class-badge--animate' : '',
    shouldPulse ? 'class-badge--pulse' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes} role="img" aria-label={title} title={title}>
      <BadgeGlyph classification={classification} />
    </span>
  );
}
