import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, Play } from 'lucide-react';
import { Board, type Square } from '../components/Board';
import { ChallengePlayer } from '../components/Lessons/ChallengePlayer';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { findLesson, markChallengeSolved, youtubeSearchUrl } from '../training/lessons';
import '../components/Openings/OpeningTrainer.css';
import './LessonsPage.css';

/** A lesson: key ideas next to the main line, then interactive challenges. */
export function LessonPage() {
  const { id = '' } = useParams<{ id: string }>();
  const lesson = findLesson(id);
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const [mode, setMode] = useState<'read' | 'challenges'>('read');
  const [step, setStep] = useState(0);
  const [ci, setCi] = useState(0);

  const line = useMemo(() => {
    const c = new Chess();
    const fens = [c.fen()];
    const moves: Array<{ from: Square; to: Square; san: string }> = [];
    for (const san of lesson?.mainLine ?? []) {
      try {
        const m = c.move(san);
        moves.push({ from: m.from as Square, to: m.to as Square, san: m.san });
        fens.push(c.fen());
      } catch {
        break;
      }
    }
    return { fens, moves };
  }, [lesson]);

  const onSolved = useCallback(
    (clean: boolean) => {
      if (lesson && clean) void markChallengeSolved(lesson.id, lesson.challenges[ci]!.id);
    },
    [ci, lesson],
  );

  if (!lesson) {
    return (
      <div className="lessons-page">
        <p>{t('lessons.notFound')}</p>
        <Link to="/lessons">{t('lessons.back')}</Link>
      </div>
    );
  }

  const challenge = lesson.challenges[ci];
  const orientation = lesson.side === 'b' ? 'black' : 'white';

  return (
    <div className="trainer-page">
      <div className="trainer-topbar">
        <div className="trainer-topbar__left">
          <button type="button" className="trainer-back-link" onClick={() => navigate('/lessons')}>
            <ArrowLeft size={15} strokeWidth={1.5} />
            <span>{t('lessons.back')}</span>
          </button>
          <span className="trainer-topbar__crumb">{lesson.title[lang]}</span>
        </div>
        <div className="trainer-topbar__actions">
          {lesson.youtubeQuery && (
            <a className="btn btn-sm" href={youtubeSearchUrl(lesson.youtubeQuery)} target="_blank" rel="noreferrer">
              <ExternalLink size={14} strokeWidth={1.5} />
              <span>{t('lessons.watchVideos')}</span>
            </a>
          )}
          {mode === 'read' ? (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setMode('challenges')}>
              <Play size={14} strokeWidth={1.75} />
              <span>{t('lessons.startChallenges', { n: lesson.challenges.length })}</span>
            </button>
          ) : (
            <button type="button" className="btn btn-sm" onClick={() => setMode('read')}>
              {t('lessons.backToIdeas')}
            </button>
          )}
        </div>
      </div>

      {mode === 'read' || !challenge ? (
        <div className="trainer-workspace">
          <div className="trainer-board-col">
            <div className="trainer-board-frame">
              <Board
                fen={line.fens[step]!}
                orientation={orientation}
                interactive={false}
                movableColor="none"
                lastMove={step > 0 ? { from: line.moves[step - 1]!.from, to: line.moves[step - 1]!.to } : null}
                boardTheme={boardTheme}
              />
            </div>
            {line.moves.length > 0 && (
              <div className="lesson-stepper">
                <button type="button" className="btn btn-sm" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
                  <ChevronLeft size={16} />
                </button>
                <span className="lesson-stepper__moves font-mono">
                  {line.moves.map((m, i) => (
                    <button
                      key={i}
                      type="button"
                      className={i + 1 === step ? 'lesson-move lesson-move--active' : 'lesson-move'}
                      onClick={() => setStep(i + 1)}
                    >
                      {i % 2 === 0 ? `${i / 2 + 1}. ` : ''}
                      {m.san}
                    </button>
                  ))}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setStep((s) => Math.min(line.moves.length, s + 1))}
                  disabled={step >= line.moves.length}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
          <aside className="trainer-panel lesson-ideas">
            <h1 className="lesson-ideas__title">{lesson.title[lang]}</h1>
            <span className="lessons-row__meta">{t(`lessons.level.${lesson.level}`)}</span>
            {lesson.ideas.map((p, i) => (
              <p key={i} className="lesson-ideas__p">
                {p[lang]}
              </p>
            ))}
          </aside>
        </div>
      ) : (
        <ChallengePlayer
          key={challenge.id}
          challenge={challenge}
          index={ci}
          total={lesson.challenges.length}
          onSolved={onSolved}
          onNext={ci + 1 < lesson.challenges.length ? () => setCi((x) => x + 1) : () => navigate('/lessons')}
        />
      )}
    </div>
  );
}
