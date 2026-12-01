# Changelog

## Analysis Accuracy Fixes & Optional Full Stockfish 19 Deep Mode (2026-12-01)

- **Classification & engine fixes:**
  - Fixed false `Best` labels in decided positions (`+10` / `-10` where `winFromCp` clamps at `±1000 cp`); bumped `CLASSIFY_RULES_VERSION` to `11` so stored analyses relabel in the background.
  - Replaced the flat 500 ms / 350 ms per-position time cap with depth- and variant-scaled time caps (`resources.ts`), including proper deep budgets for `recheckSacrifices`.
  - Fixed MultiPV 2 selection (`buildPositionEvalFromInfos`) to prefer the highest depth where all requested MultiPV lines finished exact instead of mixing depth `D` line 1 with depth `D-1` line 2.
  - Reconciled the Lichess Cloud → local engine boundary ply in Fast mode (and disabled mixed Cloud evals in Full mode) so `winBefore - winAfter` never subtracts two different engines; rejected 1-PV cloud responses when MultiPV 2 is requested.
  - Stored actual achieved median depth (`analysis.depth`) and `engineVariant` on `AnalysisRecord`, segregated `evalCache` by engine variant (`lite` vs `full`), and bypassed `evalCache` on `Re-analyse`.
- **Optional Full Stockfish 19 (~99 MB) & visible Fast / Deep mode picker:**
  - Added on-demand downloader & persistent Browser Cache Storage manager (`src/engine/fullEngineStore.ts`) serving only the user's matching threading binary (`stockfish-19.wasm` or `stockfish-19-single.wasm`) with live MB/percent progress, cancel, and remove controls.
  - Surfaced `AnalysisModePicker` directly on **Games**, **Review (not yet analysed)**, **Review Summary**, and **Settings** so users can pick Fast (`Stockfish 19 Lite`) or Deep (`Stockfish 19 Full`) without hunting inside Settings.

## Database Opens at Once (2026-11-30)

- **Cause of "Kibitz cannot open its saved data" on phones:** database upgrades 8–10 re-labelled every stored analysis while the database was held closed. On a phone-speed CPU with 200 analysed games the database took 37 s to open (measured), the app showed the stuck notice and connecting chess.com timed out; a reload restarted the upgrade.
- Upgrades are schema-only now. Analyses carry `rulesVersion`; older ones are re-labelled in the background after start, one game per idle moment (200 games: ~54 s at phone speed, slowest frame 118 ms), and the game open in Review is updated immediately. Same simulation after the fix: games visible in 3 s, no notice.

## Account Page (2026-11-30)

- The account has its own page, **/account**, opened from an account button in the header (phones) and the sidebar (desktop): sign in, create an account, profile (username, email, linked chess.com account), change password, sign out. The button shows the username's initial once signed in.
- The Friends page no longer hosts the sign-up form; signed-out players see a short prompt with **Sign in** / **Create account** that open /account and come back to Friends afterwards. Google sign-in and password-reset links return to /account.

## Username in the Sign-Up Form (2026-11-30)

- Sign-up asks for the username, the email and the password in one form (the username used to come on a second screen, which looked like accounts had no username). A taken username is refused before the account is created (`username_available`).

## Phone Feel & Password Reset (2026-11-30)

