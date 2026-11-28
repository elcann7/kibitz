import type { MoveClass } from '../../types/models';
import './Mascot.css';

/**
 * Kibi, the Kibitz coach: a crested lapwing ("Kiebitz") watching over your shoulder.
 * Two layers per pose (the bird and its marks: speech lines, "?", "!!", confetti) so
 * each can move on its own; the motion is pure CSS and stops for reduced motion.
 */
export type MascotPose = 'talk' | 'think' | 'happy' | 'shock' | 'celebrate';

export const MASCOT_POSES: readonly MascotPose[] = ['talk', 'think', 'happy', 'shock', 'celebrate'];

/** Which pose fits a move classification (or a coach tone when there is no move). */
export function poseForClass(cls?: MoveClass | null, tone?: 'neutral' | 'success' | 'mistake' | 'blunder'): MascotPose {
  switch (cls) {
    case 'brilliant':
    case 'great':
      return 'celebrate';
    case 'best':
    case 'excellent':
    case 'good':
    case 'book':
      return 'happy';
    case 'inaccuracy':
    case 'mistake':
    case 'miss':
      return 'think';
    case 'blunder':
      return 'shock';
    default:
      break;
  }
  if (tone === 'success') return 'happy';
  if (tone === 'mistake') return 'think';
  if (tone === 'blunder') return 'shock';
  return 'talk';
}

export interface MascotProps {
  pose?: MascotPose;
  /** Rendered size in px (square). */
  size?: number;
  /** Play the motion (default true). Static when false or when the user prefers reduced motion. */
  animate?: boolean;
  className?: string;
}

export function Mascot({ pose = 'talk', size = 64, animate = true, className }: MascotProps) {
  const base = `${import.meta.env.BASE_URL}mascot/${pose}`;
  const cls = ['mascot', `mascot--${pose}`, animate ? 'mascot--animate' : '', className ?? ''].filter(Boolean).join(' ');
  return (
    // key: restart the animation when the pose changes
    <span key={pose} className={cls} style={{ width: size, height: size }} aria-hidden="true">
      <img className="mascot__layer mascot__deco" src={`${base}-deco.webp`} alt="" draggable={false} />
      <img className="mascot__layer mascot__bird" src={`${base}-bird.webp`} alt="" draggable={false} />
    </span>
  );
}
