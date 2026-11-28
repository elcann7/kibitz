import type { ReactNode } from 'react';
import { ClassBadge } from './ClassBadge';
import type { MoveClass } from '../types/models';
import { Mascot, poseForClass, type MascotPose } from './Mascot/Mascot';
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
  /** Override the mascot pose (otherwise picked from the classification / tone). */
  mascotPose?: MascotPose;
}

/** Round Kibitz monogram avatar (brand mark, zero copied assets). */
export function KibitzCoachAvatar() {
  return (
    <div className="coach-avatar" aria-hidden="true">
      <svg className="coach-avatar__svg" viewBox="0 0 36 36" fill="none">
        <circle cx="18" cy="18" r="17" fill="#272623" stroke="#D9A441" strokeWidth="2" />
        <path
          d="M12.5 10.5V25.5M12.5 18.2L22.5 11M16.8 15.1L23.5 25.5"
          stroke="#ECE8E1"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="21.5" y="10.2" width="3.2" height="3.2" rx="0.6" fill="#D9A441" />
      </svg>
    </div>
  );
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
  mascotPose,
}: CoachBubbleProps) {
  const toneClass = tone !== 'neutral' ? `coach-bubble__box--${tone}` : '';

  return (
    <div className={className ? `coach-bubble ${className}` : 'coach-bubble'} aria-live="polite">
      <span className="coach-avatar coach-avatar--mascot">
        <Mascot pose={mascotPose ?? poseForClass(classification, tone)} size={84} />
      </span>
      <div className={`coach-bubble__box ${toneClass}`.trim()}>
        <span className="coach-bubble__tail" aria-hidden="true" />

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
