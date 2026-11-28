# Kibitz

Local-first chess game review and training app for players of all levels. Import finished games from chess.com (or paste PGN), run Stockfish 19 analysis in the browser, explore free variations with live MultiPV lines, drill opening courses with spaced repetition, and solve puzzles adapted to your rating.

> *A kibitzer is the onlooker who comments on a game — which is what Kibitz does.*

## Quick start

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — start Vite dev server (with COOP/COEP headers for multi-threaded Stockfish)
- `npm run build` — typecheck (`tsc -b`) and build production bundle
- `npm run lint` — run `oxlint`
- `npm test` — run Vitest unit tests

## Licence & Credits

- **Kibitz** — GPL-3.0
- **Stockfish 19** — GPL-3.0
- **cburnett SVG pieces** — Colin M.L. Burnett (CC BY-SA 3.0, via Lichess)
- **chess.js** — BSD-2-Clause
- **Lichess Puzzle & Openings databases** — CC0
- **IBM Plex Sans, IBM Plex Mono, Source Serif 4** — SIL OFL 1.1
