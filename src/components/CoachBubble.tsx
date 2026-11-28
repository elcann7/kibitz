import type { ReactNode } from 'react';
import { ClassBadge } from './ClassBadge';
import type { MoveClass } from '../types/models';
import './CoachBubble.css';

export type CoachBubbleTone = 'neutral' | 'success' | 'mistake' | 'blunder';

export interface CoachBubbleProps {
  classification?: MoveClass;
  badgeKey?: string;
  headline?: ReactNode;
  meta?: ReactNode;
  rightSlot?: ReactNode;
  tone?: CoachBubbleTone;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function CoachBubble({
  classification,
  badgeKey,
  headline,
  meta,
  rightSlot,
  tone = 'neutral',
  children,
  actions,
  className,
}: CoachBubbleProps) {
  const toneClass = tone !== 'neutral' ? `coach-bubble__box--${tone}` : '';

  return (
    <div className={className ? `coach-bubble ${className}` : 'coach-bubble'} aria-live="polite">
      <div className={`coach-bubble__box ${toneClass}`.trim()}>

        {(classification || headline || rightSlot) && (
          <div className="coach-bubble__head">
            {classification && (
              <ClassBadge
                key={badgeKey ?? classification}
                classification={classification}
                size="summary"
                animate
              />
            )}
            {(headline || meta) && (
              <div className="coach-bubble__titles">
                {headline && <h2 className="coach-bubble__headline">{headline}</h2>}
                {meta && <span className="coach-bubble__meta font-mono">{meta}</span>}
              </div>
            )}
            {rightSlot && <div className="coach-bubble__right">{rightSlot}</div>}
          </div>
        )}

        {children && <div className="coach-bubble__body">{children}</div>}

        {actions && <div className="coach-bubble__actions">{actions}</div>}
      </div>
    </div>
  );
}
