export const en = {
  // Brand & App
  'app.name': 'Outpost',
  'app.tagline': 'Personal chess learning base',

  // Navigation
  'nav.today': 'Today',
  'nav.games': 'Games',
  'nav.puzzles': 'Puzzles',
  'nav.openings': 'Openings',
  'nav.progress': 'Progress',
  'nav.settings': 'Settings',
  'nav.collapse': 'Collapse sidebar',
  'nav.expand': 'Expand sidebar',
  'nav.themeDark': 'Dark theme',
  'nav.themeLight': 'Light theme',
  'nav.switchToLight': 'Switch to light theme',
  'nav.switchToDark': 'Switch to dark theme',
  'nav.language': 'Language',

  // Sync status
  'sync.idle': 'Sync ready',
  'sync.never': 'Not synced yet',
  'sync.checking': 'Checking chess.com…',
  'sync.lastCheckedSeconds': 'Last checked {seconds} s ago',
  'sync.lastCheckedMinutes': 'Last checked {minutes} min ago',
  'sync.error': 'Sync paused',

  // Common actions
  'common.save': 'Save',
  'common.saved': 'Saved',
  'common.cancel': 'Cancel',
  'common.reset': 'Reset',
  'common.undo': 'Undo',
  'common.flip': 'Flip board',
  'common.on': 'On',
  'common.off': 'Off',
  'common.white': 'White',
  'common.black': 'Black',
  'common.comingInPhase': 'Scheduled for Phase {phase}',

  // Chess classification names (always English per SPEC §2)
  'class.brilliant': 'Brilliant',
  'class.great': 'Great',
  'class.best': 'Best',
  'class.excellent': 'Excellent',
  'class.good': 'Good',
  'class.book': 'Book',
  'class.inaccuracy': 'Inaccuracy',
  'class.mistake': 'Mistake',
  'class.miss': 'Miss',
  'class.blunder': 'Blunder',

  // Today placeholder
  'today.title': 'Today',
  'today.subtitle': 'Your daily learning session will appear here: game review, puzzles, and opening drill.',
  'today.goalLabel': 'Rapid rating goal',
  'today.stepReview': 'Review your last game',
  'today.stepPuzzles': 'Daily puzzles',
  'today.stepOpenings': 'Opening drill',
  'today.stepMistakes': 'Your mistakes',
  'today.openBoardSandbox': 'Open board sandbox',

  // Games placeholder
  'games.title': 'Games',
  'games.subtitle': 'Finished chess.com games will sync automatically here for post-game Stockfish review.',

  // Review placeholder
  'review.title': 'Review',
  'review.subtitle': 'Full move-by-move engine review, eval graph, and coach explanations arrive in Phase 2.',

  // Puzzles placeholder
  'puzzles.title': 'Puzzles',
  'puzzles.subtitle': 'Daily adapted tactics, theme training, and personal mistake puzzles arrive in Phase 3.',

  // Openings placeholder
  'openings.title': 'Openings',
  'openings.subtitle': 'Principled 600→1500 courses, Gambit library, and Chessable-style spaced repetition arrive in Phase 4.',

  // Progress placeholder
  'progress.title': 'Progress',
  'progress.subtitle': 'Rating curve, phase weakness profile, and weekly focus suggestions arrive in Phase 5.',

  // Settings page (SPEC §6.7)
  'settings.title': 'Settings',
  'settings.subtitle': 'Configure your profile, board appearance, audio, local engine, and stored data.',

  'settings.section.account': 'chess.com Profile',
  'settings.username.label': 'Username',
  'settings.username.placeholder': 'e.g. hikaru',
  'settings.username.hint': 'Post-game only: Outpost only reads finished games from the public chess.com archive API.',
  'settings.username.saved': 'Username saved',

  'settings.section.appearance': 'Appearance',
  'settings.language.label': 'Interface language',
  'settings.language.hint': 'Chess terms (Brilliant, Fork, Pin, Gambit, Check, Mate) stay English in both languages.',
  'settings.theme.label': 'UI theme',
  'settings.theme.dark': 'Dark',
  'settings.theme.light': 'Light',
  'settings.boardTheme.label': 'Board theme',
  'settings.boardTheme.olive': 'Olive',
  'settings.boardTheme.walnut': 'Walnut',
  'settings.boardTheme.slate': 'Slate',
  'settings.pieceSet.label': 'Piece set',
  'settings.pieceSet.cburnettNote': 'cburnett SVG (v1 default)',

  'settings.section.sound': 'Sound',
  'settings.sound.enabled': 'Board & feedback sounds',
  'settings.sound.volume': 'Volume',
  'settings.sound.test': 'Test sounds',
  'settings.sound.move': 'Move',
  'settings.sound.capture': 'Capture',
  'settings.sound.check': 'Check',
  'settings.sound.success': 'Success',
  'settings.sound.fail': 'Fail',

  'settings.section.engine': 'Analysis Engine',
  'settings.engine.depth': 'Search depth',
  'settings.engine.depthHint': 'Higher depth improves accuracy but takes longer per game. Default is 16.',
  'settings.engine.threads': 'Worker threads',
  'settings.engine.threadsHint': 'Multi-threaded Stockfish requires cross-origin isolation (COOP/COEP).',
  'settings.engine.isolatedYes': 'Cross-origin isolated: multi-thread ready',
  'settings.engine.isolatedNo': 'Single-thread fallback active',
  'settings.engine.autoAnalyse': 'Auto-analyse new games',
  'settings.engine.autoAnalyseHint': 'Automatically queue newly imported finished games for local review.',

  'settings.section.data': 'Local Data',
  'settings.data.hint': 'All games, reviews, eval cache, and SRS progress stay in your browser IndexedDB.',
  'settings.data.export': 'Export JSON',
  'settings.data.import': 'Import JSON',
  'settings.data.clearCache': 'Clear eval cache',
  'settings.data.exported': 'Backup downloaded',
  'settings.data.imported': 'Backup imported successfully',
  'settings.data.importError': 'Could not import file: invalid Outpost JSON backup',
  'settings.data.cacheCleared': 'Cleared {count} cached positions',

  'settings.section.about': 'About & Licences',
  'settings.about.desc': 'Outpost is a local-first chess learning app built for moving from 600 to 1500.',
  'settings.about.appLicence': 'Outpost — GPL-3.0',
  'settings.about.stockfish': 'Stockfish 19 — GPL-3.0',
  'settings.about.cburnett': 'cburnett SVG pieces — Colin M.L. Burnett (CC BY-SA 3.0, via Lichess)',
  'settings.about.chessjs': 'chess.js — BSD-2-Clause',
  'settings.about.lichess': 'Lichess Puzzle & Openings databases — CC0',
  'settings.about.fonts': 'IBM Plex Sans, IBM Plex Mono, Source Serif 4 — SIL OFL 1.1',

  // Board component labels
  'board.choosePromotion': 'Choose promotion piece',
  'board.queen': 'Queen',
  'board.rook': 'Rook',
  'board.bishop': 'Bishop',
  'board.knight': 'Knight',

  // Dev Board Sandbox
  'devBoard.title': 'Board Sandbox',
  'devBoard.subtitle': 'Temporary Phase 1 harness for testing drag sway, click-to-move, promotion, arrows, badges, and sounds.',
  'devBoard.turn': 'To move',
  'devBoard.status': 'Status',
  'devBoard.statusPlaying': 'In play',
  'devBoard.statusCheck': 'Check',
  'devBoard.statusCheckmate': 'Checkmate',
  'devBoard.statusDraw': 'Draw',
  'devBoard.loadPromotion': 'Promotion test',
  'devBoard.loadCastling': 'Castling test',
  'devBoard.toggleArrows': 'Sample arrows',
  'devBoard.badgePreview': 'Square badge',
  'devBoard.badgeNone': 'None',
  'devBoard.moves': 'Move list',
  'devBoard.noMoves': 'Drag or click a piece to play.',
  'devBoard.coordinates': 'Coordinates',
} as const;

export type TranslationKey = keyof typeof en;
export type Translations = Record<TranslationKey, string>;
