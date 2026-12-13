import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { NOTE_COLORS } from '@/types/notes';

const css = readFileSync(fileURLToPath(new URL('../../src/app/globals.css', import.meta.url)), 'utf8');

/** The custom properties declared directly in the first block that opens with `selector {`. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no ${selector} block`);
  const body = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim().toLowerCase()]));
}

/** The declarations of the last rule whose selector is exactly `selector`. */
function rule(selector: string): string | undefined {
  const at = css.lastIndexOf(`\n${selector} {`);
  return at < 0 ? undefined : css.slice(at, css.indexOf('}', at));
}

/** The custom property a declaration such as `color` or `border` takes its colour from. */
function colourVar(selector: string, property: string): string | undefined {
  return new RegExp(`\\n\\s*${property}:[^;]*var\\((--[\\w-]+)\\)`).exec(rule(selector) ?? '')?.[1];
}

function luminance(hex: string): number {
  const v = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('note colours', () => {
  const themes = { light: tokens(':root'), dark: tokens(":root[data-theme='dark']") };

  for (const [theme, t] of Object.entries(themes)) {
    it(`keep text readable on every note in ${theme} mode`, () => {
      for (const c of NOTE_COLORS) {
        const bg = t[`--note-${c}`];
        expect(bg, `--note-${c}`).toMatch(/^#[0-9a-f]{6}$/);
        expect(t[`--note-${c}-edge`], `--note-${c}-edge`).toMatch(/^#[0-9a-f]{6}$/);
        expect(contrast(t['--text']!, bg!), `--text on ${c}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t['--textMuted']!, bg!), `--textMuted on ${c}`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`keep the placeholder readable on every note in ${theme} mode`, () => {
      // The note page's own rule wins; otherwise the editor's general one applies.
      const token = colourVar(".note-sheet .notes-editor[data-empty='true']::before", 'color') ?? colourVar(".notes-editor[data-empty='true']::before", 'color');
      for (const c of NOTE_COLORS) expect(contrast(t[token!]!, t[`--note-${c}`]!), `${token} on ${c}`).toBeGreaterThanOrEqual(4.5);
    });

    it(`keep the title placeholder readable on every note in ${theme} mode`, () => {
      const token = colourVar('.note-title-input::placeholder', 'color');
      expect(token, '.note-title-input::placeholder colour').toBeDefined();
      for (const c of NOTE_COLORS) expect(contrast(t[token!]!, t[`--note-${c}`]!), `${token} on ${c}`).toBeGreaterThanOrEqual(4.5);
    });

    it(`keep links readable on every note in ${theme} mode`, () => {
      const token = colourVar('.note-link', 'color');
      expect(token, '.note-link colour').toBeDefined();
      for (const c of NOTE_COLORS) expect(contrast(t[token!]!, t[`--note-${c}`]!), `${token} on ${c}`).toBeGreaterThanOrEqual(4.5);
    });

    it(`give unselected swatches a 3:1 ring on every note in ${theme} mode`, () => {
      const token = colourVar('.note-swatch::before', 'border');
      // A ring in a swatch's own edge shade sits on every sheet colour; any other token is one colour.
      const rings = token === '--paper-edge' ? NOTE_COLORS.map((c) => t[`--note-${c}-edge`]!) : [t[token!]!];
      for (const ring of rings) for (const c of NOTE_COLORS) expect(contrast(ring, t[`--note-${c}`]!), `${token} ring ${ring} on ${c}`).toBeGreaterThanOrEqual(3);
    });

    it(`never reuse gold or a status colour in ${theme} mode`, () => {
      const reserved = ['--gold', '--warningSoft', '--dangerSoft', '--successSoft', '--warning', '--danger', '--success'].map((k) => t[k]);
      for (const c of NOTE_COLORS) {
        expect(reserved).not.toContain(t[`--note-${c}`]);
        expect(reserved).not.toContain(t[`--note-${c}-edge`]);
      }
    });
  }
});
