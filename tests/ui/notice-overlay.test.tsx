// VC-1308, VC-1326, VC-1353 (FR-1307, FR-1334): the banner, the notice and the hand line are
// overlays on the felt; they add nothing to the flow before the hand region.
import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { viewToDisplay } from '@/app/_client/display';
import { LastTrickDialog } from '@/app/_client/last-trick-dialog';
import { Notice } from '@/app/_client/notice';
import { Table } from '@/app/_client/table';
import { stubDialog } from './support/dialog';
import { card, makeView } from './support/fixtures';

const CLIENT = path.resolve(__dirname, '../../app/_client');

const view = makeView({
  handIndex: 0,
  handPlan: [2, 3],
  yourHand: [card('2', 'S'), card('K', 'D')],
});
const banner = {
  handIndex: 0,
  perSeat: [
    { seat: 0, bid: 1, tricks: 1 },
    { seat: 1, bid: 0, tricks: 0 },
  ],
};
const lastTrick = {
  winner: 1,
  plays: [
    { seat: 0, card: card('A', 'H') },
    { seat: 1, card: card('3', 'C') },
  ],
};

let dialog: ReturnType<typeof stubDialog>;
beforeEach(() => {
  dialog = stubDialog();
});
afterEach(() => dialog.restore());

/** What sits before the hand region inside the flow container (the table section). */
function flowBeforeRegion(container: HTMLElement): string[] {
  const region = container.querySelector<HTMLElement>('[data-part="hand-region"]')!;
  const flow = region.parentElement!;
  const out: string[] = [];
  for (const child of Array.from(flow.children)) {
    if (child === region) break;
    out.push(child.getAttribute('data-part') ?? child.tagName);
  }
  return out;
}

describe('overlays do not touch the flow (VC-1308, VC-1353)', () => {
  it('a banner and a notice add no node before the hand region and live inside the felt', () => {
    const plain = render(<Table model={viewToDisplay(view)} toAct={0} deck="french-52" />);
    const before = flowBeforeRegion(plain.container);
    plain.unmount();

    const model = { ...viewToDisplay(view), banner };
    const { container } = render(
      <Table model={model} toAct={0} deck="french-52" notice={<Notice message="Aviso" />} />,
    );
    expect(flowBeforeRegion(container)).toEqual(before);
    expect(before).toEqual(['felt']);

    const felt = container.querySelector<HTMLElement>('[data-part="felt"]')!;
    const region = container.querySelector<HTMLElement>('[data-part="hand-region"]')!;
    expect(felt.nextElementSibling).toBe(region);
    const banners = screen.getAllByRole('status');
    expect(banners).toHaveLength(2);
    for (const el of banners) expect(felt.contains(el)).toBe(true);
    expect(screen.getByText(COPY.handCompleted(0))).toBeTruthy();
    expect(screen.getByText('Aviso')).toBeTruthy();
    // The `Mano N de M` line is an overlay too, inside the felt.
    expect(felt.contains(screen.getByText(COPY.handLine(0, 2, 3, 2)))).toBe(true);
  });

  it('keeps the hand region after the felt with a last-trick dialog, banner and notice at once', () => {
    const model = { ...viewToDisplay(view), banner };
    const { container } = render(
      <>
        <LastTrickDialog
          lastTrick={lastTrick}
          seats={[
            { seat: 0, name: 'Ana' },
            { seat: 1, name: 'Bot 1' },
          ]}
          deck="french-52"
        />
        <Table model={model} toAct={0} deck="french-52" notice={<Notice message="Aviso" />} />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: COPY.lastTrickLabel }));
    expect(container.querySelector('dialog')).toBeTruthy();
    expect(flowBeforeRegion(container)).toEqual(['felt']);
  });

  it('a null notice renders nothing; the overlay CSS is out of flow', () => {
    const { container } = render(<Notice message={null} />);
    expect(container.firstChild).toBeNull();
    for (const file of ['banner.module.css', 'notice.module.css']) {
      expect(fs.readFileSync(path.join(CLIENT, file), 'utf8'), file).toMatch(
        /position:\s*absolute/,
      );
    }
    const table = fs.readFileSync(path.join(CLIENT, 'table.module.css'), 'utf8');
    expect(table).toMatch(/\.handLine\s*\{[^}]*position:\s*absolute/);
    expect(table).toMatch(/\.felt\s*\{\s*position:\s*relative/);
  });
});
