import { describe, expect, it } from 'vitest';
import { AI_NAMES, pickAiNames } from '@/src/service/ai-names';

describe('pickAiNames', () => {
  it('gives distinct names from the Spanish list, the same for the same seed', () => {
    const names = pickAiNames('abc123', 5, 'Ana');
    expect(new Set(names).size).toBe(5);
    for (const n of names) expect(AI_NAMES).toContain(n);
    expect(pickAiNames('abc123', 5, 'Ana')).toEqual(names);
  });

  it('varies with the seed', () => {
    const seen = new Set(
      Array.from({ length: 20 }, (_, i) => pickAiNames(`seed-${i}`, 2, 'Ana').join()),
    );
    expect(seen.size).toBeGreaterThan(1);
  });

  it('never repeats the human name, ignoring case', () => {
    for (let i = 0; i < 30; i++) {
      expect(pickAiNames(`s${i}`, 5, 'valentina')).not.toContain('Valentina');
    }
  });

  it('has enough names for the largest table', () => {
    expect(new Set(AI_NAMES).size).toBe(AI_NAMES.length);
    expect(AI_NAMES.length).toBeGreaterThanOrEqual(6);
  });
});
