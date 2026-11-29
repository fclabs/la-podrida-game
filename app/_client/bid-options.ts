import type { LegalMove } from '@/src/domain/types';

/** One number of the bid bar; `moveId` is null when the server offers no legal bid for it. */
export interface BidOption {
  tricks: number;
  moveId: string | null;
}

/**
 * FR-1320, BR-1301: one entry per number `0..handSize`, ascending. A number is forbidden only
 * because the server's `legalMoves` has no bid for it; the UI never works out which one is
 * forbidden. With an empty hand (K unknown) only the legal bids are listed. A legal bid outside
 * `0..handSize` is kept rather than hidden.
 */
export function bidOptions(legalMoves: LegalMove[], handSize: number): BidOption[] {
  const legal = new Map<number, string>();
  for (const m of legalMoves) if (m.move.type === 'bid') legal.set(m.move.tricks, m.id);
  const numbers = new Set<number>(legal.keys());
  if (handSize > 0) for (let n = 0; n <= handSize; n += 1) numbers.add(n);
  return [...numbers]
    .sort((a, b) => a - b)
    .map((tricks) => ({ tricks, moveId: legal.get(tricks) ?? null }));
}
