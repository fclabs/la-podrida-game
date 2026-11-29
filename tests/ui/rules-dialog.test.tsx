import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { NewGamePage } from '@/app/_client/new-game-page';
import { SLOT_KEY } from '@/app/_client/slot';
import { makeInProcessApi } from './support/in-process-api';
import { stubDialog } from './support/dialog';
import { renderWithDeps, resetClientState } from './support/render';

let dialog: ReturnType<typeof stubDialog>;
beforeEach(() => {
  resetClientState();
  dialog = stubDialog();
});
afterEach(() => dialog.restore());

const start = () => screen.getByRole('button', { name: COPY.startGame }) as HTMLButtonElement;
const rulesButton = () => screen.getByRole('button', { name: COPY.rulesButton });

describe('New-game page branding and rules dialog (VC-1328, VC-1355)', () => {
  it('shows the wordmark, the tagline and a secondary rules button; no dialog until clicked', () => {
    const { container } = renderWithDeps(<NewGamePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'La Podrida' })).toBeTruthy();
    expect(screen.getByText('El juego de cartas donde cada baza cuenta.')).toBeTruthy();
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(rulesButton().classList.contains('btn-secondary')).toBe(true);
    expect(container.querySelector('dialog')).toBeNull();
    expect(dialog.showModal).not.toHaveBeenCalled();
  });

  it('the page uses the narrow container class', () => {
    const { container } = renderWithDeps(<NewGamePage />);
    expect(container.querySelector('main')?.classList.contains('container-narrow')).toBe(true);
  });

  it('opens a native dialog with the five rule paragraphs; Cerrar closes it and focus returns', () => {
    const { container } = renderWithDeps(<NewGamePage />);
    fireEvent.click(rulesButton());

    const el = container.querySelector('dialog')!;
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(dialog.showModal.mock.contexts[0]).toBe(el);
    expect(container.querySelectorAll('dialog')).toHaveLength(1);
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(0);
    // A <dialog> inside a <p> is invalid HTML and causes a hydration error.
    expect(container.querySelector('p dialog')).toBeNull();
    expect(COPY.rulesParagraphs).toHaveLength(5);
    expect(COPY.rulesParagraphs[0]).toMatch(
      /^Se reparten cartas y se da vuelta una: su palo es el triunfo\./,
    );
    expect(COPY.rulesParagraphs[0]).toContain('sin triunfo');
    for (const text of COPY.rulesParagraphs) {
      expect(within(el).getByText(text).tagName).toBe('P');
    }
    expect(el.getAttribute('aria-labelledby')).toBeTruthy();
    expect(within(el).getByRole('heading', { name: COPY.rulesTitle })).toBeTruthy();

    const closeButton = within(el).getByRole('button', { name: COPY.close });
    expect(closeButton.classList.contains('btn-tertiary')).toBe(true);
    fireEvent.click(closeButton);
    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(container.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(rulesButton());
  });

  it('an Escape-style close event also returns focus to the button', () => {
    const { container } = renderWithDeps(<NewGamePage />);
    fireEvent.click(rulesButton());
    fireEvent(container.querySelector('dialog')!, new Event('close'));
    expect(container.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(rulesButton());
  });
});

describe('Start button and helper (VC-1329)', () => {
  it('disabled with the helper for an empty trimmed name; typing enables it and hides the helper', async () => {
    const user = userEvent.setup();
    renderWithDeps(<NewGamePage />);
    expect(start().disabled).toBe(true);
    expect(screen.getByText(COPY.nameHelper)).toBeTruthy();
    await user.type(screen.getByLabelText(COPY.nameLabel), '   ');
    expect(start().disabled).toBe(true);
    expect(screen.getByText(COPY.nameHelper)).toBeTruthy();
    await user.type(screen.getByLabelText(COPY.nameLabel), 'Ana');
    expect(start().disabled).toBe(false);
    expect(screen.queryByText(COPY.nameHelper)).toBeNull();
  });

  it('a create in flight disables the button and shows no helper', () => {
    const api = makeInProcessApi();
    api.failNext('hang', { method: 'POST' });
    renderWithDeps(<NewGamePage />, { api });
    fireEvent.change(screen.getByLabelText(COPY.nameLabel), { target: { value: 'Ana' } });
    fireEvent.click(start());
    expect(start().disabled).toBe(true);
    expect(screen.queryByText(COPY.nameHelper)).toBeNull();
  });
});

describe('Button levels (VC-1330)', () => {
  const slot = { gameId: 'G1', seatToken: 't', deck: 'french-52', finished: false };

  it('a valid unfinished slot shows Continuar partida as secondary; Empezar partida is the only primary', async () => {
    window.localStorage.setItem(SLOT_KEY, JSON.stringify(slot));
    const { container } = renderWithDeps(<NewGamePage />);
    const link = await screen.findByRole('link', { name: COPY.continueGame });
    expect(link.classList.contains('btn-secondary')).toBe(true);
    expect(link.classList.contains('btn-primary')).toBe(false);
    const primaries = [...container.querySelectorAll('.btn-primary')];
    expect(primaries).toEqual([start()]);
  });

  it('without a slot Continuar partida is absent', async () => {
    renderWithDeps(<NewGamePage />);
    await screen.findByRole('button', { name: COPY.startGame });
    expect(screen.queryByRole('link', { name: COPY.continueGame })).toBeNull();
  });
});