- **Feels like an app on phones, not a shrunk desktop page:** form fields are 16 px on phones (iOS zoomed into the 14 px fields and stayed zoomed), body text is 15 px instead of 14 px, buttons no longer stay highlighted after a tap (hover colours only on devices with a mouse), no double-tap zoom delay on controls, a new page starts at the top, the browser bars take the app background colour.
- **Password reset:** "Forgot your password?" sends a reset link to the account email; the link opens a "Set a new password" screen. Delivery to any address needs a custom SMTP sender in Supabase (Supabase's built-in sender only reaches the project team).
- **Fix:** the Supabase client ignored sessions returned in the URL, which Google sign-in and reset links rely on.

## Email Sign-Up & No More Endless "Checking" (2026-11-30)

- **Email accounts:** friends' accounts are created with an email (Gmail or any other) and a password, then a username is chosen; Google sign-in appears above it once enabled. Old username accounts sign in through the same form. An email that is already registered gets a clear message.
- **Connecting chess.com never spins forever:** chess.com requests give up after 20 s, each database step after 10 s, the whole import after 90 s; the form then says what failed (no answer from chess.com, or the local database could not open) instead of staying on "Checking…".

## Google Sign-In & Account-Linked chess.com Username (2026-11-30)

- **Google sign-in** for playing friends (shown once the Google provider is enabled in Supabase): after the first sign-in the player picks the username friends add them by (`claim_username`). Friends never see the email. Older username + password accounts can still sign in; new accounts are no longer created from a username and password alone.
- **chess.com account follows the player:** the linked chess.com username is stored in a private `account_settings` row (only its owner can read it). Signing in on a new phone or after the browser cleared its data restores it and re-imports the games.
- Migration `20261130000000_google_accounts.sql`: the sign-up trigger skips accounts without a username; `claim_username`, `set_chesscom_username`, `account_settings` with owner-only RLS.

## Phone Layout Audit & Stuck-Database Fix (2026-11-30)

- **Games:** the source filter no longer spills out of its box on phones (rows scroll sideways, "All sources" is now "All"); the table header lines up with its columns again (the hidden date column kept its header).
- **Stuck database:** an older Kibitz tab (often one a phone has frozen in the background) could block the database upgrade, so games and the linked chess.com account did not load and "Connect account" did nothing. Old tabs now reload when a newer version opens; if the data still cannot open, a notice explains it and offers Reload. "Connect account" always opens the form.
- Checked automatically at 360, 390 and 430 px on every page: no wrapped buttons, no text outside its box, no sideways page scroll.

## Brilliant Sacrifices & Phone Navigation (2026-11-30)

- **Brilliant moves:** a minor or major piece given up for less (e.g. `15...Bxh3! gxh3 Qxh3`, a bishop for two pawns) now counts as a sacrifice, so these moves can be Brilliant, as on chess.com. Games analysed earlier are relabelled on load (DB v10, stored engine scores reused).
- **Deeper re-check:** when a sacrifice scores 2–10 win% below the engine move at the normal depth, both positions are searched again 6 plies deeper before classification.
- **Coach text:** "the engine confirms the sacrifice works" is only said when the position after it is still good.
- **Phones:** the bottom bar shows Today, Play, Friends, Games and **More** (a sheet with Analysis, Puzzles, Openings, Lessons, Progress and Settings) instead of nine squeezed tabs; in Review the move buttons stay fixed above the bar; bot-game buttons no longer wrap.

## Online Play With Friends & Mate-Distance Grading (2026-11-29)

### Built
- **Friends (`/online`, `src/online/*`, `supabase/migrations/*`):** username + password accounts (no email), friend requests, friends-only challenges (one open per friend, 15-minute expiry), board editor with presets and Stockfish-compatible material check, server-kept clocks, draw/resign/abort/rematch, presence, challenge notification on any page, opt-in live move labels computed in each browser, finished games saved to Games for Review.
- **Mate-distance grading (`src/engine/classify.ts`):** moves that shorten a forced mate (e.g. mated in 7 → mate in 1) are no longer Best; stored analyses are re-graded (Dexie v9).
- **Engine (`src/engine/stockfish.ts`):** Stockfish rejects positions with more promoted pieces than missing pawns and then never answers; the engine now fails fast on that error and has a watchdog, so a search can never hang.

### Known Missing
- Server does not validate move legality (both browsers do); a forgotten password cannot be reset.

## Bot Roster Rework, Chibi Avatars & Max Rating Display (2026-11-28)

### Built
- **International Bot Roster & Personalities (`src/data/bots.ts`, `src/i18n/en.ts`, `src/i18n/az.ts`):**
  - Replaced all 13 `BOT_LEVELS` entries with original fictional international characters (`Pip`, `Mila`, `Toby`, `Nora`, `Leo`, `Ivy`, `Felix`, `Sasha`, `Viktor`, `Elena`, `Kai`, `Orion`, and `Stockfish 19` for `isMax`), each with AZ+EN one-line playing personalities and localized style tags (`Beginner`, `Attacker`, `Gambiteer`, `Solid`, `Positional`, `Endgame grinder`, `Tactician`, `Grandmaster`, `Engine`).
- **Original Chibi SVG Avatars (`src/components/Bots/BotAvatar.tsx`, `src/components/Bots/BotAvatar.css`):**
  - Built 13 flat-vector chibi SVG avatars (big round head, small body, expressive eyes, unique hair, palette, and one chess accessory each — pawn badge, queen coronet, knit knight hat, scholar glasses, striped scarf, headphones, beret, checkered headband, monocle, rook hairpin, attack cape with bishop clasp, king crown, and Stockfish 19 as a friendly fish-shaped robot), crisp at 32–44px and 148–160px across dark and light themes with zero neon/glow.
- **Grouped Bot Roster & Speech-Bubble Preview (`src/pages/PlayPage.tsx`, `src/pages/PlayPage.css`):**
  - Grouped the Play bot list into `Beginner`, `Intermediate`, `Advanced`, and `Master` sections with avatar, name, style tag, rating, and personality line per row.
  - Upgraded the selected-bot preview to a large centered chibi avatar (`148px` desktop, `116px` mobile) with its personality line inside a paper speech bubble, and wired `BotAvatar` into the opponent player bar and result dialog.
- **Consistent `'Max'` Rating Display (`src/data/bots.ts`, `src/types/models.ts`, `src/services/botGameRecord.ts`, `src/services/pgn.ts`, `src/services/accountGames.ts`, `src/pages/PlayPage.tsx`, `src/pages/GamesPage.tsx`, `src/pages/TodayPage.tsx`, `src/pages/ReviewPage.tsx`, `src/components/Review/ReviewSummary.tsx`):**
  - Displayed `'Max'` (never a numeric rating) for `isMax` bots everywhere: bot list, preview, game title, opponent bar, result dialog, PGN headers, and stored games across Games, Today, Review, and Review Summary.
- **Tests (`src/services/botGameRecord.test.ts`):** Added coverage for the 13-bot roster, 4 strength groups, `'Max'` rating formatting, and `isMax` stored game record / PGN round-trip.

### Known Missing
- None for this batch.

## Visual Polish, Account Switching Fix & Play vs Bots + Play Coach (2026-11-28)

### Built
- **A) Visual Polish (`src/styles/tokens.css`, `src/styles/global.css`, `src/components/Board/`, `src/components/Layout/`, `src/components/CoachBubble.tsx`, `src/main.tsx`):**
  - Enlarged board pieces from 88% to 96% of the square (centred, smooth rendering, drag/slide animation math updated to match) and made corner coordinates bolder and larger (`12px` IBM Plex Mono `700`).
  - Added **Green** (`#EEEED2` / `#769656`, new default) and **Blue** (`#EEF2F7` / `#6C98D8`) board themes alongside Olive, Walnut, and Slate in tokens, defaults, and Settings.
  - Upgraded primary and secondary buttons to chunky tactile controls: primary `44px` height, `10px` radius, bold white text on AA-verified green (`#467721` / `5.36:1`, hover `#4E8126` / `4.67:1` dark & `#3B661B` / `6.45:1` light), `3px` darker bottom edge compressing on `:active` (`translateY(2px)`), `120ms` hover; brass (`--accent`) preserved for focus rings and small highlights; neutral raised secondary buttons with matching bottom edge.
  - Replaced sidebar icons with original filled duotone SVG icons (`NavIcons.tsx`), each tinted in its own calm AA-checked section colour (Today amber, Play slate, Games blue, Analysis teal, Puzzles orange, Openings green, Lessons cyan token, Progress violet), with bolder labels and a filled pill active background.
  - Created reusable `CoachBubble` (round Kibitz monogram avatar + light paper speech bubble with left tail and dark ink) and wired it into Review, Opening Learn/Drill, and Play Coach.
  - Strengthened typographic hierarchy (`700` headings via self-hosted Source Serif 4 & IBM Plex Mono 700, `600` labels) and increased section spacing.
