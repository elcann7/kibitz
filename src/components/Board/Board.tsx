import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ClassBadge } from '../ClassBadge';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import {
  canMovePiece,
  clamp,
  coordsToSquare,
  diffBoardPositions,
  getPieceImageUrl,
  isLightSquare,
  parseFenPieces,
  resolveAnnotationColor,
  squareToCoords,
  toggleAnnotationArrow,
  toggleAnnotationCircle,
} from './boardUtils';
import type {
  AnnotationArrow,
  AnnotationCircle,
  AnnotationColor,
  BoardArrow,
  BoardProps,
  LegalMoveTarget,
  PieceCode,
  PieceColor,
  PromotionPiece,
  Square,
} from './types';
import './Board.css';

interface ActiveDragState {
  pointerId: number;
  from: Square;
  piece: PieceCode;
  wasAlreadySelected: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  lastClientX: number;
  lastMoveTime: number;
  vx: number;
  angle: number;
  angularVel: number;
  hasMoved: boolean;
  squareSize: number;
  boardLeft: number;
  boardTop: number;
  hoveredSquare: Square | null;
}

interface PendingSnap {
  to: Square;
  fromX: number;
  fromY: number;
  angle: number;
}

interface ScopedSelection {
  fen: string;
  square: Square;
}

interface ScopedPromotion {
  fen: string;
  from: Square;
  to: Square;
  color: PieceColor;
}

interface ScopedAnnotations {
  fen: string;
  arrows: AnnotationArrow[];
  circles: AnnotationCircle[];
}

interface ActiveAnnotDrag {
  pointerId: number;
  fen: string;
  from: Square;
  to: Square | null;
  color: AnnotationColor;
}

const ANNOT_COLOR_VAR: Record<AnnotationColor, string> = {
  green: 'var(--board-annot-green)',
  red: 'var(--board-annot-red)',
  blue: 'var(--board-annot-blue)',
  orange: 'var(--board-annot-orange)',
};

const EMPTY_ANNOTATIONS: { arrows: AnnotationArrow[]; circles: AnnotationCircle[] } = {
  arrows: [],
  circles: [],
};

const SPRING_STIFFNESS = 420;
const SPRING_DAMPING = 32;
const SWAY_VELOCITY_FACTOR = 0.04;
const SWAY_MAX_DEG = 10;
const DRAG_ACTIVATION_PX = 3;
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
/**
 * Piece slide timing. 140ms with an expo-out curve moved most of the distance in the
 * first frames and read as a jump; a slightly longer, even curve reads as a glide.
 */
const MOVE_MS = 220;
const MOVE_EASE = 'cubic-bezier(0.25, 0.1, 0.25, 1)';
const SNAP_MS = 130;
const PROMOTION_ORDER: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function renderArrowGeometry(
  fromSq: Square,
  toSq: Square,
  orientation: 'white' | 'black',
  color: string,
  key: string,
) {
  const from = squareToCoords(fromSq, orientation);
  const to = squareToCoords(toSq, orientation);
  const x1 = (from.col + 0.5) * 100;
  const y1 = (from.row + 0.5) * 100;
  const x2 = (to.col + 0.5) * 100;
  const y2 = (to.row + 0.5) * 100;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  if (length < 1) return null;

  const ux = dx / length;
  const uy = dy / length;
  const px = -uy;
  const py = ux;

  const startOffset = 18;
  const tipInset = 12;
  const headLength = 34;
  const headHalfWidth = 22;

  const sx = x1 + ux * startOffset;
  const sy = y1 + uy * startOffset;
  const tipX = x2 - ux * tipInset;
  const tipY = y2 - uy * tipInset;
  const baseX = tipX - ux * headLength;
  const baseY = tipY - uy * headLength;

  const leftX = baseX + px * headHalfWidth;
  const leftY = baseY + py * headHalfWidth;
  const rightX = baseX - px * headHalfWidth;
  const rightY = baseY - py * headHalfWidth;

  return (
    <g key={key}>
      <line
        x1={sx}
        y1={sy}
        x2={baseX}
        y2={baseY}
        stroke={color}
        strokeWidth="15"
        strokeLinecap="round"
      />
      <polygon
        points={`${tipX},${tipY} ${leftX},${leftY} ${rightX},${rightY}`}
        fill={color}
      />
    </g>
  );
}

