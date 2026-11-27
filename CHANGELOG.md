# Changelog

## Phase 2 — Games + Engine + Review (2026-11-27)

### Built
- **Stockfish 19 Web Worker & Analysis Pipeline:** Added `stockfish@19` dependency and `scripts/copy-stockfish.mjs` (wired to `predev`/`prebuild`) serving `stockfish-19-lite.js/.wasm` (when `crossOriginIsolated`) with single-threaded fallback `stockfish-19-lite-single.js/.wasm` from `public/stockfish/`. Built `src/engine/stockfish.ts` (UCI handshake, `Threads` / `Hash 64` / `MultiPV 2`, White-POV score conversion, terminal position bypass, Dexie `evalCache` lookup/write, cancellation, and idle/unmount termination), `src/engine/analyseGame.ts` (integrating lead-owned `classifyPly`, `gamePhase`, `gameAccuracy`, and `positionWinWhite`), and `src/engine/analysisQueue.ts` (serial queue with live progress events, cancel, and startup resume).
- **Openings & Book Detection:** Added `scripts/build-openings.mjs` fetching Lichess `a.tsv`–`e.tsv` into `src/data/openings.json` (3,865 ECO entries with 4-field EPDs) and `src/data/openings.ts` for Book detection (`moveNumber <= 15`) and deepest opening name matching.
- **Dexie v2 Schema:** Bumped `OutpostDB` in `src/db/index.ts` to version 2 and updated `src/types/models.ts` so `analyses` stores full `PlyInput` + `PlyResult` + `winsWhite` + per-ply `%clk` clock seconds (allowing `explain()` to re-render immediately on language switch) and `evalCache` stores `PositionEval`.
- **chess.com Archive Sync & PGN Import:** Built `src/services/chesscom.ts` and `src/services/useChessComSync.ts` fetching finished games only via `/pub/player/{u}/games/archives` (current month + previous month on first import, max 50 games, serial requests, `uuid` deduplication, ETag/`If-None-Match` with browser CORS fallback, HTTP 429 exponential backoff, 20 s Page Visibility polling). Built `src/services/pgn.ts` preserving `%clk` comments per ply, plus `PastePgnDialog` and first-run `ConnectAccountForm` (on Today and reachable from Games; no default username shipped).
- **Games Screen (`SPEC §6.2`):** Implemented `src/pages/GamesPage.tsx` with the games table (date, side swatch, opponent + rating, result, time control, opening name, accuracy, live analysis status/progress, cancel/analyse/review actions), time-class filters, manual sync, and Paste PGN trigger.
- **Review Screen (`SPEC §6.3`):** Implemented `src/pages/ReviewPage.tsx` with Summary view first (both players' accuracies in large Plex Mono, per-class counts table with `ClassBadge`, no fake ratings), vertical `EvalBar`, interactive `Board` with played/best arrows and animated destination-square `ClassBadge`, Coach panel rendering live `explain()` headlines and Source Serif sentences on AZ/EN toggle, `Show best` / `Retry` (with quick Stockfish check accepting engine best or `<= 2` win% loss) / `Next` controls, clickable SVG `EvalGraph` with class-coloured markers, two-column move list with badges, and full keyboard shortcuts (`←`/`→`, `Home`/`End`, `b`, `r`, `f`).
- **Tests:** Added unit tests for UCI White-POV parsing/MultiPV/terminal checks (`src/engine/stockfish.test.ts`), openings lookup/book detection (`src/data/openings.test.ts`), PGN replay & `%clk` extraction (`src/services/pgn.test.ts`), and chess.com game mapping (`src/services/chesscom.test.ts`).

### Known Missing (Planned for Later Phases)
- Lichess puzzle dataset, puzzle player, Glicko-2-lite rating, and personal mistake puzzles (Phase 3).
- Validated opening courses JSON, Learn & Drill modes, and SM-2 spaced repetition (Phase 4).
- Live Today checklist metrics/stats, Progress rating chart & weakness profile, README screenshots, and removal of temporary `/dev/board` sandbox (Phase 5).

## Phase 1 — Foundation (2026-11-27)

### Built
- **Project scaffold:** Vite + React 19 + TypeScript (strict, `noUncheckedIndexedAccess`), React Router v7, Zustand v5, Dexie v4, `chess.js` 1.4, `lucide-react`, `oxlint`, and `vitest` configured in the repository root. COOP/COEP headers (`same-origin` / `require-corp`) configured in `vite.config.ts` for both `dev` and `preview`.
- **Design tokens & self-hosted fonts:** `src/styles/tokens.css` and `src/styles/global.css` implementing Dark and Light UI themes, Olive / Walnut / Slate board themes, all 10 semantic classification colours, 4px spacing grid, radii, and reduced-motion overrides. Self-hosted `@fontsource` Latin + Latin-Extended subsets for IBM Plex Sans, IBM Plex Mono, and Source Serif 4 (covering Azerbaijani `ə ğ ı ş ç ö ü İ`).
- **Dexie schema & state:** `OutpostDB` in `src/db/index.ts` with stores for `games`, `analyses`, `evalCache` (keyed by FEN), `puzzleProgress`, `srsCards`, and `settings`, plus JSON export/import validation and cache clearing. Reactive Zustand store (`src/store/useAppStore.ts`) with system theme detection on first run.
- **Typed i18n (AZ + EN):** `src/i18n/az.ts`, `src/i18n/en.ts`, and `useI18n` hook enforcing compile-time key parity, AZ default, and English chess terms across both languages.
- **App shell & routing:** Collapsible desktop sidebar (220px → 64px) with footer controls (Settings, theme toggle, AZ/EN toggle, sync status indicator) and mobile bottom tab bar (5 items) + compact mobile utility bar. All routes (`/`, `/games`, `/review/:id`, `/puzzles`, `/openings`, `/progress`, `/settings`) wired with styled placeholders.
- **Settings screen (`SPEC §6.7`):** Full Settings screen covering chess.com username, language, UI theme, board theme swatches, `cburnett` piece preview, WebAudio sound toggle/volume/test buttons, engine depth (14/16/18/20), worker threads with `crossOriginIsolated` status, auto-analyse toggle, JSON backup export/import, eval cache reset, and About/Licences.
- **WebAudio sounds:** `src/audio/sounds.ts` synthesising `move`, `capture`, `check`, `success`, and `fail` effects with configurable enabled flag and default 40% volume.
- **Reusable Board & ClassBadge:** `src/components/Board/` with pointer-capture drag + velocity sway spring (`clamp(vx * 0.04, -14deg, 14deg)`, stiffness 420, damping 32) in `requestAnimationFrame`, 90ms drop snap, 140ms move slide, 100ms capture fade, click-to-move, legal move dots/capture rings, last-move/selected/hint/check highlights, SVG arrows layer, board flip, corner coordinates, promotion picker, `ClassBadge` square slot (all 10 custom SVG/text glyphs), and full `prefers-reduced-motion` support. Downloaded official `cburnett` SVGs (CC BY-SA 3.0) to `public/pieces/cburnett/`.
- **Temporary `/dev/board` sandbox:** Interactive `chess.js` harness for testing dragging, click-to-move, promotion, castling, flip, arrows, badges, coordinates, and sounds.

### Known Missing (Planned for Later Phases)
- Stockfish Web Worker integration, chess.com archive polling, game analysis queue, and full Review screen (Phase 2).
- Lichess puzzle data script, puzzle player, Glicko-2-lite rating, and personal mistake puzzles (Phase 3).
- Openings database, validated course JSONs, Learn & Drill modes, and SM-2 scheduler (Phase 4).
- Live Today checklist data, Progress charts/weakness profile, and README with screenshots (Phase 5).
- Temporary `/dev/board` route should be removed once Review/Puzzles screens land.
