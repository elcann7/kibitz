# Kibitz

**Live:** https://kibitz-two.vercel.app

Local-first chess **game review and learning** app for players of all levels. Connect your chess.com username (or paste any PGN), run Stockfish 19 analysis locally in your browser, explore free variations with live MultiPV lines, turn your own mistakes into spaced-repetition puzzles, drill validated opening courses, and track real progress from your analysed games.

> *A kibitzer is the onlooker who comments on a game — which is what Kibitz does.*

No backend server, no accounts, no paid APIs. Everything lives in your browser's IndexedDB (`Dexie`).

![Game Review](docs/screens/review.png)

## Features

- **Today (`/`)**: daily training checklist in order — new games since your last visit with Review buttons, 10 daily rating-adapted puzzles, due opening drill cards, and due personal mistake puzzles, plus a per-day activity streak and a chess.com rapid rating goal bar.
- **Games (`/games`)**: chess.com and (optionally) Lichess accounts; automatic polling of finished chess.com archive games (serial requests, `ETag`/`If-None-Match`, 429 backoff, Page Visibility API), Paste-PGN import preserving `%clk` timestamps, and an on-demand Stockfish 19 analysis queue (existing backlog stays manual; auto-analyse queues only new games finished after connecting).
- **Analysis (`/analysis`)**: standalone offline study board for both sides — start position or pasted FEN/PGN, undo/redo, flip, board annotations, live MultiPV-3 Stockfish 19 lines in figurine SAN, eval bar, and immediate best-move arrows.
- **Review (`/review/:id`)**: move-by-move classification (`Brilliant` … `Blunder`), clickable evaluation graph, figurine SAN move list, rule-based AZ/EN coach explanations (`src/coach/motifs.ts` + `src/coach/explain.ts`), `Show best` and interactive `Retry`, plus free variation analysis powered by a dedicated live MultiPV-3 Stockfish Web Worker.
- **Puzzles (`/puzzles`)**: 44.9k Lichess puzzles across ratings `400–2699` (lazy-loaded per rating bucket), Glicko-2 puzzle rating, 70+ tactical themes, and personal mistake puzzles extracted automatically from your analysed games with SM-2 spaced repetition. Personal puzzles are real positions, not composed ones, so they are graded by the engine: any move within 3 win% of the best also solves it, a playable move within 6% asks you to try again without a failure, and only a real mistake fails.
- **Openings (`/openings`)**: 9 engine-validated courses, 102 lines, for White and Black (Italian, 1.e4 e5, Caro-Kann incl. the Alien Gambit, QGD, gambits for both sides, 27 classic traps) with **Learn** and Chessable-style **Drill** modes backed by SM-2. A wrong move is played out on the board, the engine shows the punishing reply and the coach explains why, then you retry.
- **From your games (`/openings/mine`)**: your personal repertoire. Every opening position (moves 1-15) where you made an Inaccuracy, Mistake or Blunder becomes a card with the engine's better move as the answer; the same position across games merges.
- **Lessons (`/lessons`)**: 24 opening lessons (key ideas, main line, YouTube search, 125 challenges), 8 tactics lessons (48 challenges) and 30 endgame drills played against a strong defender (mate, promotion, win or hold the draw).
- **Play (`/play`)**: 13 original bots from 250 to full-strength Stockfish 19, with human-looking mistakes at low levels and an optional coach that warns after mistakes and lets you take back.
- **Friends (`/online`)**: play friends online. A username + password account (no email) is needed only for this; everything else stays local and sign-up free. Add friends by username, then challenge one from the normal start or a position set up in the board editor (presets: five queens, no queens, pawns only, Chess960, kings only). The friend sees the board, clock, colours and label setting before accepting, so nobody is dropped into a troll position. With **live labels** on, both players see each move's class (Best … Blunder) after it is played, never a suggested move. During the game you can step back through the moves (buttons, ← →, or tap a move) to see what was taken, with captured pieces and the material lead shown beside each name, like chess.com. The Supabase backend only relays moves and keeps the clocks; Stockfish still runs in each player's browser. Finished games land in Games and open in Review.
- **Progress (`/progress`)**: SVG rating history line chart with target-rating line and time-class selector, phase-by-phase mistake/blunder rates, White/Black and per-time-control accuracy, recurring tactical motif detection, hung pieces per game, time-trouble errors (`< 10%` initial clock left), opening results table, and top-2 weekly focus links.
- **Bilingual (AZ + EN)** & **Dark / Light themes**: full Azerbaijani and English UI with self-hosted IBM Plex Sans, IBM Plex Mono, and Source Serif 4 fonts; standard chess terminology stays English across both languages.

