import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  SRS_DEFAULT_EASE,
  SRS_MIN_EASE,
  TEN_MIN_DAYS,
  TEN_MIN_MS,
  countDueCards,
  createSrsCard,
  formatSrsInterval,
  isCardDue,
  openingSrsCardId,
  reviewSrsCard,
} from './srs';

const T0 = 1_700_000_000_000;

describe('SM-2 SRS scheduler', () => {
  it('follows the 10 min -> 1 d -> 3 d -> interval * ease progression', () => {
    let card = createSrsCard({
      id: openingSrsCardId('italian-white', 'italian-c3-d4-main'),
      kind: 'opening',
      refId: 'italian-c3-d4-main',
      courseId: 'italian-white',
      lineId: 'italian-c3-d4-main',
      now: T0,
    });

    expect(card.easeFactor).toBe(SRS_DEFAULT_EASE);
    expect(isCardDue(card, T0)).toBe(true);

    // 1st correct -> 10 min
    card = reviewSrsCard(card, true, T0);
    expect(card.intervalDays).toBeCloseTo(TEN_MIN_DAYS, 6);
    expect(card.dueAt).toBe(T0 + TEN_MIN_MS);
    expect(card.repetitions).toBe(1);

    // 2nd correct -> 1 day
    const t1 = card.dueAt;
    card = reviewSrsCard(card, true, t1);
    expect(card.intervalDays).toBe(1);
    expect(card.dueAt).toBe(t1 + DAY_MS);
    expect(card.repetitions).toBe(2);

    // 3rd correct -> 3 days
    const t2 = card.dueAt;
    card = reviewSrsCard(card, true, t2);
    expect(card.intervalDays).toBe(3);
    expect(card.dueAt).toBe(t2 + 3 * DAY_MS);
    expect(card.repetitions).toBe(3);

    // 4th correct -> 3 * 2.5 = 7.5 days
    const t3 = card.dueAt;
    card = reviewSrsCard(card, true, t3);
    expect(card.intervalDays).toBe(7.5);
    expect(card.dueAt).toBe(t3 + Math.round(7.5 * DAY_MS));
    expect(card.repetitions).toBe(4);

    // 5th correct -> 7.5 * 2.5 = 18.75 days
    const t4 = card.dueAt;
    card = reviewSrsCard(card, true, t4);
    expect(card.intervalDays).toBe(18.75);
    expect(card.repetitions).toBe(5);
  });

  it('resets to 10 min and lowers ease by 0.2 on wrong answer, floored at 1.3', () => {
    let card = createSrsCard({
      id: 'puzzle:abc',
      kind: 'puzzle',
      refId: 'abc',
      now: T0,
    });

    // Advance to 3 days first
    card = reviewSrsCard(card, true, T0);
    card = reviewSrsCard(card, true, T0 + TEN_MIN_MS);
    card = reviewSrsCard(card, true, T0 + DAY_MS);
    expect(card.intervalDays).toBe(3);

    // Wrong answer resets to 10 min and ease -> 2.3
    const tFail = T0 + 4 * DAY_MS;
    card = reviewSrsCard(card, false, tFail);
    expect(card.intervalDays).toBeCloseTo(TEN_MIN_DAYS, 6);
    expect(card.dueAt).toBe(tFail + TEN_MIN_MS);
    expect(card.repetitions).toBe(0);
    expect(card.lapses).toBe(1);
    expect(card.easeFactor).toBe(2.3);

    // Repeated wrong answers floor ease at 1.3
    for (let i = 0; i < 10; i += 1) {
      card = reviewSrsCard(card, false, tFail + (i + 1) * TEN_MIN_MS);
    }
    expect(card.easeFactor).toBe(SRS_MIN_EASE);
    expect(card.intervalDays).toBeCloseTo(TEN_MIN_DAYS, 6);
    expect(card.lapses).toBe(11);

    // Answering correctly after the 10-min lapse graduates to 1 d -> 3 d -> 3 * 1.3 = 3.9 d
    const tRecover = card.dueAt;
    card = reviewSrsCard(card, true, tRecover);
    expect(card.intervalDays).toBe(1);
    card = reviewSrsCard(card, true, card.dueAt);
    expect(card.intervalDays).toBe(3);
    card = reviewSrsCard(card, true, card.dueAt);
    expect(card.intervalDays).toBe(3.9);
  });

  it('counts due cards and formats intervals in AZ and EN', () => {
    const dueCard = createSrsCard({ id: 'a', kind: 'opening', refId: 'a', now: T0 - 1000 });
    const futureCard = createSrsCard({
      id: 'b',
      kind: 'opening',
      refId: 'b',
      now: T0,
      initialDelayMs: DAY_MS,
    });
    expect(countDueCards([dueCard, futureCard], T0)).toBe(1);

    expect(formatSrsInterval(TEN_MIN_DAYS, 'en')).toBe('10 min');
    expect(formatSrsInterval(TEN_MIN_DAYS, 'az')).toBe('10 dəq');
    expect(formatSrsInterval(1, 'en')).toBe('1 day');
    expect(formatSrsInterval(3, 'en')).toBe('3 days');
    expect(formatSrsInterval(3, 'az')).toBe('3 gün');
  });
});
