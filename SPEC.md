# Kibitz — SPEC

Local-first chess **review and learning** app for players of all levels up to ~2000+ Elo.
chess.com is built for playing; Kibitz is built for learning: every screen ends in a concrete
thing to practise. Runs locally in the browser (`npm run dev`), no server, no accounts, no paid APIs.

> "Kibitz": a kibitzer is the onlooker who comments on a game, which is what the app does —
> reviewing your finished games, explaining mistakes, and turning them into training.

---

## 1. Brief (3 pillars)

- **Goal:** after every chess.com game the game appears automatically, gets a full engine review
  (Brilliant … Blunder, accuracy, coach explanation per move), and its mistakes become personal
  puzzles. Every day the app hands a ready session: review → puzzles → opening drill.
- **Boundaries:** post-game only. Never analyse a game in progress (chess.com fair play). The
  chess.com public API only returns finished games; keep it that way, no screen reading, no
  scraping of live pages. Do not copy chess.com assets (piece art, icons, sounds, logo, name).
  No neon, glow, glassmorphism, gradient heroes, emoji in UI chrome, sparkle icons.
- **Done when:** (a) entering a username imports real games, (b) a game reviews end to end in
  under ~2 min with classifications that match intuition on known games, (c) daily puzzles and
  opening drill work with spaced repetition, (d) AZ/EN switch changes all UI text, (e) build,
  lint and typecheck are clean, (f) screens verified at 1440 and 390 widths.

## 2. Stack (fixed)

- Vite + React 19 + TypeScript (strict). React Router. Zustand for UI state.
- `chess.js` 1.4 (BSD-2) for rules, SAN/FEN/PGN.
- `stockfish` npm 19.x (GPL-3, so the repo is GPL-3) in a **Web Worker**. Use the multi-threaded
  lite build when `crossOriginIsolated` (set COOP/COEP headers in `vite.config.ts` for dev and
  preview), otherwise fall back to the single-threaded lite build.
- Dexie 4 (IndexedDB) for games, analyses, puzzle progress, SRS cards, settings.
- **Own board component** (no react-chessboard, no chessground). Pieces: `cburnett` SVG set
  (CC BY-SA 3.0, credit in README and Settings → About). Store SVGs in `public/pieces/cburnett/`.
- Fonts (self-host via `@fontsource`): **IBM Plex Sans** (UI), **IBM Plex Mono** (moves, numbers,
  tabular), **Source Serif 4** (coach text, lesson text, screen titles). All three cover
  Azerbaijani (ə ğ ı ş ç ö ü İ). Verify `ə` renders in each, no fallback box.
- i18n: tiny typed dictionary (`src/i18n/az.ts`, `src/i18n/en.ts`, same keys, TS enforces parity).
  **Chess terms are English in both languages** (Brilliant, Great, Best, Excellent, Good, Book,
  Inaccuracy, Mistake, Miss, Blunder, Fork, Pin, Skewer, Gambit, Castling, Check, Mate, Opening
  names). Default language: AZ.

## 3. Design tokens (all colours/fonts via CSS variables in `src/styles/tokens.css`; nothing hardcoded in components)

