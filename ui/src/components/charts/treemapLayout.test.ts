import { expect, it } from 'vitest';
import { groupHeaderFits } from './treemapLayout.ts';

// Real sector boxes measured on the heatmap at 1440x900 (width x height in px).
it.each([
  ['wide but short (Utilities, US)', 214, 27, true],
  ['wide but short (Consumer Discretionary, MX)', 509, 46, true],
  ['narrow and tall (Materials, US)', 47, 74, false],
  ['sliver (Real Estate, CA)', 5, 140, false],
  ['too short for header plus tiles', 300, 20, false],
])('%s box (%ipx x %ipx) shows its sector header: %s', (_name, width, height, fits) => {
  expect(groupHeaderFits(width, height)).toBe(fits);
});
