/**
 * Original filled duotone SVG icons for Kibitz navigation.
 * Each icon uses currentColor with a subtle 0.32 secondary fill layer
 * so every section carries its own calm token colour in both Dark & Light themes.
 */
export interface NavIconProps {
  size?: number;
  className?: string;
}

export function TodayNavIcon({ size = 20, className }: NavIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3.5" fill="currentColor" fillOpacity="0.28" />
      <path d="M3 8.5C3 6.567 4.567 5 6.5 5H17.5C19.433 5 21 6.567 21 8.5V10H3V8.5Z" fill="currentColor" />
      <rect x="7" y="2.75" width="2.4" height="4.25" rx="1.2" fill="currentColor" />
      <rect x="14.6" y="2.75" width="2.4" height="4.25" rx="1.2" fill="currentColor" />
      <path
        d="M8.8 15.2L11 17.4L15.6 12.6"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PlayNavIcon({ size = 20, className }: NavIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="18.2" width="16" height="2.8" rx="1.4" fill="currentColor" fillOpacity="0.35" />
      <path
        d="M8.2 18.2L9.4 13.6L6.6 12.6C5.9 12.3 5.6 11.5 5.9 10.8L7.6 7.4C8.4 5.7 10.1 4.6 12 4.6H13.6L14.5 3.1C14.8 2.6 15.6 2.8 15.7 3.4L16 5.2C17.6 6.2 18.6 8 18.5 10.1C18.3 13.4 16.6 15.8 16.4 18.2H8.2Z"
        fill="currentColor"
      />
      <circle cx="11.2" cy="8.6" r="1.15" fill="var(--surface)" />
    </svg>
  );
}

export function GamesNavIcon({ size = 20, className }: NavIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="3.5" fill="currentColor" fillOpacity="0.24" />
      <rect x="5.5" y="5.5" width="4.33" height="4.33" rx="0.8" fill="currentColor" />
      <rect x="14.17" y="5.5" width="4.33" height="4.33" rx="0.8" fill="currentColor" />
      <rect x="9.83" y="9.83" width="4.34" height="4.34" rx="0.8" fill="currentColor" />
      <rect x="5.5" y="14.17" width="4.33" height="4.33" rx="0.8" fill="currentColor" />
      <rect x="14.17" y="14.17" width="4.33" height="4.33" rx="0.8" fill="currentColor" />
    </svg>
  );
}

export function AnalysisNavIcon({ size = 20, className }: NavIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="10.8" cy="10.8" r="7.3" fill="currentColor" fillOpacity="0.28" />
      <path
        d="M10.8 3.5C6.768 3.5 3.5 6.768 3.5 10.8C3.5 14.832 6.768 18.1 10.8 18.1C14.832 18.1 18.1 14.832 18.1 10.8C18.1 6.768 14.832 3.5 10.8 3.5ZM10.8 6C13.451 6 15.6 8.149 15.6 10.8C15.6 13.451 13.451 15.6 10.8 15.6C8.149 15.6 6 13.451 6 10.8C6 8.149 8.149 6 10.8 6Z"
        fill="currentColor"
      />
      <path d="M10.8 7.8L12.6 10.8L10.8 13.8L9 10.8L10.8 7.8Z" fill="currentColor" />
      <path
        d="M16.2 16.2L20.5 20.5"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function PuzzlesNavIcon({ size = 20, className }: NavIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3.5" fill="currentColor" fillOpacity="0.25" />
      <path
        d="M10.4 4H7.5C5.567 4 4 5.567 4 7.5V10.4H5.7C6.86 10.4 7.8 11.34 7.8 12.5C7.8 13.66 6.86 14.6 5.7 14.6H4V16.5C4 18.433 5.567 20 7.5 20H16.5C18.433 20 20 18.433 20 16.5V7.5C20 5.567 18.433 4 16.5 4H14.6V5.7C14.6 6.86 13.66 7.8 12.5 7.8C11.34 7.8 10.4 6.86 10.4 5.7V4Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function OpeningsNavIcon({ size = 20, className }: NavIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 6.2C9.6 4.7 6.3 4.3 3.5 4.8C3.2 4.86 3 5.12 3 5.42V17.9C3 18.28 3.34 18.56 3.72 18.5C6.4 18.08 9.6 18.5 12 20V6.2Z"
        fill="currentColor"
      />
      <path
        d="M12 6.2C14.4 4.7 17.7 4.3 20.5 4.8C20.8 4.86 21 5.12 21 5.42V17.9C21 18.28 20.66 18.56 20.28 18.5C17.6 18.08 14.4 18.5 12 20V6.2Z"
        fill="currentColor"
        fillOpacity="0.4"
      />
    </svg>
  );
}