function renderArrowSvg(
  arrow: BoardArrow,
  orientation: 'white' | 'black',
  index: number,
) {
  const color =
    arrow.variant === 'played'
      ? 'var(--board-arrow-played)'
      : 'var(--board-arrow-best)';
  return renderArrowGeometry(
    arrow.from,
    arrow.to,
    orientation,
    color,
    `${arrow.from}-${arrow.to}-${arrow.variant ?? 'best'}-${index}`,
  );
}

function renderAnnotationCircleSvg(
  circle: AnnotationCircle,
  orientation: 'white' | 'black',
) {
  const coords = squareToCoords(circle.square, orientation);
  const cx = (coords.col + 0.5) * 100;
  const cy = (coords.row + 0.5) * 100;
  return (
    <circle
      key={`circle-${circle.square}-${circle.color}`}
      cx={cx}
      cy={cy}
      r="43"
      fill="none"
      stroke={ANNOT_COLOR_VAR[circle.color]}
      strokeWidth="8"
    />
  );
}

export function Board({
  fen,
  orientation = 'white',
  interactive = true,
  movableColor = 'both',
  getLegalMoves,
  lastMove = null,
  checkSquare = null,
  hintSquare = null,
  arrows = [],
  badge = null,
  showCoordinates = true,
  boardTheme,
  pieceSet: pieceSetProp,
  onMove,
  onSelectSquare,
  className,
}: BoardProps) {
  const { t } = useI18n();
  const storePieceSet = useAppStore((s) => s.settings.pieceSet);
  const pieceSet = pieceSetProp ?? storePieceSet;
  const boardRef = useRef<HTMLDivElement | null>(null);
  const captureLayerRef = useRef<HTMLDivElement | null>(null);
  const pieceElsRef = useRef<Map<Square, HTMLImageElement>>(new Map());
  const dragImgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<ActiveDragState | null>(null);
  const annotDragRef = useRef<ActiveAnnotDrag | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const pendingSnapRef = useRef<PendingSnap | null>(null);
  const prevPiecesRef = useRef<Map<Square, PieceCode> | null>(null);

  const [selection, setSelection] = useState<ScopedSelection | null>(null);
  const [promotion, setPromotion] = useState<ScopedPromotion | null>(null);
  const [scopedAnnotations, setScopedAnnotations] = useState<ScopedAnnotations>({
    fen,
    arrows: [],
    circles: [],
  });
  const [annotPreview, setAnnotPreview] = useState<{
    fen: string;
    from: Square;
    to: Square;
    color: AnnotationColor;
  } | null>(null);
  const [draggingDisplay, setDraggingDisplay] = useState<{
    from: Square;
    piece: PieceCode;
    squareSize: number;
  } | null>(null);
  const [hoveredSquare, setHoveredSquare] = useState<Square | null>(null);

  const selectedSquare = selection && selection.fen === fen ? selection.square : null;
  const activePromotion = promotion && promotion.fen === fen ? promotion : null;
  const userAnnotations =
    scopedAnnotations.fen === fen ? scopedAnnotations : EMPTY_ANNOTATIONS;
  const activeAnnotPreview = annotPreview && annotPreview.fen === fen ? annotPreview : null;
  const hasUserAnnotations =
    userAnnotations.arrows.length > 0 || userAnnotations.circles.length > 0;

  // Clear user annotations on left-click anywhere on the page
  useEffect(() => {
    if (!hasUserAnnotations) return;
    const onGlobalPointerDown = (event: PointerEvent) => {
      if (event.button === 0) {
        setScopedAnnotations({ fen, arrows: [], circles: [] });
      }
    };
    window.addEventListener('pointerdown', onGlobalPointerDown);
    return () => window.removeEventListener('pointerdown', onGlobalPointerDown);
  }, [fen, hasUserAnnotations]);

  const pieces = useMemo(() => parseFenPieces(fen), [fen]);

  const legalTargets = useMemo<Map<Square, LegalMoveTarget>>(() => {
    const map = new Map<Square, LegalMoveTarget>();
    if (!interactive || !selectedSquare || !getLegalMoves) return map;
    const targets = getLegalMoves(selectedSquare);
    for (const target of targets) {
      map.set(target.to, target);
    }
    return map;
  }, [interactive, selectedSquare, getLegalMoves]);

  // Animate moved pieces (140ms slide or 90ms drag-snap) and captured piece fade (100ms)
  // via Web Animations API so transitions run on the compositor with zero extra renders.
  useLayoutEffect(() => {
    const prev = prevPiecesRef.current;
    prevPiecesRef.current = pieces;
    if (!prev) return;

    const pendingSnap = pendingSnapRef.current;
    pendingSnapRef.current = null;

    if (prefersReducedMotion()) return;

    const diff = diffBoardPositions(prev, pieces);
    const boardRect = boardRef.current?.getBoundingClientRect();
    const sqSize = boardRect ? boardRect.width / 8 : 0;

    for (const moved of diff.moved) {
      const el = pieceElsRef.current.get(moved.to);
      if (!el || typeof el.animate !== 'function') continue;

      if (pendingSnap && pendingSnap.to === moved.to && sqSize > 0) {
        const destCoords = squareToCoords(moved.to, orientation);
        const destX = destCoords.col * sqSize;
        const destY = destCoords.row * sqSize;
        const dx = pendingSnap.fromX - destX;
        const dy = pendingSnap.fromY - destY;
        el.animate(
          [
            {
              transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.08) rotate(${pendingSnap.angle.toFixed(2)}deg)`,
            },
            {
              transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
            },
          ],
          {
            duration: SNAP_MS,
            easing: EASE_OUT,
          },
        );
      } else {
        const fromCoords = squareToCoords(moved.from, orientation);
        const toCoords = squareToCoords(moved.to, orientation);
        const scaleFactor = 100 / 88;
        const dxPct = (fromCoords.col - toCoords.col) * 100 * scaleFactor;
        const dyPct = (fromCoords.row - toCoords.row) * 100 * scaleFactor;
        el.animate(
          [
            { transform: `translate3d(${dxPct.toFixed(2)}%, ${dyPct.toFixed(2)}%, 0)` },
            { transform: 'translate3d(0, 0, 0)' },
          ],
          {
            duration: MOVE_MS,
            easing: MOVE_EASE,
          },
        );
      }
    }

    const captureLayer = captureLayerRef.current;
    if (captureLayer && diff.captured.length > 0) {
      for (const cap of diff.captured) {
        const coords = squareToCoords(cap.square, orientation);
        const slot = document.createElement('div');
        slot.className = 'board__capture-ghost-slot';
        slot.style.left = `${coords.col * 12.5}%`;
        slot.style.top = `${coords.row * 12.5}%`;
        slot.style.width = '12.5%';
        slot.style.height = '12.5%';

        const img = document.createElement('img');
        img.className = 'board__capture-ghost';
        img.src = getPieceImageUrl(cap.piece, pieceSet);
        img.alt = '';
        img.draggable = false;

        slot.appendChild(img);
        captureLayer.appendChild(slot);

        if (typeof slot.animate === 'function') {
          const anim = slot.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 160,
            easing: 'ease-out',
            fill: 'forwards',
          });
          anim.onfinish = () => slot.remove();
          anim.oncancel = () => slot.remove();
        } else {
          window.setTimeout(() => slot.remove(), 100);
        }
      }
    }
  }, [pieces, orientation, pieceSet]);

  // Escape key closes promotion picker
  useEffect(() => {
    if (!activePromotion) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPromotion(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activePromotion]);

  const stopDragLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => stopDragLoop, [stopDragLoop]);

  const applyDragTransform = useCallback((state: ActiveDragState, reduced: boolean) => {
    const img = dragImgRef.current;
    if (!img) return;
    const pieceSize = state.squareSize * 0.88;
    const tx = state.x - pieceSize / 2;
    const ty = state.y - pieceSize / 2;
    const scale = reduced ? 1.04 : 1.08;
    const angle = reduced ? 0 : state.angle;
    img.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale}) rotate(${angle.toFixed(2)}deg)`;
  }, []);

  const startDragLoop = useCallback(() => {
    stopDragLoop();
    const reduced = prefersReducedMotion();
    lastFrameTimeRef.current = performance.now();

    const tick = (now: number) => {
      const state = dragRef.current;
      if (!state || !state.hasMoved) {
        rafRef.current = null;
        return;
      }

      const dt = Math.min(Math.max((now - lastFrameTimeRef.current) / 1000, 0.001), 0.032);
      lastFrameTimeRef.current = now;

      if (!reduced) {
        const idleMs = now - state.lastMoveTime;
        if (idleMs > 18) {
          state.vx *= Math.exp(-dt * 20);
          if (Math.abs(state.vx) < 2) state.vx = 0;
        }

        const targetAngle = clamp(
          state.vx * SWAY_VELOCITY_FACTOR,
          -SWAY_MAX_DEG,
          SWAY_MAX_DEG,
        );
        const force =
          SPRING_STIFFNESS * (targetAngle - state.angle) -
          SPRING_DAMPING * state.angularVel;
        state.angularVel += force * dt;
        state.angle += state.angularVel * dt;
      } else {
        state.angle = 0;
        state.angularVel = 0;
      }

      applyDragTransform(state, reduced);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applyDragTransform, stopDragLoop]);

  const triggerSnapBack = useCallback(
    (state: ActiveDragState) => {
      if (prefersReducedMotion()) return;
      const el = pieceElsRef.current.get(state.from);
      if (!el || typeof el.animate !== 'function') return;

      const destCoords = squareToCoords(state.from, orientation);
      const destX = destCoords.col * state.squareSize;
      const destY = destCoords.row * state.squareSize;
      const fromX = state.x - state.squareSize / 2;
      const fromY = state.y - state.squareSize / 2;
      const dx = fromX - destX;
      const dy = fromY - destY;

      el.animate(
        [
          {
            transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.08) rotate(${state.angle.toFixed(2)}deg)`,
          },
          {
            transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
          },
        ],
        {
          duration: SNAP_MS,
          easing: EASE_OUT,
        },
      );
    },
    [orientation],
  );

  const attemptMove = useCallback(
    (from: Square, target: LegalMoveTarget, snap?: PendingSnap) => {
      const piece = pieces.get(from);
      if (target.promotion && piece) {
        const color = piece[0] as PieceColor;
        setPromotion({ fen, from, to: target.to, color });
        setSelection(null);
        onSelectSquare?.(null);
        return;
      }

      if (snap) {
        pendingSnapRef.current = snap;
      }
      setSelection(null);
      onSelectSquare?.(null);
      onMove?.(from, target.to);
    },
    [fen, onMove, onSelectSquare, pieces],
  );

  const squareFromClientPoint = useCallback(
    (clientX: number, clientY: number, rect: DOMRect): Square | null => {
      const relX = clientX - rect.left;
      const relY = clientY - rect.top;
      if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) {
        return null;
      }
      const col = Math.floor((relX / rect.width) * 8);
      const row = Math.floor((relY / rect.height) * 8);
      return coordsToSquare(col, row, orientation);
    },
    [orientation],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const boardEl = boardRef.current;
      if (!boardEl) return;

      // Right-button drag draws an arrow; right-click on a square toggles a circle
      if (event.pointerType === 'mouse' && event.button === 2) {
        if (activePromotion) return;
        const rect = boardEl.getBoundingClientRect();
        const square = squareFromClientPoint(event.clientX, event.clientY, rect);
        if (!square) return;
        event.preventDefault();
        const color = resolveAnnotationColor({
          shiftKey: event.shiftKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          altKey: event.altKey,
        });
        boardEl.setPointerCapture(event.pointerId);
        annotDragRef.current = {
          pointerId: event.pointerId,
          fen,
          from: square,
          to: square,
          color,
        };
        setAnnotPreview({ fen, from: square, to: square, color });
        return;
      }

      // Left-click clears user annotations even on non-interactive boards
      if (event.button === 0 && hasUserAnnotations) {
        setScopedAnnotations({ fen, arrows: [], circles: [] });
      }

      if (!interactive || activePromotion) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;

      const rect = boardEl.getBoundingClientRect();
      const square = squareFromClientPoint(event.clientX, event.clientY, rect);
      if (!square) return;

      if (selectedSquare && selectedSquare !== square) {
        const target = legalTargets.get(square);
        if (target) {
          event.preventDefault();
          attemptMove(selectedSquare, target);
          return;
        }
      }

      const piece = pieces.get(square);
      if (!piece || !canMovePiece(piece, movableColor)) {
        if (selectedSquare !== null) {
          setSelection(null);
          onSelectSquare?.(null);
        }
        return;
      }

      event.preventDefault();
      boardEl.setPointerCapture(event.pointerId);

      const wasAlreadySelected = selectedSquare === square;
      setSelection({ fen, square });
      onSelectSquare?.(square);

      dragRef.current = {
        pointerId: event.pointerId,
        from: square,
        piece,
        wasAlreadySelected,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        lastClientX: event.clientX,
        lastMoveTime: performance.now(),
        vx: 0,
        angle: 0,
        angularVel: 0,
        hasMoved: false,
        squareSize: rect.width / 8,
        boardLeft: rect.left,
        boardTop: rect.top,
        hoveredSquare: square,
      };
    },
    [
      activePromotion,
      attemptMove,
      fen,
      hasUserAnnotations,
      interactive,
      legalTargets,
      movableColor,
      onSelectSquare,
      pieces,
      selectedSquare,
      squareFromClientPoint,
    ],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const annotState = annotDragRef.current;
      if (annotState && annotState.pointerId === event.pointerId) {
        const boardEl = boardRef.current;
        if (!boardEl) return;
        const rect = boardEl.getBoundingClientRect();
        const nextSq = squareFromClientPoint(event.clientX, event.clientY, rect);
        if (nextSq !== annotState.to) {
          annotState.to = nextSq;
          if (nextSq) {
            setAnnotPreview({
              fen: annotState.fen,
              from: annotState.from,
              to: nextSq,
              color: annotState.color,
            });
          } else {
            setAnnotPreview(null);
          }
        }
        return;
      }

      const state = dragRef.current;
      if (!state || state.pointerId !== event.pointerId) return;

      const now = performance.now();
      const x = event.clientX - state.boardLeft;
      const y = event.clientY - state.boardTop;

      if (!state.hasMoved) {
        const dist = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
        if (dist < DRAG_ACTIVATION_PX) return;
        state.hasMoved = true;
        setDraggingDisplay({
          from: state.from,
          piece: state.piece,
          squareSize: state.squareSize,
        });
        startDragLoop();
      }

      const dtSec = Math.max((now - state.lastMoveTime) / 1000, 0.004);
      const instantVx = (event.clientX - state.lastClientX) / dtSec;
      state.vx = state.vx * 0.45 + instantVx * 0.55;
      state.lastClientX = event.clientX;
      state.lastMoveTime = now;
      state.x = x;
      state.y = y;

      const col = Math.floor(x / state.squareSize);
      const row = Math.floor(y / state.squareSize);
      const nextHovered = coordsToSquare(col, row, orientation);
      if (nextHovered !== state.hoveredSquare) {
        state.hoveredSquare = nextHovered;
        setHoveredSquare(nextHovered);
      }
    },
    [orientation, squareFromClientPoint, startDragLoop],
  );

  const finishDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const annotState = annotDragRef.current;
      if (annotState && annotState.pointerId === event.pointerId) {
        annotDragRef.current = null;
        setAnnotPreview(null);

        const boardEl = boardRef.current;
        if (boardEl && boardEl.hasPointerCapture(event.pointerId)) {
          boardEl.releasePointerCapture(event.pointerId);
        }

        if (cancelled || annotState.fen !== fen) return;
        const rect = boardEl?.getBoundingClientRect();
        const endSq = rect
          ? squareFromClientPoint(event.clientX, event.clientY, rect)
          : annotState.to;
        if (!endSq) return;

        setScopedAnnotations((prev) => {
          const base = prev.fen === fen ? prev : { fen, arrows: [], circles: [] };
          if (endSq === annotState.from) {
            return {
              fen,
              arrows: base.arrows,
              circles: toggleAnnotationCircle(base.circles, annotState.from, annotState.color),
            };
          }
          return {
            fen,
            arrows: toggleAnnotationArrow(
              base.arrows,
              annotState.from,
              endSq,
              annotState.color,
            ),
            circles: base.circles,
          };
        });
        return;
      }

      const state = dragRef.current;
      if (!state || state.pointerId !== event.pointerId) return;

      dragRef.current = null;
      stopDragLoop();
      setDraggingDisplay(null);
      setHoveredSquare(null);

      const boardEl = boardRef.current;
      if (boardEl && boardEl.hasPointerCapture(event.pointerId)) {
        boardEl.releasePointerCapture(event.pointerId);
      }

      if (cancelled) {
        if (state.hasMoved) triggerSnapBack(state);
        return;
      }

      if (!state.hasMoved) {
        if (state.wasAlreadySelected) {
          setSelection(null);
          onSelectSquare?.(null);
        }
        return;
      }

      const rect = boardEl?.getBoundingClientRect();
      const dropSquare = rect
        ? squareFromClientPoint(event.clientX, event.clientY, rect)
        : null;

      if (dropSquare && dropSquare !== state.from) {
        const targets = getLegalMoves ? getLegalMoves(state.from) : [];
        const matched = targets.find((item) => item.to === dropSquare);
        if (matched) {
          attemptMove(state.from, matched, {
            to: dropSquare,
            fromX: state.x - state.squareSize / 2,
            fromY: state.y - state.squareSize / 2,
            angle: state.angle,
          });
          return;
        }
      }

      triggerSnapBack(state);
      if (dropSquare !== state.from) {
        setSelection(null);
        onSelectSquare?.(null);
      }
    },
    [
      attemptMove,
      fen,
      getLegalMoves,
      onSelectSquare,
      squareFromClientPoint,
      stopDragLoop,
      triggerSnapBack,
    ],
  );

  const handleChoosePromotion = useCallback(
    (piece: PromotionPiece) => {
      if (!activePromotion) return;
      const { from, to } = activePromotion;
      setPromotion(null);
      onMove?.(from, to, piece);
    },
    [activePromotion, onMove],
  );

  useLayoutEffect(() => {
    if (draggingDisplay && dragRef.current) {
      applyDragTransform(dragRef.current, prefersReducedMotion());
    }
  }, [draggingDisplay, applyDragTransform]);

  const squares = useMemo(() => {
    const list: Array<{ square: Square; row: number; col: number }> = [];
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const sq = coordsToSquare(col, row, orientation);
        if (sq) {
          list.push({ square: sq, row, col });
        }
      }
    }
    return list;
  }, [orientation]);

  const badgeCoords = badge ? squareToCoords(badge.square, orientation) : null;

  const promotionLayout = useMemo(() => {
    if (!activePromotion) return null;
    const coords = squareToCoords(activePromotion.to, orientation);
    const fromTop = coords.row === 0;
    const piecesList = fromTop ? PROMOTION_ORDER : [...PROMOTION_ORDER].reverse();
    return {
      col: coords.col,
      fromTop,
      piecesList,
    };
  }, [activePromotion, orientation]);

  const promotionPieceLabels: Record<PromotionPiece, string> = {
    q: t('board.queen'),
    r: t('board.rook'),
    b: t('board.bishop'),
    n: t('board.knight'),
  };

  return (
    <div
      ref={boardRef}
      className={className ? `board ${className}` : 'board'}
      data-board-theme={boardTheme}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
    >
      <div className="board__grid" role="grid" aria-label="Chessboard">
        {squares.map(({ square, row, col }) => {
          const light = isLightSquare(square);
          const piece = pieces.get(square);
          const isSelected = selectedSquare === square;
          const isLastMove =
            lastMove !== null && (lastMove.from === square || lastMove.to === square);
          const isCheck = checkSquare === square;
          const isHint = hintSquare === square;
          const legalTarget = legalTargets.get(square);
          const isHoverLegal =
            draggingDisplay !== null && hoveredSquare === square && legalTarget !== undefined;
          const isDraggedOrigin = draggingDisplay?.from === square;
          const isMovable =
            interactive && piece !== undefined && canMovePiece(piece, movableColor);

          const squareClasses = [
            'board__square',
            light ? 'board__square--light' : 'board__square--dark',
            isMovable || legalTarget ? 'board__square--interactive' : '',
          ]
            .filter(Boolean)
            .join(' ');

          const pieceClasses = isDraggedOrigin
            ? 'board__piece board__piece--hidden'
            : 'board__piece';

          return (
            <div
              key={square}
              className={squareClasses}
              data-square={square}
              role="gridcell"
            >
              {isLastMove && <span className="board__overlay board__overlay--last-move" />}
              {isSelected && <span className="board__overlay board__overlay--selected" />}
              {isHint && <span className="board__overlay board__overlay--hint" />}
              {isCheck && <span className="board__overlay board__overlay--check" />}
              {isHoverLegal && <span className="board__overlay board__overlay--hover-target" />}

              {showCoordinates && col === 0 && (
                <span className="board__coord board__coord--rank" aria-hidden="true">
                  {square[1]}
                </span>
              )}
              {showCoordinates && row === 7 && (
                <span className="board__coord board__coord--file" aria-hidden="true">
                  {square[0]}
                </span>
              )}

              {legalTarget && !legalTarget.capture && (
                <span className="board__legal-dot" aria-hidden="true" />
              )}
              {legalTarget && legalTarget.capture && (
                <svg
                  className="board__legal-ring"
                  viewBox="0 0 100 100"
                  aria-hidden="true"
                >
                  <circle
                    cx="50"
                    cy="50"
                    r="43"
                    fill="none"
                    stroke="var(--board-legal-dot)"
                    strokeWidth="9"
                  />
                </svg>
              )}

              {piece && (
                <img
                  ref={(el) => {
                    if (el) {
                      pieceElsRef.current.set(square, el);
                    } else {
                      pieceElsRef.current.delete(square);
                    }
                  }}
                  src={getPieceImageUrl(piece, pieceSet)}
                  alt={piece}
                  draggable={false}
                  className={pieceClasses}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Transient captured-piece fade layer */}
      <div ref={captureLayerRef} className="board__capture-layer" aria-hidden="true" />

      {/* Arrows & user annotations SVG layer */}
      {(arrows.length > 0 ||
        userAnnotations.circles.length > 0 ||
        userAnnotations.arrows.length > 0 ||
        (activeAnnotPreview && activeAnnotPreview.from !== activeAnnotPreview.to)) && (
        <svg className="board__arrows" viewBox="0 0 800 800" aria-hidden="true">
          {userAnnotations.circles.map((circle) =>
            renderAnnotationCircleSvg(circle, orientation),
          )}
          {arrows.map((arrow, idx) => renderArrowSvg(arrow, orientation, idx))}
          {userAnnotations.arrows.map((arrow, idx) =>
            renderArrowGeometry(
              arrow.from,
              arrow.to,
              orientation,
              ANNOT_COLOR_VAR[arrow.color],
              `user-${arrow.from}-${arrow.to}-${arrow.color}-${idx}`,
            ),
          )}
          {activeAnnotPreview &&
            activeAnnotPreview.from !== activeAnnotPreview.to &&
            renderArrowGeometry(
              activeAnnotPreview.from,
              activeAnnotPreview.to,
              orientation,
              ANNOT_COLOR_VAR[activeAnnotPreview.color],
              'user-preview',
            )}
        </svg>
      )}

      {/* Square classification badge layer */}
      {badge && badgeCoords && (
        <div className="board__badge-layer" aria-hidden="true">
          <div
            className="board__badge-slot"
            style={{
              left: `${badgeCoords.col * 12.5}%`,
              top: `${badgeCoords.row * 12.5}%`,
              width: '12.5%',
              height: '12.5%',
            }}
          >
            <div className="board__badge-anchor">
              <ClassBadge
                key={`${badge.square}-${badge.classification}-${badge.animateKey ?? ''}`}
                classification={badge.classification}
                size="board"
                animate
              />
            </div>
          </div>
        </div>
      )}

      {/* Dragged piece layer */}
      {draggingDisplay && (
        <div className="board__drag-layer" aria-hidden="true">
          <img
            ref={dragImgRef}
            src={getPieceImageUrl(draggingDisplay.piece, pieceSet)}
            alt=""
            draggable={false}
            className="board__drag-piece"
            style={{
              width: `${draggingDisplay.squareSize * 0.88}px`,
              height: `${draggingDisplay.squareSize * 0.88}px`,
            }}
          />
        </div>
      )}

      {/* Promotion picker */}
      {activePromotion && promotionLayout && (
        <>
          <div
            className="board__promotion-backdrop"
            onPointerDown={(e) => {
              e.stopPropagation();
              setPromotion(null);
            }}
          />
          <div
            className="board__promotion-column"
            role="dialog"
            aria-label={t('board.choosePromotion')}
            style={{
              left: `${promotionLayout.col * 12.5}%`,
              top: promotionLayout.fromTop ? '0%' : undefined,
              bottom: promotionLayout.fromTop ? undefined : '0%',
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {promotionLayout.piecesList.map((pieceKey) => {
              const code = `${activePromotion.color}${pieceKey.toUpperCase()}` as PieceCode;
              return (
                <button
                  key={pieceKey}
                  type="button"
                  className="board__promotion-option"
                  aria-label={promotionPieceLabels[pieceKey]}
                  onClick={() => handleChoosePromotion(pieceKey)}
                >
                  <img
                    src={getPieceImageUrl(code, pieceSet)}
                    alt={promotionPieceLabels[pieceKey]}
                    draggable={false}
                  />
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