Direction: warm graphite, quiet, typography-led, like a good dev tool at night (Claude Code /
chess.com's calm dark UI as mood, not as source). The board and the classification marks are the
only saturated things on screen.

### Dark (default)
| token | hex | why |
|---|---|---|
| `--bg` | `#1E1D1B` | warm near-black, not blue; long evening sessions |
| `--surface` | `#272623` | panels |
| `--surface-2` | `#312F2B` | hover, selected row, inputs |
| `--line` | `#3B3934` | 1px hairlines |
| `--text` | `#ECE8E1` | 13.8:1 on bg |
| `--muted` | `#A6A096` | 6.5:1 on bg, 5.2:1 on surface-2 |
| `--accent` | `#D9A441` | brass, one accent: primary buttons, focus ring, active nav. Button text `#1E1D1B` = 7.5:1 |

### Light
`--bg #F6F3EE`, `--surface #FFFFFF`, `--surface-2 #EDE8E0`, `--line #DDD6CB`, `--text #1F1D1A`
(15.2:1), `--muted #6B655B` (5.2:1), `--accent #8A5F12` (5.1:1). Theme switch in Settings and a
small toggle in the sidebar footer; respects `prefers-color-scheme` on first run.

### Board themes (Settings; same in both UI themes)
- **Olive** (default) light `#EBE7D9` dark `#7E9460`
- **Walnut** light `#EAD7B7` dark `#A77C55`
- **Slate** light `#DDE2E6` dark `#7C8C9C`
- Last-move highlight: square overlay `rgba(217,164,65,0.38)` (accent family). Selected square:
  same at 0.55. Legal-move dots: `rgba(0,0,0,0.22)` circles 28% of square; capture: ring.
- Coordinates inside the board corners, Plex Mono 10px, colour = opposite square colour.

### Classification marks (semantic, independent of accent)
Round badge, 1.5px `#1E1D1B` ring, glyph in `#1E1D1B` (all ≥ 4.1:1 against the fill).

| class | fill | glyph |
|---|---|---|
| Brilliant | `#26B3A6` | `!!` |
| Great | `#5C8FE0` | `!` |
| Best | `#82AB4E` | star (SVG) |
| Excellent | `#97B86C` | check (SVG) |
| Good | `#A3AD93` | check (SVG, thinner) |
| Book | `#B08D66` | open book (SVG) |
| Inaccuracy | `#E8B83E` | `?!` |
| Mistake | `#EA8B37` | `?` |
| Miss | `#E36F5C` | x (SVG) |
| Blunder | `#DD4C42` | `??` |

Icons are **our own SVGs** drawn in `src/components/ClassBadge.tsx` (no emoji, no chess.com art).
Glyph text in Plex Sans 700. Badge sizes: 28% of square on the board (top-right corner of the
destination square, offset -15%), 18px in move lists, 40px in the review summary.

### Type scale
Plex Sans 14/20 body, 12/16 small, 600 for labels. Source Serif 4: 28/34 screen titles (500),
17/26 coach and lesson text. Plex Mono 13/20 for move lists and every number (`tabular-nums`).

### Space & shape
4px grid. Radius: 6px controls, 10px panels, 0 on the board. No drop shadows except the dragged
piece (`0 10px 18px rgba(0,0,0,0.35)`). No card grids of identical boxes.

## 4. Motion (functional, short; `prefers-reduced-motion` → all of it becomes instant)

- **Dragged piece "sway"**: while dragging, piece scales to 1.12 and rotates with horizontal
  velocity: `rotate = clamp(vx * 0.04, -14deg, 14deg)`, eased with a critically damped spring
  (stiffness ~420, damping ~32) so it swings and settles back to 0deg when the pointer stops.
  Pointer events + `requestAnimationFrame`, transform only. Snap to target square 90ms.
- Click-to-move also supported (click piece, click square). Premove not needed.
- Move animation between squares: 140ms ease-out. Captured piece fades 100ms.
- Classification badge appears on the destination square: scale 0.4 → 1.08 → 1 over 240ms,
  Brilliant/Great add a single 1-cycle ring pulse (stroke, no glow, no blur).
- Eval bar height transitions 220ms. Eval graph cursor follows the current move.
- Sounds: own short WebAudio-synthesised clicks (move, capture, check, success, fail). Toggle in
  Settings, default on, volume 40%.

## 5. Layout

Desktop (≥1024): left **sidebar** 220px (collapsible to 64px icons-only) → main area. On screens
with a board: board column takes `min(100vh - 48px, 62vw)` square, panel 360-420px to its right.
Mobile (<768): sidebar becomes a bottom tab bar (5 items), board full width, panel below.

Sidebar items (icon + label, lucide icons, 1.5 stroke):
`Today / Bu gün` · `Games / Oyunlar` · `Puzzles / Pazllar` · `Openings / Açılışlar` ·
`Progress / İnkişaf` · footer: `Settings / Ayarlar`, theme toggle, AZ/EN toggle, sync status
("Last checked 12 s ago", spinner while polling).

## 6. Screens

### 6.1 Today (`/`)
The daily session, in order, as a vertical checklist (not cards in a grid):
1. **Review your last game**: shows new games since last visit (opponent, result, time control,
   accuracy if analysed). Button "Review".
2. **Puzzles**: "10 puzzles · ~12 min", current puzzle rating, mix of personal + database.
3. **Opening drill**: "N cards due" from SRS.
4. **Your mistakes**: personal puzzles due again (from blunders/mistakes in your games).
Header: Source Serif title "Bu gün" + date, streak as plain text ("5 gün ardıcıl"), and the goal
line: current chess.com rapid rating → 1500, thin progress bar (accent). Rating from
`/pub/player/{u}/stats`.
First run (no username): one centred form "chess.com username" + explanation of what is fetched.

### 6.2 Games (`/games`)
Table (not cards): date, colour, opponent (rating), result, time control, opening name, accuracy,
status (`queued`, `analysing 34%`, `ready`). Polling: every 20 s while the tab is visible (Page
Visibility API), fetch current month archive `GET https://api.chess.com/pub/player/{u}/games/{YYYY}/{MM}`
(+ previous month on first import, max 50 games), dedupe by `uuid`. New finished games enter the
analysis queue automatically (setting: auto-analyse on/off). Paste-PGN button for any other game.
Respect API etiquette: serial requests only, handle 429 with backoff, `If-None-Match`/ETag.

### 6.3 Review (`/review/:id`)
- Left: vertical **eval bar** (white/black fill, number in Plex Mono at the end).
- Centre: board (player's colour at bottom), arrows: played move (muted), best move (accent,
  only when "Show best" or move was not Best).
- Right panel, top to bottom:
  1. **Coach line**: badge 40px + "Nf5 is a Blunder" + 1-3 sentences in Source Serif explaining
     why, in the current language (see §8). Buttons: `Show best`, `Retry` (player must find a
     better move on the board; graded like personal puzzles: within 3 win% of the best = success, within
     6% = "playable, but stronger exists, try again", worse = fail; `gradeAlternative` in
     `src/coach/wrongMove.ts`), `Next`.
  2. **Eval graph** (SVG area chart, white-advantage up), clickable, dots coloured by class for
     Mistake/Miss/Blunder/Brilliant/Great.
  3. **Move list**: two columns, SAN in Plex Mono, small badge after each move, current move
     highlighted with `--surface-2`.
- Summary view (first thing shown after analysis): both players' accuracy (large Mono numbers),
  table of counts per class for each side (rows = classes with badges, two columns), estimated
  game rating is **not** shown (no fake numbers). Button "Start review".
- Keyboard: ←/→ moves, Home/End, `b` show best, `r` retry, `f` flip.

### 6.4 Puzzles (`/puzzles`)
Modes (tabs): `Daily` (10, rating-adapted), `Themes` (fork, pin, skewer, mateIn1, mateIn2,
hangingPiece, discoveredAttack, backRankMate, trappedPiece, endgame...), `My mistakes`.
Board + side panel: "White to move", theme shown only after solving, attempts, hint (highlights
the piece to move, costs rating gain), solution. Puzzle rating: Glicko-2 (starts from the user's chess.com rating, rapid > blitz > 1200, clamped 400-2600,
RD 350). Failed puzzles re-enter queue via SRS.

### 6.5 Openings (`/openings`)
This is the learning core. Courses from beginner to intermediate (principled, trap-aware), for White and Black:
- **Principles** (5 short interactive lessons: centre, develop, castle, don't move a piece twice,
  don't bring the queen out early, each with 1-2 board exercises).
- **White: Italian Game** — Giuoco Piano (c3+d4 plan), vs Two Knights (4.Ng5 & Fried Liver ideas),
  **Evans Gambit** as the gambit branch.
- **Black vs 1.e4: 1...e5** — vs Italian (Two Knights), vs Scotch, vs early Qh5/Bc4 (Scholar's
  mate defence), vs King's Gambit (accept).
- **Black vs 1.d4: Queen's Gambit Declined** basic setup, + vs London setup.
- **Gambit library**: Evans, Danish, Scotch Gambit, Smith-Morra, King's Gambit, Englund (with the
  trap and why it's dubious), Stafford (traps, and how to refute it as White).
Each course = chapters = **lines**. A line = SAN move list + per-move short idea text (AZ & EN) +
`side` + `isGambit`. Two modes:
- **Learn**: app plays both sides slowly, shows idea text for each move, arrows.
- **Drill** (Chessable-style): position shown, player must play the repertoire move for their
  side; opponent replies automatically. Correct → card interval grows (SM-2: 1d, 3d, 7d, 16d…),
  wrong → shown correct move, card resets to 10 min. "Due today" count feeds Today screen.
Opening names/ECO from `lichess-org/chess-openings` TSV (CC0), bundled as JSON. Review also labels
the game's opening and marks Book moves from this data.

### 6.6 Progress (`/progress`)
- chess.com rapid/blitz rating history (from game archives' player ratings over time), line chart,
  1500 goal line.
- **Style & weakness profile** from all analysed games (only real computed numbers):
  - mistakes per phase (opening ≤ move 12, middlegame, endgame = ≤ 6 non-pawn pieces total),
  - average accuracy as White / Black, per time control,
  - most frequent missed motifs (from §8 motif detector),
  - "hung pieces per game", time trouble (blunders with < 10% clock left, from PGN `%clk`),
  - opening results table (opening name, games, score, avg accuracy).
  - "Focus this week": the top 2 weaknesses, each linking to a puzzle theme or an opening course.

### 6.7 Settings (`/settings`)
Username, language, theme, board theme, piece set (cburnett only in v1), sound, engine depth
(14/16/18/20, default 16) and threads, auto-analyse, export/import data (JSON), About + licences.

## 7. Analysis engine

- Worker wrapper `src/engine/stockfish.ts`: UCI, `MultiPV 2`, depth from settings, returns
  `{cp|mate, bestMove, pv, secondCp}` per FEN. Queue, cancel, progress events.
- For a game, evaluate every position (before each move) once; reuse the next position's eval as
  "after" eval. Cache by FEN in Dexie.
- Win probability (Lichess formula): `win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`,
  mate → ±100 before conversion (mate for side = 100%). Always from the mover's perspective.
- `loss = win%(best) - win%(played)` (mover's perspective, percentage points).
- Move accuracy (Lichess): `acc = 103.1668 * exp(-0.04354 * loss) - 3.1669`, clamp 0..100.
  Game accuracy = mean of (volatility-weighted mean, harmonic mean) as Lichess does; document it.
- Classification (in this order):
  1. **Book**: position after the move is in the opening DB and move number ≤ 15.
  2. **Brilliant**: loss ≤ 2, the move is a **sacrifice** (after the move the mover's piece of
     value ≥ 3 (or the moved piece) can be captured and static exchange / engine best reply
     reduces mover's material by ≥ 2 within the PV's first 2 plies), mover's win% before < 90,
     win% after ≥ 50 (not losing), and not a recapture.
  3. **Great**: played move = engine best, and (second-best line loses ≥ 15 win% vs best, i.e.
     only move) OR it changes the outcome band (losing <30% → ≥50%, or equal → winning ≥ 80%).
  4. **Best**: played = engine best (or loss ≤ 0.5).
  5. **Miss**: opponent's previous move was Mistake/Blunder and the best move now would gain ≥ 15
     win% but the played move keeps loss ≥ 10.
  6. **Excellent** loss ≤ 2 · **Good** ≤ 5 · **Inaccuracy** ≤ 10 · **Mistake** ≤ 20 · **Blunder** > 20.
  7. Already-decided guard: if mover's win% before ≥ 97 and after ≥ 95, cap at Good (no
     Mistake/Blunder spam in won positions); same for hopeless positions (≤ 3).
- Put thresholds in `src/engine/classify.ts` as named constants; unit-test with FEN fixtures
  (Vitest): a known Brilliant (e.g. a queen sacrifice leading to mate), a hanging-piece Blunder,
  a Book move, a Great only-move.

## 8. Coach explanations (rule-based, no LLM, AZ+EN templates)

`src/coach/motifs.ts` inspects positions with chess.js:
- hanging piece (moved/left piece attacked more than defended or by a lower-value piece),
- fork (best reply attacks ≥ 2 pieces of value ≥ 3 or king + piece),
- pin / skewer along lines to king or queen,
- mate threat / missed mate (engine mate score),
- back-rank weakness, trapped piece (no safe squares), material won/lost in PV (count pieces).
`src/coach/explain.ts` turns (class, motifs, pv) into 1-3 sentences, e.g.
EN: "Nf5 leaves your bishop on d6 undefended. After Qxd6 you lose a piece. Better was Be7."
AZ: "Nf5 d6-dakı filini müdafiəsiz qoyur. Qxd6-dan sonra bir fiqur itirirsən. Daha yaxşısı Be7 idi."
Chess terms stay English. Never invent a motif that the detector did not find; fallback text is
generic ("The engine prefers Be7: it keeps the advantage, +1.2 → +0.3").

## 9. Data

- `scripts/build-puzzles.py`: stream `https://database.lichess.org/lichess_db_puzzle.csv.zst`
  (310 MB, CC0) with `zstandard`, keep `Rating 400-1900`, `Popularity ≥ 80`, `NbPlays ≥ 500`;
  sample ~40k across rating buckets and themes; write `public/puzzles/{bucket}.json` chunks
  (fields: id, fen, moves, rating, themes). Never commit the raw dump.
- `scripts/build-openings.mjs`: fetch the 5 TSVs (a-e) from `lichess-org/chess-openings`, write
  `src/data/openings.json` (eco, name, pgn, epd) + an EPD → name map.
- `src/data/courses/*.json`: course lines. **Validation** `scripts/validate-courses.mjs`: every move
  legal (chess.js), every line ends with Stockfish (node, depth 16) eval for our side ≥ -0.6
  (≥ -1.2 if `isGambit`), names cross-checked with openings.json. Build fails if invalid.
- Personal puzzles: from each Mistake/Blunder/Miss of the player: FEN before the move, solution =
  engine PV first 1-3 player moves while advantage holds.

## 10. Quality bar

- `npm run build`, `npm run lint` (oxlint), `tsc -b`, `vitest run` all clean.
- No console errors. Engine worker terminated on unmount.
- 1440×900 and 390×844 screenshots of every screen, no horizontal scroll.
- Contrast pairs above are pre-computed (WCAG 2.2 AA); don't introduce new colour pairs without
  checking.
- README with screenshots (hero + each screen), licence (GPL-3), credits (Stockfish, cburnett,
  Lichess puzzle & openings DB, chess.js).

## 11. Build phases (each one ends with build + lint + typecheck green and a short CHANGELOG entry)

1. **Foundation**: scaffold, tokens, fonts, i18n, sidebar/tabbar, routing, Settings, Dexie schema,
   Board component (drag sway, click-move, highlights, arrows, flip, badges), sounds.
2. **Games + engine + review**: chess.com import & polling, queue, worker, classification +
   tests, accuracy, Review screen complete, coach explanations.
3. **Puzzles**: data script, puzzle player, Glicko-lite, themes, personal puzzles, SRS.
4. **Openings**: openings data, courses JSON + validator, Learn & Drill modes, SM-2.
5. **Today + Progress**: daily session, rating chart, weakness profile, focus suggestions; README.
