// VC-1354 (FR-1301): the game page and the score sheet use the same shared container class, `/`
// uses the narrow one, and the CSS defines the 1120 px / 24 px and 16 px rules.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const APP = path.resolve(__dirname, '../../app');
const read = (file: string) => fs.readFileSync(path.join(APP, file), 'utf8');

/** The declaration block of the first rule with exactly `selector` inside `css`. */
function block(css: string, selector: string): string {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] as string).trim().endsWith(selector)) return m[2] as string;
  }
  throw new Error(`no rule for ${selector}`);
}

describe('page containers (VC-1354)', () => {
  it('the game ready view and the score sheet both use the shared .container class', () => {
    expect(read('_client/game-page.tsx')).toMatch(/className=\{`container \$\{styles\.ready\}`\}/);
    expect(read('_client/score-sheet.tsx')).toMatch(
      /className=\{`container \$\{styles\.sheet\}`\}/,
    );
  });

  it('the state panels and / use the narrow container', () => {
    expect(read('_client/game-page.tsx')).toMatch(/container-narrow/);
    expect(read('_client/new-game-page.tsx')).toMatch(/container-narrow/);
  });

  it('the CSS gives 16px padding below 1024px and 1120px / 24px from 1024px', () => {
    const css = read('globals.css');
    const base = block(css, '.container');
    expect(base).toMatch(/width:\s*100%/);
    expect(base).toMatch(/padding-inline:\s*16px/);
    expect(base).not.toMatch(/max-width/);
    const wide = /@media \(min-width: 1024px\)\s*\{\s*\.container\s*\{([^}]*)\}/.exec(css);
    expect(wide?.[1]).toMatch(/max-width:\s*1120px/);
    expect(wide?.[1]).toMatch(/padding-inline:\s*24px/);
    expect(block(css, '.container-narrow')).toMatch(/max-width:\s*480px/);
  });
});