- **B) Account Switching & Filtering (`src/services/accountGames.ts`, `src/services/syncCoordinator.ts`, `src/services/useChessComSync.ts`, `src/pages/GamesPage.tsx`, `src/pages/TodayPage.tsx`, `src/pages/ProgressPage.tsx`, `src/pages/ReviewPage.tsx`, `src/pages/PuzzlesPage.tsx`, `src/pages/SettingsPage.tsx`, `src/components/ConnectAccountForm.tsx`):**
  - Filtered Games, Today, Progress, Puzzles (My mistakes / Daily personal), and Review auto-selection strictly to the active chess.com username (case-insensitive White/Black match, with automatic side/result/accuracy projection) plus pasted-PGN and bot games.
  - Replaced the `inFlightRef` lock race in `useChessComPoller` with a sequence-tracked `syncCoordinator` so changing usernames in Settings or Connect Account aborts stale requests and immediately syncs the new account.
  - Surfaced clear inline `'chess.com account not found'` / `'chess.com hesabı tapılmadı'` feedback on API 404.
  - Persisted recently used valid usernames (`SettingsRecord.recentUsernames`) with 1-click quick-switch chips in Settings, Connect Account, and Games.
- **C) Play vs Bots + Play Coach (`src/pages/PlayPage.tsx`, `src/pages/PlayPage.css`, `src/data/bots.ts`, `src/services/botGameRecord.ts`, `src/engine/stockfish.ts`, `src/App.tsx`):**
  - Added `/play` (`Play` / `Oyna` in sidebar & mobile tab bar) featuring all 13 `BOT_LEVELS` with original names, ratings, and AZ+EN personalities, colour selector (White/Random/Black), and clock options (Untimed default, `10+0`, `5+0`).
  - Integrated lead-owned `chooseBotMove()` and `botThinkMs()` on a dedicated Stockfish worker (with configurable `timeCapMs` and clean termination on unmount).
  - Built Play Coach (default ON): runs depth-10 `explainWrongMove()` after each user move, pauses the game for `Mistake`/`Blunder`/`Miss` to show the `CoachBubble` explanation, square `ClassBadge`, and `Take back` / `Continue` buttons, and praises `Brilliant`/`Great` moves.
  - Added `Hint` (best-move arrow, `H`), `Flip` (`F`), `Offer draw` (bot accepts within ±0.30 pawns), `Resign`, `New game`, and end-of-game result dialog with **Review this game** storing a `GameRecord` (`source: 'pgn'`, bot name & rating as opponent) and opening `/review/:id` with analysis queued.
