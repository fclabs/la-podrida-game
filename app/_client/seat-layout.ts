export type SeatSlot = 'bottom' | 'left' | 'top' | 'right' | 'top-left' | 'top-right';

/** FR-1302: rival slots in clockwise order, by number of rivals (seats - 1). */
const RIVAL_SLOTS: Record<number, SeatSlot[]> = {
  1: ['top'],
  2: ['top-left', 'top-right'],
  3: ['left', 'top', 'right'],
  4: ['left', 'top-left', 'top-right', 'right'],
  5: ['left', 'top-left', 'top', 'top-right', 'right'],
};

/**
 * Seat index -> slot. The human (`you`) is `bottom`; the rivals follow in seat order from `you`
 * (wrapping), taking the slot list of their count. More than 5 rivals is outside the game (2-6
 * seats); the extra ones share `top` so the map stays total.
 */
export function seatSlots(seatCount: number, you: number): Record<number, SeatSlot> {
  const slots: Record<number, SeatSlot> = { [you]: 'bottom' };
  const list = RIVAL_SLOTS[Math.min(seatCount - 1, 5)] ?? [];
  for (let k = 1; k < seatCount; k += 1) {
    slots[(you + k) % seatCount] = list[k - 1] ?? 'top';
  }
  return slots;
}

/** FR-1304: a deterministic tilt in whole degrees, within [-8, 8], for a card played by `seat`. */
export function playRotationDeg(seat: number): number {
  return ((((seat * 37 + 11) % 17) + 17) % 17) - 8;
}
