// VC-1351: the layout's inline script and suppressHydrationWarning on <html>.
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/font/local', () => ({
  default: () => ({ variable: 'font-var', className: 'font-class' }),
}));
vi.mock('../../app/globals.css', () => ({}));

import RootLayout from '@/app/layout';

function find(node: ReactNode, type: string): ReactElement<Record<string, unknown>>[] {
  const out: ReactElement<Record<string, unknown>>[] = [];
  const walk = (n: ReactNode) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!isValidElement(n)) return;
    const el = n as ReactElement<Record<string, unknown>>;
    if (el.type === type) out.push(el);
    walk(el.props.children as ReactNode);
  };
  walk(node);
  return out;
}

const tree = RootLayout({ children: createElement('div') });
const html = find(tree, 'html')[0] as ReactElement<Record<string, unknown>>;
const script = find(tree, 'script')[0] as ReactElement<{
  dangerouslySetInnerHTML: { __html: string };
}>;
const source = script.props.dangerouslySetInnerHTML.__html;

function run(storage: () => unknown) {
  document.documentElement.removeAttribute('data-theme');
  new Function('window', 'document', source)(
    {
      get localStorage() {
        return storage();
      },
    },
    document,
  );
}

afterEach(() => document.documentElement.removeAttribute('data-theme'));

describe('layout theme script (VC-1351)', () => {
  it('renders <html suppressHydrationWarning> and one inline script reading the theme key in try/catch', () => {
    expect(html.props.suppressHydrationWarning).toBe(true);
    expect(source).toContain('la-podrida:theme');
    expect(source).toMatch(/^try\{/);
    expect(source).toMatch(/catch\(/);
  });

  it('sets data-theme from a stored dark or light choice', () => {
    run(() => ({ getItem: () => 'dark' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    run(() => ({ getItem: () => 'light' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('leaves data-theme unset for system, invalid, missing values or a throwing localStorage', () => {
    for (const v of ['system', 'blue', '', null]) {
      run(() => ({ getItem: () => v }));
      expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    }
    run(() => {
      throw new Error('denied');
    });
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    run(() => ({
      getItem: () => {
        throw new Error('denied');
      },
    }));
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });
});
