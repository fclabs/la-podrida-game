import { describe, expect, it } from 'vitest';
import { playRotationDeg, seatSlots } from '@/app/_client/seat-layout';

const LISTS: Record<number, string[]> = {
  2: ['top'],
  3: ['top-left', 'top-right'],
  4: ['left', 'top', 'right'],
  5: ['left', 'top-left', 'top-right', 'right'],
  6: ['left', 'top-left', 'top', 'top-right', 'right'],
};

describe('seatSlots (VC-1303)', () => {
  it.each([2, 3, 4, 5, 6])('%i seats, human seat 0: bottom plus the exact rival list', (n) => {
    const slots = seatSlots(n, 0);
    expect(slots[0]).toBe('bottom');
    expect(Array.from({ length: n - 1 }, (_, i) => slots[i + 1])).toEqual(LISTS[n]);
  });

  it.each([2, 3, 4, 5, 6])('%i seats, human seat n-1 or 1: rivals clockwise from you', (n) => {
    for (const you of [1, n - 1]) {
      if (you >= n) continue;
      const slots = seatSlots(n, you);
      expect(slots[you]).toBe('bottom');
      const rivals = Array.from({ length: n - 1 }, (_, i) => slots[(you + 1 + i) % n]);
      expect(rivals).toEqual(LISTS[n]);
      expect(Object.keys(slots)).toHaveLength(n);
    }
  });
});

describe('playRotationDeg (VC-1306)', () => {
  it('is deterministic and within [-8, 8] for seats 0-5', () => {
    for (let seat = 0; seat < 6; seat += 1) {
      const deg = playRotationDeg(seat);
      expect(playRotationDeg(seat)).toBe(deg);
      expect(deg).toBeGreaterThanOrEqual(-8);
      expect(deg).toBeLessThanOrEqual(8);
    }
  });
});