### Screenshots

| Today | Puzzles |
| --- | --- |
| ![Today](docs/screens/today.png) | ![Puzzles](docs/screens/puzzles.png) |

| Openings | Progress |
| --- | --- |
| ![Openings](docs/screens/openings.png) | ![Progress](docs/screens/progress.png) |
| ![Play vs bots](docs/screens/play.png) | ![Analysis board](docs/screens/analysis.png) |
| ![Lessons](docs/screens/lessons.png) | |

## Run locally

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Vite serves the app with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` headers (`vite.config.ts`) so `SharedArrayBuffer` and multi-threaded Stockfish 19 work locally (falling back automatically to the single-threaded lite build when cross-origin isolation is unavailable). Static Vercel deployment uses the matching headers and SPA rewrites in `vercel.json`.

### Scripts

- `npm run dev` — copy Stockfish 19 WASM/JS files into `public/stockfish/` and start the Vite dev server
- `npm run build` — copy Stockfish assets, run `tsc -b`, and build `dist/`
- `npm run preview` — preview the production build locally with COOP/COEP headers
- `npm run lint` — run `oxlint` across `src/`
- `npm test` — run Vitest unit tests
- `npm run build:openings` — regenerate `src/data/openings.json` from `lichess-org/chess-openings`

## How analysis works

Every position in a game is evaluated once by Stockfish 19 in a Web Worker (`MultiPV 2`, configurable depth 14–20, default 16) and cached by FEN in IndexedDB. The next position's evaluation is reused as the post-move evaluation.

### Win probability (`src/engine/winprob.ts`)

Kibitz uses the Lichess centipawn-to-win-probability curve (`WinPercent.fromCentiPawns`), clamping `cp` to `[-1000, +1000]` before conversion:

```text
win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
```

Forced mates map to `100%` (for the mating side) or `0%` (for the mated side), and checkmate / draw terminal positions are resolved directly without invoking Stockfish. All move comparisons are converted to the mover's perspective:

```text
loss = max(0, win%(best) - win%(played))
```

(When the played move equals the engine's top move, `loss = 0`.)

### Move & game accuracy (`src/engine/accuracy.ts`)

Following Lichess (`AccuracyPercent`), per-ply accuracy is computed from the mover's win% drop:

```text
acc = clamp(103.1668100711649 * exp(-0.04354415386753951 * loss) - 3.166924740191411 + 1, 0, 100)
```

Game accuracy for each side is the average of two aggregates:

1. **Volatility-weighted mean** — sliding windows over the game's White win% curve weight each move by its local standard deviation (clamped to `[0.5, 12]`), so critical swings matter more than quiet positions.
2. **Harmonic mean** — penalises single severe blunders so one game-losing move cannot be hidden by routine moves.

### Move classification rules (`src/engine/classify.ts`)

Moves are classified in strict priority order:

1. **Book**: the resulting position is in `src/data/openings.json`, `moveNumber <= 15`, and `loss <= 5`.
2. **Delivering checkmate**: always classified as **Best**.
3. **Brilliant (`!!`)**: `loss <= 2`, the move is a non-recapture **sacrifice** (the moved minor or major piece can be won for less, e.g. a bishop for two pawns, or `>= 2` pawn units of net material are offered statically via SEE, by leaving a piece worth `>= 3` en prise, or along the first 2 plies of the engine reply), `winBefore < 95` (or the best move initiates a forced mating sacrifice), and `winAfter >= 50`. A sacrifice that scores slightly worse than the engine move (loss 2–10) is searched again 6 plies deeper before it is classified, because the normal depth often cannot see yet why it works.
4. **Great (`!`)**: played the engine's best non-recapture move when the second-best move is at least `15` win% worse (not a single legal move), `winAfter >= 40`, and `winBefore < 97`.
5. **Mate on the board**: win% is flat at 0/100 once a forced mate exists, so these moves are graded by mate distance. Being mated: the longest defence is **Best**, one move shorter **Excellent** (engine noise), two or more shorter **Inaccuracy**, and letting mate come within 2 moves **Mistake** (mated in 7 with best play, but the move allows mate in 1). Mating: a slower forced mate is **Excellent** (≤ 2 extra moves) or **Good**.
6. **Best**: played the engine's best move or `loss <= 0.5`. A move that lets the opponent force mate when no forced mate existed is at least a **Mistake**, even in a lost position.
7. **Miss**: the opponent's immediately preceding move was a `Mistake` or `Blunder`, the position was not already decided, and the played move gave back `loss >= 10` (still labelled **Blunder** if `loss > 20` and `winAfter < 30`).
8. **Loss bands**:
   - **Excellent**: `loss <= 2`
   - **Good**: `loss <= 5`
   - **Inaccuracy (`?!`)**: `loss <= 10`
   - **Mistake (`?`)**: `loss <= 20`
   - **Blunder (`??`)**: `loss > 20`
9. **Already-decided guard**: when the mover is already completely winning (`winBefore >= 97` and `winAfter >= 95`) or completely lost (`winBefore <= 3` and `winAfter <= 3`), classifications are capped at **Good** to avoid noisy mistake/blunder spam in decided positions.

Game phases for Progress statistics use `gamePhase()` in `src/engine/classify.ts`: **Endgame** when `<= 6` non-pawn, non-king pieces remain on the board, **Opening** for `moveNumber <= 12`, and **Middlegame** otherwise.

## Fair-play policy

**Post-game only.** Kibitz reads finished games exclusively from the public chess.com archive API (`https://api.chess.com/pub/player/{username}/games/...` and `/stats`). It never reads live game pages, never scrapes the browser, and never analyses games in progress.

