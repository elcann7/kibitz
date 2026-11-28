import { describe, expect, it } from 'vitest';
import { ACCEPT_LOSS, CLOSE_LOSS, gradeAlternative } from './wrongMove';

describe('gradeAlternative', () => {
  it('accepts a move that keeps the evaluation', () => {
    expect(gradeAlternative(0)).toBe('accept');
    expect(gradeAlternative(ACCEPT_LOSS)).toBe('accept');
  });
  it('asks to try again for a playable but clearly weaker move', () => {
    expect(gradeAlternative(ACCEPT_LOSS + 0.1)).toBe('close');
    expect(gradeAlternative(CLOSE_LOSS)).toBe('close');
  });
  it('rejects a real mistake', () => {
    expect(gradeAlternative(CLOSE_LOSS + 0.1)).toBe('wrong');
    expect(gradeAlternative(40)).toBe('wrong');
  });
});