- **Tests:** Added unit tests in `src/services/accountGames.test.ts` and `src/services/botGameRecord.test.ts`, and updated `src/db/db.test.ts` for the Green default board theme.

### Known Missing
- None for this batch.

## Product Owner Fixes — Openings, Analysis Board, Queue, Controls, Integrity, Progress, Pieces & Annotations (2026-11-28)

### Built
- **Openings (`src/training/courses.ts`, `src/pages/OpeningsPage.tsx`, `src/pages/OpeningCoursePage.tsx`, `src/components/Openings/`):**
  - Switched course loading to automatic `import.meta.glob('../data/courses/*.json', { eager: true, import: 'default' })` so new course files are picked up automatically.
  - Grouped the course list into **As White** and **As Black** sections with a side filter (`All` / `As White` / `As Black`), displayed `course.level` labels, and rendered `Trap` and `Risky` (`dubious`) tags on lines with a short warning callout in Learn mode.
  - Verified and hardened Black courses: Black at bottom by default, White's opening move auto-played on entry in Learn mode and reliably on ply 0 in Drill mode, and frozen drill session queues so Dexie updates never shift indices mid-session.
- **Standalone Analysis Board & Live Best-Move Arrows (`src/pages/AnalysisPage.tsx`, `src/pages/ReviewPage.tsx`, `src/App.tsx`, `src/components/Layout/AppShell.tsx`):**
  - Added `/analysis` (`Analysis` / `Analiz` in sidebar & mobile tab bar): offline study-only board for both sides (never touches chess.com), start position or pasted FEN/PGN loader, Copy FEN, undo/redo + move list, flip, dedicated separate `LiveStockfishEngine` worker (`MultiPV 3`), vertical `EvalBar`, top-3 figurine SAN lines, and an immediate best-move arrow for the side to move as soon as the engine emits a line.
  - Added the same live best-move arrow for the side to move in Review variation mode and whenever **Engine lines** is turned on.