export function LessonsNavIcon({ size = 20, className }: NavIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 4L2.5 8.8L12 13.6L21.5 8.8L12 4Z" fill="currentColor" />
      <path
        d="M6.2 12.4V16.6C6.2 18.2 8.8 19.6 12 19.6C15.2 19.6 17.8 18.2 17.8 16.6V12.4L12 15.3L6.2 12.4Z"
        fill="currentColor"
        fillOpacity="0.38"
      />
    </svg>
  );
}

export function ProgressNavIcon({ size = 20, className }: NavIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3.5" y="13.5" width="4" height="7" rx="1.3" fill="currentColor" fillOpacity="0.38" />
      <rect x="10" y="9.5" width="4" height="11" rx="1.3" fill="currentColor" fillOpacity="0.65" />
      <rect x="16.5" y="4.5" width="4" height="16" rx="1.3" fill="currentColor" />
    </svg>
  );
}

export function SettingsNavIcon({ size = 20, className }: NavIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M10.4 3.2C10.5 2.5 11.1 2 11.8 2H12.2C12.9 2 13.5 2.5 13.6 3.2L14 5.1C14.7 5.3 15.4 5.6 16 6L17.7 5C18.3 4.6 19.1 4.7 19.5 5.2L19.8 5.5C20.3 6 20.3 6.8 19.9 7.4L18.8 9C19.2 9.6 19.5 10.3 19.7 11L21.5 11.4C22.2 11.5 22.7 12.1 22.7 12.8V13.2C22.7 13.9 22.2 14.5 21.5 14.6L19.7 15C19.5 15.7 19.2 16.4 18.8 17L19.9 18.6C20.3 19.2 20.2 20 19.7 20.5L19.4 20.8C18.9 21.3 18.1 21.3 17.5 20.9L15.9 19.9C15.3 20.3 14.6 20.6 13.9 20.8L13.6 22.6C13.5 23.3 12.9 23.8 12.2 23.8H11.8C11.1 23.8 10.5 23.3 10.4 22.6L10.1 20.8C9.4 20.6 8.7 20.3 8.1 19.9L6.5 20.9C5.9 21.3 5.1 21.2 4.6 20.7L4.3 20.4C3.8 19.9 3.8 19.1 4.2 18.5L5.2 16.9C4.8 16.3 4.5 15.6 4.3 14.9L2.5 14.6C1.8 14.5 1.3 13.9 1.3 13.2V12.8C1.3 12.1 1.8 11.5 2.5 11.4L4.3 11C4.5 10.3 4.8 9.6 5.2 9L4.2 7.4C3.8 6.8 3.9 6 4.4 5.5L4.7 5.2C5.2 4.7 6 4.7 6.6 5.1L8.2 6.1C8.8 5.7 9.5 5.4 10.2 5.2L10.4 3.2Z"
        fill="currentColor"
        fillOpacity="0.3"
      />
      <circle cx="12" cy="12.9" r="3.4" fill="currentColor" />
    </svg>
  );
}

export function FriendsNavIcon({ size = 20, className }: NavIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="16.4" cy="8" r="3.1" fill="currentColor" fillOpacity="0.32" />
      <path d="M12.6 19.5C12.9 16.4 14.4 14.2 16.6 14.2C19 14.2 20.7 16.4 21 19.5H12.6Z" fill="currentColor" fillOpacity="0.32" />
      <circle cx="8.6" cy="7.6" r="3.5" fill="currentColor" />
      <path d="M2.6 20C2.9 16.2 5.2 13.6 8.6 13.6C12 13.6 14.3 16.2 14.6 20H2.6Z" fill="currentColor" />
    </svg>
  );
}
