// VC-1331, VC-1352 (toggle part), and the 44 px target of the toggle options (FR-1322).
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fs from 'node:fs';
import path from 'node:path';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { ClientDepsProvider } from '@/app/_client/deps';
import { GamePage } from '@/app/_client/game-page';
import { NewGamePage } from '@/app/_client/new-game-page';
import { SLOT_KEY } from '@/app/_client/slot';
import { THEME_KEY } from '@/app/_client/theme';
import { ThemeToggle } from '@/app/_client/theme-toggle';
import { makeInProcessApi } from './support/in-process-api';
import { createStoredGame, makeDeps, renderWithDeps, resetClientState } from './support/render';

beforeEach(() => {
  resetClientState();
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

function option(name: string) {
  return screen.getByRole('button', { name });
}

describe('ThemeToggle (VC-1331)', () => {
  it('is a group named Tema with Claro, Oscuro and Sistema', () => {
    renderWithDeps(<ThemeToggle />);
    const group = screen.getByRole('group', { name: COPY.themeLabel });
    expect(group).toBeTruthy();
    expect(['Tema', 'Claro', 'Oscuro', 'Sistema']).toEqual([
      COPY.themeLabel,
      COPY.themeLight,
      COPY.themeDark,
      COPY.themeSystem,
    ]);
    expect(group.querySelectorAll('button')).toHaveLength(3);
  });

  it.each([
    ['Oscuro', 'dark'],
    ['Claro', 'light'],
    ['Sistema', 'system'],
  ] as const)(
    'clicking %s sets data-theme, stores it and marks it pressed',
    async (label, value) => {
      const user = userEvent.setup();
      renderWithDeps(<ThemeToggle />);
      await user.click(option(label));
      expect(document.documentElement.dataset.theme).toBe(value);
      expect(window.localStorage.getItem(THEME_KEY)).toBe(value);
      expect(option(label).getAttribute('aria-pressed')).toBe('true');
      for (const other of ['Claro', 'Oscuro', 'Sistema'].filter((l) => l !== label)) {
        expect(option(other).getAttribute('aria-pressed')).toBe('false');
      }
    },
  );

  it('keeps the choice applied and shows no error when the write fails', async () => {
    const user = userEvent.setup();
    const failing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;
    renderWithDeps(<ThemeToggle />, { overrides: { storage: () => failing } });
    await user.click(option('Oscuro'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(option('Oscuro').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('leaves the game slot untouched (BR-1305)', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(SLOT_KEY, 'keep');
    renderWithDeps(<ThemeToggle />);
    await user.click(option('Oscuro'));
    expect(window.localStorage.getItem(SLOT_KEY)).toBe('keep');
  });

  it('declares 44 px minimums for the options', () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, '../../app/_client/theme-toggle.module.css'),
      'utf8',
    );
    const rule = /\.option\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/min-width:\s*44px/);
    expect(rule).toMatch(/min-height:\s*44px/);
  });
});

describe('ThemeToggle first render and mount (VC-1352)', () => {
  it('server render shows Sistema pressed even when another choice is stored', () => {
    window.localStorage.setItem(THEME_KEY, 'dark');
    const deps = makeDeps(makeInProcessApi());
    const html = renderToString(
      <ClientDepsProvider value={deps}>
        <ThemeToggle />
      </ClientDepsProvider>,
    );
    expect(html).toMatch(/aria-label="Sistema"[^>]*aria-pressed="true"/);
    expect(html).not.toMatch(/aria-label="Oscuro"[^>]*aria-pressed="true"/);
  });

  it('shows the stored choice after mount', async () => {
    window.localStorage.setItem(THEME_KEY, 'dark');
    renderWithDeps(<ThemeToggle />);
    await waitFor(() => expect(option('Oscuro').getAttribute('aria-pressed')).toBe('true'));
    expect(option('Sistema').getAttribute('aria-pressed')).toBe('false');
  });
});

describe('ThemeToggle on both pages (VC-1352)', () => {
  it('is present on /', () => {
    renderWithDeps(<NewGamePage />);
    expect(screen.getByRole('group', { name: COPY.themeLabel })).toBeTruthy();
  });

  it('is present on /game/[id] and shows the stored choice', async () => {
    const api = makeInProcessApi();
    const { slot } = await createStoredGame(api);
    window.localStorage.setItem(THEME_KEY, 'light');
    renderWithDeps(<GamePage id={slot.gameId} />, { api });
    await screen.findByRole('group', { name: COPY.themeLabel });
    await waitFor(() => expect(option('Claro').getAttribute('aria-pressed')).toBe('true'));
  });
});