- **Analysis Queue Control (`src/services/chesscom.ts`, `src/engine/analysisQueue.ts`, `src/pages/GamesPage.tsx`, `src/components/ConnectAccountForm.tsx`, `src/pages/SettingsPage.tsx`):**
  - Connecting a username no longer auto-queues the imported backlog; imported games start as `Not analysed` (`idle`).
  - Auto-analyse now applies strictly to new games finishing after `accountConnectedAt` found by polling.
  - Added `Analyse all` and `Cancel all` buttons alongside per-row `Analyse` on `/games`, and fixed `analysisQueue.cancelAll()` to reset queued/analysing rows in Dexie back to `idle`.
- **Native Controls (`src/styles/global.css`, `src/styles/tokens.css`, `src/pages/SettingsPage.tsx`):**
  - Styled native range sliders (track, `--range-pct` filled bar, thumb), thin token-coloured scrollbars, selects with themed chevron, checkboxes, radios, text/search/number inputs, textareas, and focus rings across both Dark and Light themes.
- **Training Integrity (`src/components/Puzzles/PuzzlePlayer.tsx`, `src/training/glicko2.ts`, `src/training/srs.ts`, `src/training/activity.ts`, `src/components/Openings/OpeningDrillView.tsx`, `src/components/Openings/OpeningLearnView.tsx`, `src/training/openingsProgress.ts`):**
  - Hinted puzzles now record as `'assisted'` (Glicko-2 score `0.5`, scheduled to SRS as failed, never counted as solved).
  - Locked puzzle results on the first outcome so replaying after `Show solution` or a wrong move never alters rating, SRS, solved counts, or status tone.
  - Opening Drill hints or wrong moves fail the line (SM-2 `'again'`); finishing Learn mode only unlocks Drill and never counts as drilled/learned or Today drill activity.
- **Persistent Puzzle Progress (`src/db/index.ts`, `src/training/puzzles.ts`, `src/pages/PuzzlesPage.tsx`):**
  - Bumped Dexie to v4 (`themeProgress` store, included in JSON export/import).
  - Daily and Themes streams never serve an already-solved puzzle again; failed/assisted Lichess puzzles return strictly via SRS and clear their Lichess SRS card once cleanly solved.
  - Each theme remembers its cursor position and unfinished puzzle ID in `themeProgress` so players resume right where they left off, with solved/attempted counts shown per theme.
- **Piece Sets & Credits (`src/data/pieceSets.ts`, `src/components/Board/`, `src/components/FigurineSan.tsx`, `src/pages/SettingsPage.tsx`, `README.md`):**
  - Added all 8 sets (`staunty` default for new users, `cburnett`, `merida`, `maestro`, `cardinal`, `california`, `chessnut`, `fantasy`) with an instant live-preview picker in Settings applying immediately to every board and figurine move list.
  - Added the full piece-sets credits table in Settings → About and fixed `README.md` (`cburnett` GPLv2+, all 8 sets and licences, `LICENSE` GPL-3.0).
- **Board Annotations (`src/components/Board/Board.tsx`, `src/components/Board/boardUtils.ts`):**
  - Added lichess/chess.com-style right-drag arrows and right-click square circles (green default, Shift = red, Ctrl/Meta = blue, Alt = orange; semi-transparent, no glow), suppressed board context menu, left-click anywhere clears annotations, and annotations clear automatically on position changes across every board.

### Known Missing
- None for this batch.

## Phase 5 — Today, Progress, Vercel Deploy Config & Polish (2026-11-28)

