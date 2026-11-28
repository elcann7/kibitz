import { useId, type ReactNode } from 'react';
import './BotAvatar.css';

export interface BotAvatarProps {
  /** Bot level ID from BOT_LEVELS (e.g. 'r250', 'r1000', 'max'). */
  botId: string;
  /** Rendered pixel width & height (readable at 32–40px, crisp at 160px). */
  size?: number;
  className?: string;
  /** Optional accessible label; omitted marks the graphic decorative. */
  label?: string;
}

const INK = '#24211D';
const BLUSH = '#E08479';

interface HumanBaseProps {
  bg: string;
  skin: string;
  shirt: string;
  collar?: string;
  backHair?: ReactNode;
  frontHair: ReactNode;
  eyes?: 'happy' | 'eager' | 'cheerful' | 'smirk' | 'warm' | 'calm' | 'wink' | 'sharp' | 'thoughtful' | 'composed' | 'fierce' | 'serene';
  mouth?: 'bigSmile' | 'grin' | 'smirk' | 'smile' | 'gentle' | 'daring' | 'measured' | 'fierce';
  cheekBlush?: boolean;
  accessory?: ReactNode;
  behindBody?: ReactNode;
}

function ChibiEyes({ kind }: { kind: NonNullable<HumanBaseProps['eyes']> }) {
  switch (kind) {
    case 'happy':
      return (
        <g>
          <ellipse cx="48" cy="58" rx="4.2" ry="5" fill={INK} />
          <circle cx="49.5" cy="56.3" r="1.6" fill="#FFFFFF" />
          <ellipse cx="72" cy="58" rx="4.2" ry="5" fill={INK} />
          <circle cx="73.5" cy="56.3" r="1.6" fill="#FFFFFF" />
          <path d="M43 49.5 Q48 47 52.5 49.5" stroke={INK} strokeWidth="2.1" strokeLinecap="round" fill="none" />
          <path d="M67.5 49.5 Q72 47 77 49.5" stroke={INK} strokeWidth="2.1" strokeLinecap="round" fill="none" />
        </g>
      );
    case 'eager':
      return (
        <g>
          <ellipse cx="48" cy="58" rx="4.3" ry="5.1" fill={INK} />
          <circle cx="49.6" cy="56.2" r="1.7" fill="#FFFFFF" />
          <ellipse cx="72" cy="58" rx="4.3" ry="5.1" fill={INK} />
          <circle cx="73.6" cy="56.2" r="1.7" fill="#FFFFFF" />
          <path d="M42.5 49.5 L53 51.5" stroke={INK} strokeWidth="2.3" strokeLinecap="round" />
          <path d="M77.5 49.5 L67 51.5" stroke={INK} strokeWidth="2.3" strokeLinecap="round" />
        </g>
      );
    case 'cheerful':
      return (
        <g>
          <path d="M43 58.5 Q48 53 53 58.5" stroke={INK} strokeWidth="3.2" strokeLinecap="round" fill="none" />
          <path d="M67 58.5 Q72 53 77 58.5" stroke={INK} strokeWidth="3.2" strokeLinecap="round" fill="none" />
          <path d="M43.5 50.5 Q48 48.5 52.5 50.5" stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M67.5 50.5 Q72 48.5 76.5 50.5" stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none" />
        </g>
      );
    case 'smirk':
      return (
        <g>
          <ellipse cx="48" cy="58.5" rx="3.9" ry="4.5" fill={INK} />
          <circle cx="49.4" cy="57" r="1.5" fill="#FFFFFF" />
          <ellipse cx="72" cy="58.5" rx="3.9" ry="4.5" fill={INK} />
          <circle cx="73.4" cy="57" r="1.5" fill="#FFFFFF" />
          <path d="M43 50.5 L52.5 51.5" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M67.5 51.2 Q72.5 47.5 77.5 49.5" stroke={INK} strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </g>
      );
    case 'wink':
      return (
        <g>
          <ellipse cx="48" cy="58" rx="4.1" ry="4.8" fill={INK} />
          <circle cx="49.5" cy="56.4" r="1.6" fill="#FFFFFF" />
          <path d="M67 58.2 Q72 54.5 77 58.2" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />
          <path d="M43 50 Q48 47.5 53 50" stroke={INK} strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M67 50.5 L77 49" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
        </g>
      );
    case 'sharp':
      return (
        <g>
          <ellipse cx="48" cy="58.5" rx="4" ry="4.4" fill={INK} />
          <circle cx="49.4" cy="57.1" r="1.4" fill="#FFFFFF" />
          <ellipse cx="72" cy="58.5" rx="4" ry="4.4" fill={INK} />
          <circle cx="73.4" cy="57.1" r="1.4" fill="#FFFFFF" />
          <path d="M42.5 50.2 L53 52" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M77.5 50.2 L67 52" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );
    case 'thoughtful':
      return (
        <g>
          <ellipse cx="48" cy="58.5" rx="3.7" ry="4.2" fill={INK} />
          <circle cx="49.2" cy="57.2" r="1.35" fill="#FFFFFF" />
          <ellipse cx="72" cy="58.5" rx="3.7" ry="4.2" fill={INK} />
          <circle cx="73.2" cy="57.2" r="1.35" fill="#FFFFFF" />
          <path d="M43 51.2 L53 51.2" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M67 51.2 L77 51.2" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );
    case 'composed':
      return (
        <g>
          <ellipse cx="48" cy="58.5" rx="3.8" ry="4.3" fill={INK} />
          <circle cx="49.3" cy="57.2" r="1.4" fill="#FFFFFF" />
          <ellipse cx="72" cy="58.5" rx="3.8" ry="4.3" fill={INK} />
          <circle cx="73.3" cy="57.2" r="1.4" fill="#FFFFFF" />
          <path d="M42.8 55.2 L52.5 55.6" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M67.5 55.6 L77.2 55.2" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M43.5 50.8 Q48 49.4 52.8 51" stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M67.2 51 Q72 49.4 76.5 50.8" stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none" />
        </g>
      );
    case 'fierce':
      return (
        <g>
          <ellipse cx="48" cy="58.5" rx="4" ry="4.3" fill={INK} />
          <circle cx="49.4" cy="57.2" r="1.4" fill="#FFFFFF" />
          <ellipse cx="72" cy="58.5" rx="4" ry="4.3" fill={INK} />
          <circle cx="73.4" cy="57.2" r="1.4" fill="#FFFFFF" />
          <path d="M42 49.5 L53.5 53" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M78 49.5 L66.5 53" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
        </g>
      );
    case 'serene':
      return (
        <g>
          <ellipse cx="48" cy="58.5" rx="3.8" ry="4.4" fill={INK} />
          <circle cx="49.3" cy="57" r="1.45" fill="#FFFFFF" />
          <ellipse cx="72" cy="58.5" rx="3.8" ry="4.4" fill={INK} />
          <circle cx="73.3" cy="57" r="1.45" fill="#FFFFFF" />
          <path d="M43 50.8 Q48 49 53 50.8" stroke={INK} strokeWidth="2.1" strokeLinecap="round" fill="none" />
          <path d="M67 50.8 Q72 49 77 50.8" stroke={INK} strokeWidth="2.1" strokeLinecap="round" fill="none" />
        </g>
      );
    case 'calm':
    case 'warm':
    default:
      return (
        <g>
          <ellipse cx="48" cy="58.2" rx="3.9" ry="4.7" fill={INK} />
          <circle cx="49.4" cy="56.6" r="1.5" fill="#FFFFFF" />
          <ellipse cx="72" cy="58.2" rx="3.9" ry="4.7" fill={INK} />
          <circle cx="73.4" cy="56.6" r="1.5" fill="#FFFFFF" />
          <path d="M43 50.5 Q48 48.5 52.8 50.5" stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M67.2 50.5 Q72 48.5 77 50.5" stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none" />
        </g>
      );
  }
}

function ChibiMouth({ kind }: { kind: NonNullable<HumanBaseProps['mouth']> }) {
  switch (kind) {
    case 'bigSmile':
      return (
        <path
          d="M52.5 68.5 Q60 76.5 67.5 68.5 Z"
          fill="#C95954"
          stroke={INK}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      );
    case 'grin':
      return (
        <path
          d="M52.5 68.8 Q60 75 67.5 68.8"
          stroke={INK}
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'smirk':
      return (
        <path
          d="M54 70 Q61 72 67 67.8"
          stroke={INK}
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'daring':
      return (
        <path
          d="M53.5 69.5 Q61 74 68 67.5"
          stroke={INK}
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'measured':
      return (
        <path
          d="M55 70 Q60 71.8 65 70"
          stroke={INK}
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'fierce':
      return (
        <path
          d="M53 70.5 Q60 74.5 67.5 68.5"
          stroke={INK}
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'gentle':
      return (
        <path
          d="M55 69.2 Q60 72.8 65 69.2"
          stroke={INK}
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'smile':
    default:
      return (
        <path
          d="M54 69 Q60 73.8 66 69"
          stroke={INK}
          strokeWidth="2.3"
          strokeLinecap="round"
          fill="none"
        />
      );
  }
}

function ChibiHuman({
  bg,
  skin,
  shirt,
  collar,
  backHair,
  frontHair,
  eyes = 'warm',
  mouth = 'smile',
  cheekBlush = true,
  accessory,
  behindBody,
  clipId,
}: HumanBaseProps & { clipId: string }) {
  return (
    <g clipPath={`url(#${clipId})`}>
      {/* Soft flat editorial backdrop */}
      <circle cx="60" cy="60" r="57" fill={bg} />

      {/* Back hair layer behind ears & body */}
      {backHair}
      {behindBody}

      {/* Small chibi shoulders & torso */}
      <path
        d="M34 118 C34 95 43 86 60 86 C77 86 86 95 86 118 Z"
        fill={shirt}
        stroke={INK}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />

      {/* Neck & optional collar */}
      <rect x="54.5" y="79" width="11" height="10" rx="4" fill={skin} stroke={INK} strokeWidth="2.2" />
      {collar && (
        <path
          d="M49 87.5 L60 95.5 L71 87.5"
          fill={collar}
          stroke={INK}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      )}

      {/* Chibi ears */}
      <circle cx="31.5" cy="59" r="5.2" fill={skin} stroke={INK} strokeWidth="2.4" />
      <circle cx="88.5" cy="59" r="5.2" fill={skin} stroke={INK} strokeWidth="2.4" />

      {/* Big round chibi head */}
      <ellipse cx="60" cy="56" rx="28.5" ry="26.5" fill={skin} stroke={INK} strokeWidth="2.6" />

      {/* Subtle warm cheek dots */}
      {cheekBlush && (
        <g opacity="0.34">
          <ellipse cx="40.5" cy="64.5" rx="4.2" ry="2.6" fill={BLUSH} />
          <ellipse cx="79.5" cy="64.5" rx="4.2" ry="2.6" fill={BLUSH} />
        </g>
      )}

      {/* Expressive face */}
      <ChibiEyes kind={eyes} />
      <ChibiMouth kind={mouth} />

      {/* Front hair */}
      {frontHair}

      {/* Signature chess accessory */}
      {accessory}
    </g>
  );
}

/** Friendly chibi fish-shaped robot for Stockfish 19 (Max). */
function StockfishBotArt({ clipId }: { clipId: string }) {
  return (
    <g clipPath={`url(#${clipId})`}>
      <circle cx="60" cy="60" r="57" fill="#D2E1EA" />

      {/* Antenna with brass bobble */}
      <path d="M60 28 L60 15" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="60" cy="13.5" r="4.2" fill="#D9A441" stroke={INK} strokeWidth="2.4" />

      {/* Robotic tail fin peeking on right */}
      <path
        d="M84 68 L104 54 L101 68 L104 82 Z"
        fill="#4E8CA3"
        stroke={INK}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path d="M90 68 L101 68" stroke={INK} strokeWidth="2" strokeLinecap="round" />

      {/* Dorsal fin crest on top of head */}
      <path
        d="M46 31 C52 20 68 20 75 31 Z"
        fill="#4E8CA3"
        stroke={INK}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />

      {/* Small robotic chest/body */}
      <path
        d="M41 118 C41 97 47 89 60 89 C73 89 79 97 79 118 Z"
        fill="#5E7A8C"
        stroke={INK}
        strokeWidth="2.6"
      />
      {/* Mini chessboard emblem on chest */}
      <rect x="52" y="96" width="16" height="12" rx="2.5" fill="#E6EEF2" stroke={INK} strokeWidth="2" />
      <rect x="54" y="98" width="4" height="4" fill="#3B5B6E" />
      <rect x="62" y="98" width="4" height="4" fill="#3B5B6E" />
      <rect x="58" y="102" width="4" height="4" fill="#3B5B6E" />

      {/* Side pectoral robot fins */}
      <path
        d="M34 73 C23 73 20 83 28 89 C33 91 38 86 38 81 Z"
        fill="#4E8CA3"
        stroke={INK}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M86 73 C95 74 96 84 89 89 C84 91 81 86 81 81 Z"
        fill="#4E8CA3"
        stroke={INK}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Big round chibi metallic fish-robot head */}
      <ellipse cx="60" cy="60" rx="31" ry="28" fill="#DCE5EB" stroke={INK} strokeWidth="2.8" />
      {/* Teal top shell cap */}
      <path
        d="M31 54 C33 36 46 32 60 32 C74 32 87 36 89 54 C80 46 40 46 31 54 Z"
        fill="#4E8CA3"
        stroke={INK}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />

      {/* Rivet cheek bolts */}
      <circle cx="35.5" cy="65" r="2.2" fill="#8EA3B0" stroke={INK} strokeWidth="1.5" />
      <circle cx="84.5" cy="65" r="2.2" fill="#8EA3B0" stroke={INK} strokeWidth="1.5" />

      {/* Dark flat visor screen */}
      <rect x="38" y="49" width="44" height="26" rx="11" fill="#23292F" stroke={INK} strokeWidth="2.4" />

      {/* Friendly chibi LED eyes (flat shapes, zero glow) */}
      <circle cx="50" cy="60" r="4.6" fill="#63C7BD" />
      <circle cx="51.6" cy="58.4" r="1.5" fill="#FFFFFF" />
      <circle cx="70" cy="60" r="4.6" fill="#63C7BD" />
      <circle cx="71.6" cy="58.4" r="1.5" fill="#FFFFFF" />

      {/* Cute digital smile */}
      <path
        d="M54 68.2 Q60 72.4 66 68.2"
        stroke="#D9A441"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
    </g>
  );
}

function renderBotArtwork(botId: string, clipId: string) {
  switch (botId) {
    // 250 Pip — Beginner · Pawn badge
    case 'r250':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#DCE7D3"
          skin="#F6D2B8"
          shirt="#4E7E42"
          collar="#F2EFE8"
          eyes="happy"
          mouth="bigSmile"
          backHair={
            <circle cx="60" cy="49" r="32" fill="#8C5230" stroke={INK} strokeWidth="2.5" />
          }
          frontHair={
            <g>
              <path
                d="M31 53 C32 32 46 25 60 25 C74 25 88 32 89 53 C82 41 72 40 64 43 C58 37 46 38 39 45 C35 47 33 50 31 53 Z"
                fill="#8C5230"
                stroke={INK}
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              {/* Cute cowlick tuft */}
              <path
                d="M57 26 C55 17 65 15 67 22 C63 22 61 24 61 26 Z"
                fill="#8C5230"
                stroke={INK}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
            </g>
          }
          accessory={
            /* Brass pawn badge pinned on sweater */
            <g transform="translate(65, 92)">
              <circle cx="8" cy="9" r="9.5" fill="#D9A441" stroke={INK} strokeWidth="2.1" />
              <circle cx="8" cy="5.8" r="2.6" fill="#24211D" />
              <path d="M5.2 12.8 L6.8 8.3 H9.2 L10.8 12.8 Z" fill="#24211D" />
              <rect x="4.2" y="12.5" width="7.6" height="2" rx="0.9" fill="#24211D" />
            </g>
          }
        />
      );

    // 400 Mila — Attacker · Queen coronet
    case 'r400':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#F2DDD4"
          skin="#F0C6A4"
          shirt="#B94848"
          collar="#F8ECE5"
          eyes="eager"
          mouth="grin"
          backHair={
            <g>
              {/* Twin chibi hair puffs */}
              <circle cx="30" cy="37" r="13" fill="#2F2420" stroke={INK} strokeWidth="2.5" />
              <circle cx="90" cy="37" r="13" fill="#2F2420" stroke={INK} strokeWidth="2.5" />
              <circle cx="60" cy="50" r="30.5" fill="#2F2420" stroke={INK} strokeWidth="2.5" />
            </g>
          }
          frontHair={
            <path
              d="M31.5 54 C33 34 45 27 60 27 C75 27 87 34 88.5 54 C81 44 74 42 66 43 L61 36 L55 43 C46 41 38 44 31.5 54 Z"
              fill="#2F2420"
              stroke={INK}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          }
          accessory={
            /* Tilted golden queen's coronet */
            <g transform="translate(60, 26) rotate(-7)">
              <path
                d="M-14 4 L-16 -7 L-7 -1 L0 -10 L7 -1 L16 -7 L14 4 Z"
                fill="#E3B249"
                stroke={INK}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <circle cx="-16" cy="-8" r="2.2" fill="#F8F3E8" stroke={INK} strokeWidth="1.6" />
              <circle cx="0" cy="-11.5" r="2.5" fill="#F8F3E8" stroke={INK} strokeWidth="1.6" />
              <circle cx="16" cy="-8" r="2.2" fill="#F8F3E8" stroke={INK} strokeWidth="1.6" />
            </g>
          }
        />
      );

    // 600 Toby — Beginner · Knit knight hat
    case 'r600':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#D8E4EE"
          skin="#F9D8C0"
          shirt="#3E5F8A"
          eyes="cheerful"
          mouth="bigSmile"
          frontHair={
            <path
              d="M34 46 L42 39 L47 46 L56 38 L64 46 L73 39 L79 46 L86 44 C82 37 40 37 34 46 Z"
              fill="#CFA15A"
              stroke={INK}
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
          }
          accessory={
            /* Playful chess knight knit beanie */
            <g>
              {/* Little knight crest/mane ridge on top */}
              <path
                d="M46 25 C48 15 56 12 63 14 C70 15 74 20 75 26"
                fill="#D9A441"
                stroke={INK}
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              {/* Pointed knight ears on hat */}
              <path d="M40 28 L35 16 L49 23 Z" fill="#46727E" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
              <path d="M80 28 L85 16 L71 23 Z" fill="#46727E" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
              {/* Main beanie dome */}
              <path
                d="M31 44 C32 25 45 20 60 20 C75 20 88 25 89 44 Z"
                fill="#46727E"
                stroke={INK}
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              {/* Ribbed cuff */}
              <rect x="29" y="37" width="62" height="9" rx="4.5" fill="#F0E9DC" stroke={INK} strokeWidth="2.4" />
            </g>
          }
        />
      );

    // 800 Nora — Attacker · Round brass glasses
    case 'r800':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#EFE5C8"
          skin="#D69B72"
          shirt="#744B7A"
          collar="#F6F1E7"
          eyes="smirk"
          mouth="smirk"
          backHair={
            <path
              d="M27 56 C27 32 41 23 60 23 C79 23 93 32 93 56 L92 78 C85 82 78 82 76 76 L44 76 C42 82 35 82 28 78 Z"
              fill="#6E3328"
              stroke={INK}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          }
          frontHair={
            <path
              d="M31 48 C33 30 45 25 60 25 C75 25 87 30 89 48 C81 44 72 43 60 43 C48 43 39 44 31 48 Z"
              fill="#6E3328"
              stroke={INK}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          }
          accessory={
            /* Round scholar glasses */
            <g>
              <circle cx="47.5" cy="58.5" r="9.5" fill="#FFFFFF" fillOpacity="0.22" stroke="#C59337" strokeWidth="2.6" />
              <circle cx="72.5" cy="58.5" r="9.5" fill="#FFFFFF" fillOpacity="0.22" stroke="#C59337" strokeWidth="2.6" />
              <path d="M57 58.5 H63" stroke="#C59337" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M31.5 57.5 L38 58.5 M82 58.5 L88.5 57.5" stroke="#C59337" strokeWidth="2.3" strokeLinecap="round" />
            </g>
          }
        />
      );

    // 1000 Leo — Solid · Striped scarf
    case 'r1000':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#EFE0D1"
          skin="#E2B48D"
          shirt="#4A6B47"
          eyes="warm"
          mouth="smile"
          backHair={
            <ellipse cx="60" cy="49" rx="31" ry="28" fill="#3F2D23" stroke={INK} strokeWidth="2.5" />
          }
          frontHair={
            <path
              d="M31 53 C32 32 45 25 60 25 C76 25 88 33 89 52 C83 41 72 39 58 43 C46 46 37 46 31 53 Z"
              fill="#3F2D23"
              stroke={INK}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          }
          accessory={
            /* Striped warm scarf around neck */
            <g>
              <rect x="39" y="81" width="42" height="12.5" rx="6" fill="#C45E3E" stroke={INK} strokeWidth="2.4" />
              <rect x="49" y="82.2" width="5" height="10" fill="#F2E8D5" />
              <rect x="65" y="82.2" width="5" height="10" fill="#F2E8D5" />
              <path
                d="M66 91 L76 91 L79 113 L68 113 Z"
                fill="#C45E3E"
                stroke={INK}
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <rect x="67.5" y="101" width="10" height="4" fill="#F2E8D5" />
            </g>
          }
        />
      );

    // 1200 Ivy — Solid · Studio headphones
    case 'r1200':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#D4E7E2"
          skin="#F5D6BE"
          shirt="#2F6F6D"
          collar="#EBF3F1"
          eyes="calm"
          mouth="gentle"
          backHair={
            <path
              d="M27 56 C27 31 41 24 60 24 C79 24 93 31 93 56 L95 92 C86 95 79 92 78 86 L42 86 C41 92 34 95 25 92 Z"
              fill="#232225"
              stroke={INK}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          }
          frontHair={
            <path
              d="M31 54 C33 32 45 26 60 26 C75 26 87 32 89 54 C82 44 71 40 60 36 C49 40 38 44 31 54 Z"
              fill="#232225"
              stroke={INK}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          }
          accessory={
            /* Studio headphones */
            <g>
              <path
                d="M28 57 C28 31 42 19 60 19 C78 19 92 31 92 57"
                fill="none"
                stroke="#43474C"
                strokeWidth="5.2"
                strokeLinecap="round"
              />
              <path
                d="M28 57 C28 31 42 19 60 19 C78 19 92 31 92 57"
                fill="none"
                stroke={INK}
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <rect x="22" y="49" width="11" height="20" rx="5.5" fill="#D9A441" stroke={INK} strokeWidth="2.4" />
              <rect x="87" y="49" width="11" height="20" rx="5.5" fill="#D9A441" stroke={INK} strokeWidth="2.4" />
            </g>
          }
        />
      );

    // 1400 Felix — Gambiteer · Jaunty beret with gold pin
    case 'r1400':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#F2DFC6"
          skin="#F8D5B9"
          shirt="#C48A2B"
          collar="#2F2B27"
          eyes="wink"
          mouth="daring"
          backHair={
            <ellipse cx="60" cy="50" rx="31" ry="27" fill="#B8562C" stroke={INK} strokeWidth="2.5" />
          }
          frontHair={
            <g>
              <path
                d="M32 52 C34 38 47 34 62 38 C74 41 83 41 88 52 C83 44 74 44 64 44 C51 44 41 44 32 52 Z"
                fill="#B8562C"
                stroke={INK}
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              {/* Subtle freckles */}
              <circle cx="40" cy="63" r="1" fill="#A8613E" />
              <circle cx="43.5" cy="64.5" r="1" fill="#A8613E" />
              <circle cx="76.5" cy="64.5" r="1" fill="#A8613E" />
              <circle cx="80" cy="63" r="1" fill="#A8613E" />
            </g>
          }
          accessory={
            /* Tilted artist/gambiteer beret with tiny brass badge */
            <g transform="translate(60, 31) rotate(8)">
              <path
                d="M-31 8 C-30 -8 -10 -15 8 -13 C24 -11 33 -1 29 9 C14 4 -14 4 -31 8 Z"
                fill="#3F5A6E"
                stroke={INK}
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <path d="M2 -13 L4 -18" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
              <circle cx="14" cy="-3" r="3.6" fill="#E3B249" stroke={INK} strokeWidth="1.8" />
            </g>
          }
        />
      );

    // 1600 Sasha — Tactician · Checkered chessboard headband
    case 'r1600':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#D9DFF0"
          skin="#C48962"
          shirt="#3D4B73"
          eyes="sharp"
          mouth="smirk"
          backHair={
            <path
              d="M28 56 C28 31 42 23 60 23 C78 23 92 31 92 56 L90 73 L30 73 Z"
              fill="#564F73"
              stroke={INK}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          }
          frontHair={
            <path
              d="M31 53 C32 32 45 25 60 25 C75 25 88 32 89 53 C83 45 76 42 68 44 L73 36 L58 43 L44 37 C38 41 34 46 31 53 Z"
              fill="#564F73"
              stroke={INK}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          }
          accessory={
            /* Crisp black-and-cream checkered chess headband */
            <g>
              <rect x="31" y="36" width="58" height="9" rx="3.5" fill="#F2ECE1" stroke={INK} strokeWidth="2.3" />
              <rect x="34" y="37.2" width="6.5" height="3.3" fill={INK} />
              <rect x="47" y="37.2" width="6.5" height="3.3" fill={INK} />
              <rect x="60" y="37.2" width="6.5" height="3.3" fill={INK} />
              <rect x="73" y="37.2" width="6.5" height="3.3" fill={INK} />
              <rect x="40.5" y="40.5" width="6.5" height="3.3" fill={INK} />
              <rect x="53.5" y="40.5" width="6.5" height="3.3" fill={INK} />
              <rect x="66.5" y="40.5" width="6.5" height="3.3" fill={INK} />
              <rect x="79.5" y="40.5" width="6.5" height="3.3" fill={INK} />
            </g>
          }
        />
      );

    // 1800 Viktor — Positional · Brass monocle
    case 'r1800':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#E6DFD3"
          skin="#EFC9AE"
          shirt="#6B5340"
          collar="#F3EEE5"
          eyes="thoughtful"
          mouth="measured"
          cheekBlush={false}
          backHair={
            <ellipse cx="60" cy="48" rx="30" ry="26" fill="#464442" stroke={INK} strokeWidth="2.5" />
          }
          frontHair={
            <g>
              <path
                d="M31.5 51 C32 32 45 25 60 25 C75 25 88 32 88.5 51 C82 40 72 37 56 39 C45 40 36 44 31.5 51 Z"
                fill="#464442"
                stroke={INK}
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              {/* Silver temple streaks */}
              <path d="M35 42 C38 38 42 36 45 36" stroke="#BEB9B0" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M85 42 C82 38 78 36 75 36" stroke="#BEB9B0" strokeWidth="2.4" strokeLinecap="round" />
            </g>
          }
          accessory={
            /* Classic brass monocle + subtle chain */
            <g>
              <circle cx="72" cy="58.5" r="9.5" fill="#FFFFFF" fillOpacity="0.22" stroke="#D9A441" strokeWidth="2.7" />
              <path
                d="M81.5 60 C86 68 85 80 79 90"
                fill="none"
                stroke="#D9A441"
                strokeWidth="1.9"
                strokeDasharray="2.2 2.2"
                strokeLinecap="round"
              />
            </g>
          }
        />
      );

    // 2000 Elena — Endgame grinder · Golden rook hairpin in high bun
    case 'r2000':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#EAD9DE"
          skin="#9E6647"
          shirt="#7D3847"
          collar="#F3EAE3"
          eyes="composed"
          mouth="gentle"
          backHair={
            <g>
              {/* High sleek bun */}
              <circle cx="60" cy="21" r="12.5" fill="#3B2624" stroke={INK} strokeWidth="2.5" />
              <ellipse cx="60" cy="49" rx="30" ry="26" fill="#3B2624" stroke={INK} strokeWidth="2.5" />
            </g>
          }
          frontHair={
            <path
              d="M31.5 54 C33 33 45 27 60 27 C75 27 87 33 88.5 54 C82 43 72 39 60 39 C48 39 38 43 31.5 54 Z"
              fill="#3B2624"
              stroke={INK}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          }
          accessory={
            /* Golden rook hairpin tucked through the bun */
            <g transform="translate(60, 21) rotate(18)">
              <line x1="-22" y1="0" x2="18" y2="0" stroke="#D9A441" strokeWidth="3.2" strokeLinecap="round" />
              <line x1="-22" y1="0" x2="18" y2="0" stroke={INK} strokeWidth="1" strokeLinecap="round" />
              {/* Mini rook battlements head */}
              <path
                d="M14 -5.5 H17 V-3 H19 V-5.5 H22 V-3 H24 V-5.5 H27 V5.5 H14 Z"
                fill="#E3B249"
                stroke={INK}
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </g>
          }
        />
      );

    // 2200 Kai — Attacker · High-collar crimson cape & bishop clasp
    case 'r2200':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#F0DEC2"
          skin="#DFA97E"
          shirt="#33353A"
          eyes="fierce"
          mouth="fierce"
          cheekBlush={false}
          behindBody={
            /* Dramatic crimson high collar cape behind head/shoulders */
            <path
              d="M27 118 L32 76 L60 88 L88 76 L93 118 Z"
              fill="#A8383B"
              stroke={INK}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
          }
          backHair={
            <path
              d="M26 52 L31 32 L45 22 L62 20 L80 25 L92 37 L94 53 Z"
              fill="#1F2024"
              stroke={INK}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          }
          frontHair={
            <g>
              <path
                d="M31 52 L35 37 L46 43 L54 31 L63 42 L74 33 L82 43 L89 51 C86 32 75 24 60 24 C45 24 33 32 31 52 Z"
                fill="#1F2024"
                stroke={INK}
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              {/* Crimson hair streak */}
              <path d="M54 31 L60 43 L65 37 Z" fill="#C44145" />
            </g>
          }
          accessory={
            /* Brass bishop-style clasp on the cape */
            <g transform="translate(60, 95)">
              <circle cx="0" cy="0" r="7.2" fill="#D9A441" stroke={INK} strokeWidth="2.1" />
              <path d="M0 -4 L3.5 0.5 L0 4.2 L-3.5 0.5 Z" fill="#24211D" />
            </g>
          }
        />
      );

    // 2500 Orion — Grandmaster · King's crown
    case 'r2500':
      return (
        <ChibiHuman
          clipId={clipId}
          bg="#D5DCE8"
          skin="#8C593C"
          shirt="#2B3A55"
          collar="#E3B249"
          eyes="serene"
          mouth="measured"
          cheekBlush={false}
          backHair={
            <ellipse cx="60" cy="50" rx="31" ry="27" fill="#C7CDD6" stroke={INK} strokeWidth="2.5" />
          }
          frontHair={
            <path
              d="M31 53 C32 33 45 26 60 26 C75 26 88 33 89 53 C82 42 72 38 60 40 C48 42 38 42 31 53 Z"
              fill="#D4DAE3"
              stroke={INK}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          }
          accessory={
            /* Grandmaster king's crown with cross finial */
            <g transform="translate(60, 26)">
              <path d="M0 -18 V-10 M-3.5 -14.5 H3.5" stroke="#D9A441" strokeWidth="2.8" strokeLinecap="round" />
              <path
                d="M-16 4 L-19 -8 L-8 -2 L0 -11 L8 -2 L19 -8 L16 4 Z"
                fill="#E3B249"
                stroke={INK}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
              <rect x="-16" y="2" width="32" height="5" rx="2" fill="#C9922C" stroke={INK} strokeWidth="2.1" />
            </g>
          }
        />
      );

    // Max — Stockfish 19 · Friendly fish-shaped robot
    case 'max':
      return <StockfishBotArt clipId={clipId} />;

    default:
      return <StockfishBotArt clipId={clipId} />;
  }
}

export function BotAvatar({ botId, size = 40, className, label }: BotAvatarProps) {
  const rawId = useId();
  const clipId = `bot-clip-${rawId.replace(/:/g, '')}`;

  return (
    <span
      className={className ? `bot-avatar ${className}` : 'bot-avatar'}
      style={{ width: size, height: size }}
    >
      <svg
        className="bot-avatar__svg"
        width={size}
        height={size}
        viewBox="0 0 120 120"
        fill="none"
        role={label ? 'img' : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
      >
        <defs>
          <clipPath id={clipId}>
            <circle cx="60" cy="60" r="56" />
          </clipPath>
        </defs>
        {renderBotArtwork(botId, clipId)}
        {/* Crisp outer ring that adapts cleanly to both dark & light themes */}
        <circle cx="60" cy="60" r="56" stroke="var(--line)" strokeWidth="3.5" />
      </svg>
    </span>
  );
}
