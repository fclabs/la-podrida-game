// BR-2206: seating plan-play-v3 for argentina-fidepo requires the recorded gate, as a pure function
// of the gate text. Test-only; no runtime code path reads the gate file.

export const V3_SEATED = 'tree-bid-v5-hybrid+plan-play-v3';

/** The head-to-head gate line that allows seating (FR-2213). */
const GATE_MET = /^gate: met \(FR-2213\) \[bid: tree-bid-v5-hybrid\]$/m;

/**
 * Problems with seating `seated` for argentina-fidepo under `gateText` (VC-2219): empty when
 * consistent. A strategy without plan-play-v3 is never a problem, whatever the text says.
 */
export function seatingViolationsV3(gateText: string, seated: string): string[] {
  if (!seated.includes('plan-play-v3') || GATE_MET.test(gateText)) return [];
  return ['plan-play-v3 seated but gate.txt lacks "gate: met"'];
}
