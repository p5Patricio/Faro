/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { rampWeight } from './heatmapColors.ts';

type Rgb = number[];

// Read from disk: vitest runs with `css: false`, which empties CSS imports (even `?raw`).
const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../index.css'), 'utf8');
// Dark tokens live in `@theme`, the light overrides in `:root[data-theme="light"]`.
const blocks = {
  dark: css.slice(css.indexOf('@theme {'), css.indexOf(':root {')),
  light: css.slice(css.indexOf(':root[data-theme="light"]'), css.indexOf('body {')),
};
const token = (theme: keyof typeof blocks, name: string): Rgb => {
  const hex = new RegExp(`--color-${name}:\\s*#([0-9a-f]{6})`, 'i').exec(blocks[theme])?.[1];
  if (!hex) throw new Error(`--color-${name} not found in the ${theme} theme`);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
};
const mix = (a: Rgb, b: Rgb, pctA: number) => a.map((v, i) => (v * pctA + b[i] * (100 - pctA)) / 100);
const channel = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

it.each(['dark', 'light'] as const)('keeps tile labels, and the 85% sublabel, at 4.5:1 on every ramp step (%s)', (theme) => {
  const ink = token(theme, 'ink');
  const neutral = token(theme, 'surface-2');
  for (const endpoint of ['heat-up', 'heat-down']) {
    for (let change = 0; change <= 12; change += 0.05) {
      const tile = mix(token(theme, endpoint), neutral, rampWeight(change));
      expect(Math.min(contrast(ink, tile), contrast(mix(ink, tile, 85), tile))).toBeGreaterThanOrEqual(4.5);
    }
  }
});
