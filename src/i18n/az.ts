import type { Translations } from './en';

export const az: Translations = {
  // Brand & App
  'app.name': 'Outpost',
  'app.tagline': 'Şəxsi şahmat öyrənmə bazası',

  // Navigation
  'nav.today': 'Bu gün',
  'nav.games': 'Oyunlar',
  'nav.puzzles': 'Pazllar',
  'nav.openings': 'Açılışlar',
  'nav.progress': 'İnkişaf',
  'nav.settings': 'Ayarlar',
  'nav.collapse': 'Yan paneli yığ',
  'nav.expand': 'Yan paneli aç',
  'nav.themeDark': 'Tünd tema',
  'nav.themeLight': 'İşıqlı tema',
  'nav.switchToLight': 'İşıqlı temaya keç',
  'nav.switchToDark': 'Tünd temaya keç',
  'nav.language': 'Dil',

  // Sync status
  'sync.idle': 'Sinxronizasiya hazırdır',
  'sync.never': 'Hələ yoxlanmayıb',
  'sync.checking': 'chess.com yoxlanılır…',
  'sync.lastCheckedSeconds': 'Son yoxlama {seconds} san əvvəl',
  'sync.lastCheckedMinutes': 'Son yoxlama {minutes} dəq əvvəl',
  'sync.error': 'Sinxronizasiya dayandı',

  // Common actions
  'common.save': 'Yadda saxla',
  'common.saved': 'Yadda saxlandı',
  'common.cancel': 'Ləğv et',
  'common.reset': 'Sıfırla',
  'common.undo': 'Geri al',
  'common.flip': 'Taxtanı çevir',
  'common.on': 'Açıq',
  'common.off': 'Bağlı',
  'common.white': 'Ağlar',
  'common.black': 'Qaralar',
  'common.comingInPhase': 'Mərhələ {phase} üçün planlaşdırılıb',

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
  'today.title': 'Bu gün',
  'today.subtitle': 'Gündəlik məşq sessiyan burada görünəcək: son oyunun təhlili, pazllar və açılış məşqi.',
  'today.goalLabel': 'Rapid reytinq hədəfi',
  'today.stepReview': 'Son oyununu təhlil et',
  'today.stepPuzzles': 'Gündəlik pazllar',
  'today.stepOpenings': 'Açılış məşqi',
  'today.stepMistakes': 'Səhvlərin',
  'today.openBoardSandbox': 'Taxta sınaq otağını aç',

  // Games placeholder
  'games.title': 'Oyunlar',
  'games.subtitle': 'Bitmiş chess.com oyunların oyunsonrası Stockfish təhlili üçün avtomatik buraya düşəcək.',

  // Review placeholder
  'review.title': 'Təhlil',
  'review.subtitle': 'Gediş-gediş mühərrik təhlili, qiymətləndirmə qrafiki və məşqçi izahları 2-ci mərhələdə gəlir.',

  // Puzzles placeholder
  'puzzles.title': 'Pazllar',
  'puzzles.subtitle': 'Gündəlik reytinqə uyğun taktikalar, mövzu məşqi və şəxsi səhv pazlları 3-cü mərhələdə gəlir.',

  // Openings placeholder
  'openings.title': 'Açılışlar',
  'openings.subtitle': '600→1500 kursları, Gambit kitabxanası və aralıqlı təkrar məşqi 4-cü mərhələdə gəlir.',

  // Progress placeholder
  'progress.title': 'İnkişaf',
  'progress.subtitle': 'Reytinq qrafiki, mərhələ zəiflik profili və həftəlik fokus tövsiyələri 5-ci mərhələdə gəlir.',

  // Settings page (SPEC §6.7)
  'settings.title': 'Ayarlar',
  'settings.subtitle': 'Profil, taxta görünüşü, səs, lokal mühərrik və saxlanılan məlumatları tənzimlə.',

  'settings.section.account': 'chess.com Profili',
  'settings.username.label': 'İstifadəçi adı',
  'settings.username.placeholder': 'məs. elcan_chess',
  'settings.username.hint': 'Yalnız oyunsonrası: Outpost yalnız chess.com açıq arxiv API-sindən bitmiş oyunları oxuyur.',
  'settings.username.saved': 'İstifadəçi adı yadda saxlandı',

  'settings.section.appearance': 'Görünüş',
  'settings.language.label': 'İnterfeys dili',
  'settings.language.hint': 'Şahmat terminləri (Brilliant, Fork, Pin, Gambit, Check, Mate) hər iki dildə ingiliscə qalır.',
  'settings.theme.label': 'İnterfeys teması',
  'settings.theme.dark': 'Tünd',
  'settings.theme.light': 'İşıqlı',
  'settings.boardTheme.label': 'Taxta teması',
  'settings.boardTheme.olive': 'Olive',
  'settings.boardTheme.walnut': 'Walnut',
  'settings.boardTheme.slate': 'Slate',
  'settings.pieceSet.label': 'Fiqur dəsti',
  'settings.pieceSet.cburnettNote': 'cburnett SVG (v1 standart)',

  'settings.section.sound': 'Səs',
  'settings.sound.enabled': 'Taxta və bildiriş səsləri',
  'settings.sound.volume': 'Səs səviyyəsi',
  'settings.sound.test': 'Səsləri yoxla',
  'settings.sound.move': 'Gediş',
  'settings.sound.capture': 'Götürmə',
  'settings.sound.check': 'Check',
  'settings.sound.success': 'Uğurlu',
  'settings.sound.fail': 'Səhv',

  'settings.section.engine': 'Təhlil Mühərriki',
  'settings.engine.depth': 'Axtarış dərinliyi',
  'settings.engine.depthHint': 'Daha yüksək dərinlik dəqiqliyi artırır, amma oyun başına daha çox vaxt aparır. Standart 16-dır.',
  'settings.engine.threads': 'Worker axınları',
  'settings.engine.threadsHint': 'Çoxaxınlı Stockfish üçün cross-origin izolyasiyası (COOP/COEP) tələb olunur.',
  'settings.engine.isolatedYes': 'Cross-origin izolyasiya aktivdir: çoxaxınlı rejim hazırdır',
  'settings.engine.isolatedNo': 'Təkaxınlı ehtiyat rejim aktivdir',
  'settings.engine.autoAnalyse': 'Yeni oyunları avtomatik təhlil et',
  'settings.engine.autoAnalyseHint': 'Yeni idxal olunan bitmiş oyunları avtomatik təhlil növbəsinə əlavə et.',

  'settings.section.data': 'Lokal Məlumatlar',
  'settings.data.hint': 'Bütün oyunlar, təhlillər, qiymətləndirmə keşi və SRS tərəqqisi brauzerin IndexedDB bazasında qalır.',
  'settings.data.export': 'JSON ixrac et',
  'settings.data.import': 'JSON idxal et',
  'settings.data.clearCache': 'Eval keşini təmizlə',
  'settings.data.exported': 'Ehtiyat nüsxə endirildi',
  'settings.data.imported': 'Ehtiyat nüsxə uğurla idxal olundu',
  'settings.data.importError': 'Fayl idxal olunmadı: etibarsız Outpost JSON faylı',
  'settings.data.cacheCleared': '{count} keşlənmiş mövqe təmizləndi',

  'settings.section.about': 'Haqqında və Lisenziyalar',
  'settings.about.desc': 'Outpost 600-dən 1500 reytinqə qalxmaq üçün qurulmuş lokal-ilk şahmat öyrənmə tətbiqidir.',
  'settings.about.appLicence': 'Outpost — GPL-3.0',
  'settings.about.stockfish': 'Stockfish 19 — GPL-3.0',
  'settings.about.cburnett': 'cburnett SVG fiqurları — Colin M.L. Burnett (CC BY-SA 3.0, Lichess)',
  'settings.about.chessjs': 'chess.js — BSD-2-Clause',
  'settings.about.lichess': 'Lichess Pazl və Açılış bazaları — CC0',
  'settings.about.fonts': 'IBM Plex Sans, IBM Plex Mono, Source Serif 4 — SIL OFL 1.1',

  // Board component labels
  'board.choosePromotion': 'Çevrilmə fiqurunu seç',
  'board.queen': 'Vəzir',
  'board.rook': 'Top',
  'board.bishop': 'Fil',
  'board.knight': 'At',

  // Dev Board Sandbox
  'devBoard.title': 'Taxta Sınaq Otağı',
  'devBoard.subtitle': 'Sürüşdürmə əyilməsi, kliklə gediş, çevrilmə, oxlar, nişanlar və səsləri yoxlamaq üçün müvəqqəti 1-ci mərhələ ekranı.',
  'devBoard.turn': 'Gediş növbəsi',
  'devBoard.status': 'Vəziyyət',
  'devBoard.statusPlaying': 'Oyun davam edir',
  'devBoard.statusCheck': 'Check',
  'devBoard.statusCheckmate': 'Mate',
  'devBoard.statusDraw': 'Heç-heçə',
  'devBoard.loadPromotion': 'Çevrilmə testi',
  'devBoard.loadCastling': 'Castling testi',
  'devBoard.toggleArrows': 'Nümunə oxlar',
  'devBoard.badgePreview': 'Xana nişanı',
  'devBoard.badgeNone': 'Yoxdur',
  'devBoard.moves': 'Gediş siyahısı',
  'devBoard.noMoves': 'Oynamaq üçün fiquru sürüşdür və ya kliklə.',
  'devBoard.coordinates': 'Koordinatlar',
};