### Built
- **Dexie v3 Daily Activity & Streak Tracking (`src/db/index.ts`, `src/training/activity.ts`):**
  - Bumped `OutpostDB` to version 3 with the `dailyActivity` store (`date`, `updatedAt`) tracking per-day games reviewed, puzzles completed, Daily 10-puzzle set completion, opening lines learned/drilled, and personal mistake puzzles practiced.
  - Wired automatic activity recording into `ReviewPage.tsx`, `PuzzlePlayer.tsx`, `PuzzlesPage.tsx`, `OpeningDrillView.tsx`, and `OpeningLearnView.tsx`.
  - Implemented `computeStreak()` (consecutive days with at least one completed checklist item, preserving an ongoing streak from yesterday until today's activity completes) with unit tests in `src/training/activity.test.ts`.
  - Added 10-minute cached chess.com stats refresh (`refreshChessComStatsIfStale` / `isStatsCacheFresh` in `src/services/chesscom.ts`) with unit tests in `src/services/chesscom.test.ts`.
- **Today Screen (`src/pages/TodayPage.tsx`, `src/pages/TodayPage.css`):**
  - Replaced placeholder with the full vertical daily session checklist: (1) new games since last visit with Review buttons, result, opponent, time control, and accuracy/status; (2) Daily 10 puzzles with current Glicko-2 puzzle rating and today's progress linking to `/puzzles?tab=daily`; (3) Opening drill due cards via `useOpeningDueCount()`; (4) Your mistakes due personal puzzles linking to `/puzzles?tab=mistakes`. Each item displays done/not done status today.
  - Header with Source Serif title, hand-formatted Azerbaijani / English full date (`src/utils/dates.ts`), plain-text streak, and rapid rating → target rating goal bar backed by the cached `/pub/player/{u}/stats` endpoint. Retains the centred `ConnectAccountForm` when no username is set.
- **Progress Screen (`src/pages/ProgressPage.tsx`, `src/analytics/progressStats.ts`, `src/components/Progress/RatingChart.tsx`):**
  - Built custom SVG `RatingChart` (zero chart dependencies) plotting chronological rating history per time class (`rapid`/`blitz`/`bullet`/`daily`), dashed target-rating line, Plex Mono axis labels, interactive hover inspection, and clear empty state.
  - Built pure Dexie analytics (`computeProgressProfile`) with case-insensitive username matching (both sides for pasted PGNs): mistakes+blunders per game by phase via lead-owned `gamePhase()`, White/Black and per-time-class average accuracy, top recurring tactical motifs via lead-owned `detectMotifs()` across all 10 mistake/blunder/miss motif kinds with readable AZ/EN labels, hung pieces per game, time-trouble errors (`< 10%` of initial clock left from stored `%clk`), and opening results table (opening, games, score %, avg accuracy).
  - Implemented **Focus this week** surfacing the top 2 weaknesses with one-line data-backed reasons and direct links to matching puzzle themes (`hangingPiece`, `fork`, `mateIn2` / `backRankMate`, `pin`, `endgame`) or opening courses. Added unit tests in `src/analytics/progressStats.test.ts`.
- **Deploy & Polish:**
  - Added `vercel.json` for static Vite SPA deployment (`buildCommand: npm run build`, `outputDirectory: dist`, non-file route rewrite to `/index.html`, `COOP: same-origin` + `COEP: require-corp` headers on all routes for multi-threaded Stockfish, and immutable 1-year caching on `/assets/*`).
  - Removed `PlaceholderPages.tsx/.css`, `DevBoardPage.tsx/.css`, and the temporary `/dev/board` route.
  - Fixed full-viewport sidebar stretch/stickiness on long pages (`html/body/#root` `min-height: 100%`, `body { overflow-x: clip }`, and sticky `.sidebar__inner` inside stretched `.sidebar`).
  - Added `public/favicon.ico` alongside `public/favicon.svg` to eliminate `/favicon.ico` 404 requests on app load.
  - Updated `src/i18n/az.ts` and `src/i18n/en.ts` with complete parity across all Today and Progress strings, and expanded `README.md` with full analysis formulas, classification rules, fair-play note, licences, and screenshot references (`docs/screens/*.png`).

### Known Missing
- Screenshot image files under `docs/screens/` (`review.png`, `today.png`, `puzzles.png`, `openings.png`, `progress.png`) to be added by the lead.

## Product Review Polish — Kibitz Rename, General Audience & Free Analysis (2026-11-28)

### Built
- **Renamed to Kibitz:** Updated all user-visible branding across sidebar wordmark, `<title>`, i18n (`az.ts` + `en.ts`), Settings/About, backup filename (`kibitz-backup-*.json`), `package.json` (`"name": "kibitz"`), `SPEC.md`, and `README.md`. Kept the Dexie database name (`outpost-db`) unchanged so existing local user data survives intact.
- **General Audience (up to ~2000+ Elo):**
  - Removed all `600 → 1500` and beginner-only copy across UI and i18n.
  - Added a configurable **Target rating** setting (`SettingsPage.tsx`, `SettingsRecord.targetRating`) defaulting to the user's chess.com rapid rating rounded up to the next 100 plus 200 (or `1200` when unknown); Today goal bar uses it.
  - On first connect, fetches `/pub/player/{u}/stats` (`fetchChessComStats` / `syncChessComProfileRatings`) to seed the initial Glicko-2 puzzle rating from chess.com rapid (else blitz, else `1200`, RD `350`, clamped `400–2600`) instead of a fixed `600`.
  - Updated puzzle bucket selection (`clampBucketFrom` in `src/training/puzzles.ts`) to resolve dynamically from `public/puzzles/index.json` across the full `400–2699` range with zero hardcoded bucket names, and raised personal puzzle rating clamp to `2699`.
  - Updated Openings page with a neutral subtitle and per-course level labels (`principles` = Beginner, all other courses = Beginner–Intermediate).
- **Premium Review Layout (`ReviewPage.tsx`, `ReviewSummary.tsx`, `FigurineSan.tsx`):**
  - Rebuilt Summary screen with both players' accuracies in boxed Plex Mono readouts, class-coloured counts table, and prominent primary `Start review` button.
  - Reordered Review right panel: Coach bubble (`ClassBadge` + headline + Plex Mono eval chip on the right + 1–3 Source Serif sentences) → full-width primary `Next` button → Move list in **figurine notation** (cburnett piece SVGs before SAN, `ClassBadge` before each move, class-coloured SAN for Brilliant/Great/Best/Mistake/Blunder) → Eval graph → 5-button playback bar (`first / prev / play-pause autoplay at 1.2 s per move / next / last`).
- **Free Analysis & Live Variations (`src/engine/liveEngine.ts`, `src/components/Review/EngineLinesPanel.tsx`, `ReviewPage.tsx`):**
  - Board is always interactive in Review. Playing a move that differs from the game branches into a variation from the current ply; playing a move earlier in a variation truncates the tail.
  - Added a **Variation** panel showing variation moves in figurine SAN, `Back to game` button, and `Esc` shortcut returning to the branching ply, with `←`/`→` stepping inside the variation.
  - Built a dedicated, separate streaming Stockfish worker (`LiveStockfishEngine`) running `MultiPV 3` with `go infinite`, throttled to ~5 updates/sec, stopping automatically at depth 22 or after 8 s, restarting cleanly on each position, and terminating on leaving Review.
  - Displays live Eval bar and top 3 engine lines (eval chip + first 6 moves in figurine SAN; clicking a line plays its first move) automatically in variations and optionally in normal positions via the **Engine lines** toggle.
  - Classifies each user variation move via lead-owned `classifyPly()` and renders its animated `ClassBadge` on the board square and coach text via `explain()`.
  - Window-level keyboard handling (`←`/`→`/`Esc`/`Home`/`End`/`B`/`R`/`F`) stays active regardless of board/button clicks (ignoring text inputs only).
- **Tests:** Added unit tests in `src/engine/liveEngine.test.ts` and `src/services/chesscom.test.ts` covering PV-to-SAN conversion, eval chips, MultiPV 3 streaming snapshots, figurine SAN parsing, dynamic 400–2699 bucket lookup, and rating defaults.

### Known Missing (Planned for Phase 5)
- Live Today checklist metrics/stats and streak tracking (Phase 5).
- Progress screen rating chart, phase/motif weakness profile, and weekly focus links (Phase 5).
- README screenshots and removal of temporary `/dev/board` sandbox (Phase 5).

## Phases 3 & 4 — Puzzles + Openings + SM-2 SRS (2026-11-27)

### Built
- **Glicko-2 Puzzle Rating (`src/training/glicko2.ts`):** Implemented full Mark Glickman Glicko-2 rating updates (start 600, RD 350, volatility 0.06; single-puzzle updates against puzzle rating with opponent RD 75; half rating gain on hinted solves) with unit tests in `src/training/glicko2.test.ts`. Persisted `puzzleVol` alongside `puzzleRating` and `puzzleRd` in `SettingsRecord`.
- **Shared SM-2 SRS Scheduler (`src/training/srs.ts`):** Implemented SM-2 spaced repetition (ease 2.5, intervals 10 min → 1 d → 3 d → `interval * ease`, wrong answer resets to 10 min and ease -0.2 floored at 1.3) backed by Dexie `srsCards` for both failed/personal puzzles and learned opening lines, with unit tests in `src/training/srs.test.ts`.
- **Lichess Puzzle Loader & Human Theme Names (`src/training/puzzles.ts`):** Lazy bucket loading around the user's puzzle rating from `public/puzzles/index.json` and `public/puzzles/{400..1800}.json`, mapping all 73 Lichess theme keys to English chess terms across both AZ and EN.
- **Personal Mistake Puzzles (`src/training/personalPuzzles.ts`):** Automatically extracts personal puzzles from every analysed game's `mistake`, `blunder`, and `miss` plies (`fenBefore`, forcing 1–3 user-move solution from `PlyInput.before.lines[0].pv`, always odd ply length; case-insensitive username match for chess.com games, both sides for pasted PGNs). Wired into `analyseGame.ts` on completion and backfilled automatically on app load (`App.tsx`), with unit tests in `src/training/personalPuzzles.test.ts`.
- **Puzzles Screen (`SPEC §6.4`, `src/pages/PuzzlesPage.tsx`, `src/components/Puzzles/PuzzlePlayer.tsx`):** Implemented `Daily` (10 rating-adapted puzzles mixing due personal/SRS puzzles first), `Themes` (grid-free searchable theme list with counts → rating-adapted puzzle stream), and `My mistakes` (due/all filter, Review deep-links, practice queue). Includes animated opponent setup/reply moves, Lichess checkmate acceptance on final move, Hint (piece highlight, half rating gain), Show solution (animated replay + step controls), themes revealed only after completion, sounds, keyboard shortcuts (`H`, `S`, `F`, `Enter`, `←`/`→`), and mobile layout matching Review.
- **Openings & Courses (`SPEC §6.5`, `src/pages/OpeningsPage.tsx`, `src/pages/OpeningCoursePage.tsx`, `src/components/Openings/`):** Wired all 5 lead-validated opening courses (`principles`, `italian-white`, `e5-black`, `qgd-black`, `gambits-white`) with course list (title, side, line count, learned progress bar, per-course & global due counts), course chapter/line view, **Learn mode** (animated move-by-move playback, Source Serif per-ply AZ/EN notes, upcoming-move arrows, prev/next/auto-play, automatic SRS card creation on completion), and **Drill mode** (Chessable-style interactive repertoire drill with auto-playing opponent moves, wrong-move fail sound + correct-move arrow + required correction, SM-2 interval growth on clean lines and 10 min reset on mistakes, plus `/openings/drill` global due session). Exported `getOpeningDueCount` / `useOpeningDueCount` / `useOpeningsProgress` in `src/training/openingsProgress.ts` for Phase 5's Today screen, with unit tests in `src/training/courses.test.ts`.
- **i18n (`src/i18n/az.ts`, `src/i18n/en.ts`):** Added complete AZ + EN translations for Puzzles and Openings keeping all chess terms English.

### Known Missing (Planned for Phase 5)
- Live Today checklist metrics/stats, streak tracking, and chess.com rapid rating goal progress (Phase 5).
- Progress screen rating chart, phase/motif weakness profile, and weekly focus links (Phase 5).
- README screenshots and removal of temporary `/dev/board` sandbox (Phase 5).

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
