// FR-2043 / BR-2006: the seating rule as a pure function of the gate text. Test-only; no runtime
// code path reads the gate file (seating is a release decision, never a runtime check).
import { parseSixPlayerP95 } from '@/scripts/eval-plays';

export const PLAN_SEATED = 'tree-bid-v3+plan-play-v1';
export const SPLIT_SEATED = 'tree-bid-v3+split-play-v1';
/** NFR-2001: 6-player candidate p95 decision time limit in ms. */
export const P95_LIMIT_MS = 2;

/** The strategy FR-2043 dictates for argentina-fidepo given the text of `evaluation/gate.txt`. */
export function expectedSeated(gateText: string): string {
  const p95 = parseSixPlayerP95(gateText);
  const met = /^gate: met\b/m.test(gateText);
  return met && p95 !== null && p95 <= P95_LIMIT_MS ? SPLIT_SEATED : PLAN_SEATED;
}

/**
 * Problems with seating `seated` for argentina-fidepo under `gateText` (VC-2026): empty when
 * consistent. Seating split-play-v1 requires `gate: met` and a 6-player p95 <= 2 ms.
 */
export function seatingViolations(gateText: string, seated: string): string[] {
  const problems: string[] = [];
  if (seated.includes('split-play-v1')) {
    if (!/^gate: met\b/m.test(gateText))
      problems.push('split-play-v1 seated but gate.txt lacks "gate: met"');
    const p95 = parseSixPlayerP95(gateText);
    if (p95 === null) problems.push('split-play-v1 seated but no 6-player p95 found in gate.txt');
    else if (p95 > P95_LIMIT_MS)
      problems.push(`split-play-v1 seated but 6-player p95 ${p95} ms exceeds ${P95_LIMIT_MS} ms`);
  }
  return problems;
}