## Data sources & licences

- **Kibitz** — [GPL-3.0](LICENSE) (see `LICENSE` in the repository root)
- **Stockfish 19** (`stockfish` npm package) — GPL-3.0
- **Lichess Puzzle Database** (`public/puzzles/`) — CC0 Public Domain (`https://database.lichess.org/#puzzles`)
- **Lichess Chess Openings** (`src/data/openings.json` from `lichess-org/chess-openings`) — CC0 Public Domain
- **chess.js** — BSD-2-Clause
- **IBM Plex Sans, IBM Plex Mono, Source Serif 4** (`@fontsource`) — SIL Open Font License 1.1

### Piece sets (`public/pieces/`)

All SVG piece sets are taken from the lichess.org source tree (`public/piece/<set>`); see [`public/pieces/CREDITS.md`](public/pieces/CREDITS.md):

| Set | Author | Licence |
| --- | --- | --- |
| `cburnett` | Colin M.L. Burnett | GPLv2+ |
| `merida` | Armando Hernandez Marroquin | GPLv2+ |
| `chessnut` | Alexis Luengas | Apache 2.0 |
| `fantasy` | Maurizio Monge | MIT |
| `staunty` (default) | sadsnake1 | CC BY-NC-SA 4.0 |
| `maestro` | sadsnake1 | CC BY-NC-SA 4.0 |
| `cardinal` | sadsnake1 | CC BY-NC-SA 4.0 |
| `california` | Jerry S. | CC BY-NC-SA 4.0 |

The CC BY-NC-SA 4.0 sets may not be used commercially. Kibitz is free and non-commercial.

## Performance and privacy

Stockfish runs in your browser, never on a server, so Kibitz costs nothing to host and nothing leaves your machine except:

- requests to the public chess.com API for your finished games, and
- moves of online games with friends (only when you use **Friends**), relayed through Supabase, and
- the positions of the first 24 plies of a game, sent to the [Lichess cloud evaluation API](https://lichess.org/api#tag/Analysis) so opening positions that are already analysed deeply are not recomputed on your CPU.

To stay out of the way of your own games, analysis pauses while the Kibitz tab is hidden, always leaves two CPU cores free, and uses one thread with a shorter time per position on phones and small CPUs (`src/engine/resources.ts`).
