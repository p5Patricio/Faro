import type { CSSProperties } from 'react';

export const THEMES: Record<'dark' | 'light', Record<string, string | number>> = {
  dark: {
    '--mb-surface': 'color-mix(in srgb, var(--color-surface) 92%, transparent)',
    '--mb-edge': 'color-mix(in srgb, var(--color-hairline) 72%, transparent)',
    '--mb-highlight': 'rgba(255, 255, 255, 0.05)',
    '--mb-shadow': '0 14px 32px -24px rgba(0, 0, 0, 0.72), 0 4px 12px -10px rgba(0, 0, 0, 0.45)',
    '--mb-tile': 'var(--color-surface-2)',
    '--mb-tile-edge': 'color-mix(in srgb, var(--color-hairline) 70%, transparent)',
    '--mb-tile-highlight': 'rgba(255, 255, 255, 0.08)',
    '--mb-tile-shadow': '0 4px 10px -4px rgba(0, 0, 0, 0.5)',
    '--mb-well': 'color-mix(in srgb, var(--color-inset) 75%, transparent)',
    '--mb-well-edge': 'color-mix(in srgb, var(--color-hairline) 55%, transparent)',
    '--mb-ink': 'var(--color-ink)',
    '--mb-muted': 'var(--color-ink-secondary)',
    '--mb-faint': 'var(--color-ink-muted)',
    '--mb-line': 'color-mix(in srgb, var(--color-hairline) 60%, transparent)',
    '--mb-secondary': 'var(--color-ink-secondary)',
    '--mb-secondary-ink': 'var(--color-canvas)',
    '--mb-cursor-stroke': 'var(--color-canvas)',
    '--mb-ring': 'var(--color-surface)',
    '--mb-focus': 'var(--color-cobalt)',
    '--mb-glow-alpha': 0.55,
    '--mb-spot-alpha': 0.05,
  },
  light: {
    '--mb-surface': 'color-mix(in srgb, var(--color-surface) 92%, transparent)',
    '--mb-edge': 'color-mix(in srgb, var(--color-hairline) 80%, transparent)',
    '--mb-highlight': 'rgba(255, 255, 255, 0.9)',
    '--mb-shadow': '0 16px 32px -26px rgba(15, 23, 42, 0.2), 0 4px 12px -10px rgba(15, 23, 42, 0.1)',
    '--mb-tile': 'var(--color-surface-2)',
    '--mb-tile-edge': 'color-mix(in srgb, var(--color-hairline) 80%, transparent)',
    '--mb-tile-highlight': 'rgba(255, 255, 255, 1)',
    '--mb-tile-shadow': '0 4px 10px -5px rgba(15, 23, 42, 0.14)',
    '--mb-well': 'color-mix(in srgb, var(--color-inset) 65%, transparent)',
    '--mb-well-edge': 'color-mix(in srgb, var(--color-hairline) 65%, transparent)',
    '--mb-ink': 'var(--color-ink)',
    '--mb-muted': 'var(--color-ink-secondary)',
    '--mb-faint': 'var(--color-ink-muted)',
    '--mb-line': 'color-mix(in srgb, var(--color-hairline) 70%, transparent)',
    '--mb-secondary': 'var(--color-ink-secondary)',
    '--mb-secondary-ink': 'var(--color-surface)',
    '--mb-cursor-stroke': 'var(--color-surface)',
    '--mb-ring': 'var(--color-surface)',
    '--mb-focus': 'var(--color-cobalt)',
    '--mb-glow-alpha': 0.4,
    '--mb-spot-alpha': 0.03,
  },
};

export const INK: Record<'dark' | 'light', number[]> = { dark: [68, 114, 230], light: [36, 83, 204] };
export const MIN_CELL = 150;
export const MIN_PAIR = 180;
export const STAGGER = 60;
export const TILT = 6;
export const MAGNET = 6;

export const ROOT_CLASS =
  'magic-bento relative box-border grid w-full [grid-auto-flow:row_dense] text-[color:var(--mb-ink)] [-webkit-tap-highlight-color:transparent]';
export const CELL_CLASS = 'magic-bento__cell relative min-h-0 min-w-0 [--mb-delay:0ms]';
export const CARD_CLASS =
  'magic-bento__card relative box-border isolate flex h-full w-full select-none flex-col overflow-hidden rounded-[var(--mb-radius)] bg-surface/90 backdrop-blur-sm text-[color:var(--mb-ink)] no-underline outline-none [background:var(--mb-surface)] [box-shadow:var(--mb-shadow)] [transform:perspective(900px)_translate3d(var(--mb-tx,0px),var(--mb-ty,0px),0)_rotateX(var(--mb-rx,0deg))_rotateY(var(--mb-ry,0deg))_scale(var(--mb-press,1))] data-[clickable]:cursor-pointer focus-visible:[box-shadow:var(--mb-shadow),0_0_0_2px_var(--mb-focus)]';
export const IMAGE_CLASS = 'pointer-events-none absolute inset-0 z-0 h-full w-full object-cover';
export const SCRIM_CLASS = 'pointer-events-none absolute inset-0 z-0';
export const LIGHT_CLASS = 'pointer-events-none absolute inset-0 z-[1] rounded-[inherit]';
export const STARS_CLASS = 'pointer-events-none absolute inset-0 z-[1] block h-full w-full';
export const RIM_CLASS =
  'pointer-events-none absolute inset-0 z-[3] rounded-[inherit] [box-shadow:inset_0_0_0_1px_var(--mb-edge),inset_0_1px_0_var(--mb-highlight)]';
export const BORDER_CLASS = 'pointer-events-none absolute inset-0 z-[4] box-border rounded-[inherit] p-px';
export const CONTENT_CLASS = 'relative z-[2] box-border flex min-h-0 flex-1 flex-col gap-2.5 p-[var(--mb-pad)]';
export const HEADER_CLASS =
  'flex min-w-0 items-center gap-2 text-[12px] leading-4 font-medium text-[color:var(--mb-muted)] [[data-image]_&]:text-[rgba(244,244,245,0.72)]';
export const ICON_CLASS =
  'grid h-4 w-4 flex-none place-items-center text-[color:var(--mb-ink)] [[data-image]_&]:text-[#f4f4f5]';
export const LABEL_CLASS = 'overflow-hidden text-ellipsis whitespace-nowrap';
export const VISUAL_CLASS = 'relative flex min-h-0 flex-1 flex-col justify-center [container-type:size]';
export const TEXT_CLASS = 'mt-auto flex flex-col gap-1';
export const TITLE_CLASS =
  'm-0 text-[15px] leading-5 font-semibold tracking-[-0.01em] text-[color:var(--mb-ink)] [[data-image]_&]:text-[#f4f4f5] [[data-autohide]_&]:line-clamp-1';
export const DESCRIPTION_CLASS =
  'm-0 text-[13px] leading-[1.45] text-[color:var(--mb-muted)] [[data-image]_&]:text-[rgba(244,244,245,0.72)] [[data-autohide]_&]:line-clamp-2';

export const SCRIM_STYLE: CSSProperties = {
  background:
    'linear-gradient(to top, rgba(10, 9, 13, 0.82) 0%, rgba(10, 9, 13, 0.7) 14%, rgba(10, 9, 13, 0.46) 30%, rgba(10, 9, 13, 0.2) 46%, rgba(10, 9, 13, 0.05) 60%, rgba(10, 9, 13, 0) 72%)',
};

const FALLOFF = [1, 0.973, 0.837, 0.593, 0.317, 0.104, 0.009];

const glowStops = (alpha: string, weight: string) =>
  `${FALLOFF.map(
    (fall, index) => `rgba(var(--mb-glow-rgb), calc(var(${alpha}) * var(${weight}, 0) * ${fall})) ${index * 15}%`,
  ).join(', ')}, rgba(var(--mb-glow-rgb), 0) 100%`;

export const LIGHT_STYLE: CSSProperties = {
  background: `radial-gradient(var(--mb-spot-size) circle at var(--mb-x, -999px) var(--mb-y, -999px), ${glowStops('--mb-spot-alpha', '--mb-hot')})`,
};

const WAVE: [string, string][] = [
  ['0', '110px'],
  ['0.1', '80px'],
  ['0.32', '52px'],
  ['0.68', '28px'],
  ['0.94', '10px'],
  ['1', '3px'],
];

export const BORDER_STYLE: CSSProperties = {
  background: `radial-gradient(var(--mb-border-size) circle at var(--mb-x, -999px) var(--mb-y, -999px), ${glowStops('--mb-glow-alpha', '--mb-near')}), radial-gradient(circle at var(--mb-wx, -999px) var(--mb-wy, -999px), ${WAVE.map(
    ([alpha, offset]) =>
      `rgba(var(--mb-glow-rgb), calc(var(--mb-glow-alpha) * var(--mb-wa, 0) * ${alpha})) calc(var(--mb-wr, 0px) - ${offset})`,
  ).join(', ')}, rgba(var(--mb-glow-rgb), 0) var(--mb-wr, 0px))`,
  WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
  WebkitMaskComposite: 'xor',
  mask: 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)',
};

export const STYLE = `
.magic-bento{--mb-spring:cubic-bezier(0.34, 1.4, 0.64, 1)}
@supports (transition-timing-function: linear(0,1)){.magic-bento{--mb-spring: linear( 0,0.0603,0.2033,0.3821,0.5633,0.7258,0.8584,0.9574,1.0242,1.0634,1.0809,1.0828,1.0747,1.0613,1.046,1.0313,1.0186,1.0085,1.0012,0.9965,0.994,0.9931,0.9933,0.9941,0.9953,0.9966,0.9978,0.9988,1 )}}
.magic-bento[data-intro] .magic-bento__cell{opacity: 0;transform: translate3d(0,16px,0) scale(0.97)}
.magic-bento[data-intro] .magic-bento__cell[data-state='in']{opacity: 1;transform: none;transition: opacity 420ms cubic-bezier(0.22,1,0.36,1) var(--mb-delay),transform 760ms var(--mb-spring) var(--mb-delay)}
@container (max-height: 78px){.magic-bento__setting ~ .magic-bento__setting{display: none}}
@container (max-height: 60px){.magic-bento__hub{display: none}}
@container (max-height: 38px){.magic-bento__shield,.magic-bento__chart,.magic-bento__bars{visibility: hidden}}
.magic-bento__switch{position: relative;width: 26px;height: 16px;flex: none;margin-left: auto;border-radius: 8px;background: rgb(var(--mb-accent-rgb));transition: background-color 220ms ease}
.magic-bento__switch::after{content: '';position: absolute;top: 2px;left: 2px;width: 12px;height: 12px;border-radius: 50%;background: var(--mb-accent-ink);box-shadow: 0 1px 2px rgba(0,0,0,0.3);transform: translateX(10px);transition: transform 320ms var(--mb-spring)}
.magic-bento__switch[data-off]{background: var(--mb-line)}
.magic-bento__switch[data-off]::after{background: var(--mb-ink);transform: none}
.magic-bento[data-motion] .magic-bento__chart-line{stroke-dasharray: 1;animation: magic-bento-draw 1100ms cubic-bezier(0.65,0,0.35,1) calc(var(--mb-delay) + 220ms) both paused}
.magic-bento[data-motion] .magic-bento__chart-area{animation: magic-bento-fade 700ms ease calc(var(--mb-delay) + 700ms) both paused}
.magic-bento[data-motion] .magic-bento__bar{animation: magic-bento-grow 760ms var(--mb-spring) calc(var(--mb-delay) + 200ms + var(--i) * 55ms) both paused}
.magic-bento[data-motion] .magic-bento__cursor{animation: magic-bento-pop 420ms var(--mb-spring) calc(var(--mb-delay) + 600ms + var(--i) * 160ms) both paused,var(--path) 9s ease-in-out calc(var(--i) * -3s) infinite paused}
.magic-bento[data-motion] .magic-bento__selection{animation: magic-bento-select 900ms cubic-bezier(0.65,0,0.35,1) calc(var(--mb-delay) + 760ms) both paused}
.magic-bento[data-motion] .magic-bento__caret{animation: magic-bento-blink 1.1s steps(1) infinite paused}
.magic-bento[data-motion] .magic-bento__pending{animation: magic-bento-wait 1ms linear calc(var(--mb-delay) + 360ms + var(--i) * 520ms) both paused}
.magic-bento[data-motion] .magic-bento__spinner{animation: magic-bento-run 520ms linear calc(var(--mb-delay) + 360ms + var(--i) * 520ms) both paused,magic-bento-spin 700ms linear infinite paused}
.magic-bento[data-motion] .magic-bento__done{animation: magic-bento-check 420ms var(--mb-spring) calc(var(--mb-delay) + 880ms + var(--i) * 520ms) both paused}
.magic-bento[data-motion] .magic-bento__step-time{animation: magic-bento-fade 300ms ease calc(var(--mb-delay) + 880ms + var(--i) * 520ms) both paused}
.magic-bento[data-motion] .magic-bento__rail-fill{animation: magic-bento-rail calc(var(--n) * 520ms) linear calc(var(--mb-delay) + 360ms) both paused}
.magic-bento[data-motion] .magic-bento__hub-node{animation: magic-bento-pop 520ms var(--mb-spring) calc(var(--mb-delay) + 200ms + var(--i) * 70ms) both paused}
.magic-bento[data-motion] .magic-bento__hub-links line{stroke-dasharray: 1;animation: magic-bento-draw 700ms cubic-bezier(0.65,0,0.35,1) calc(var(--mb-delay) + 360ms) both paused}
.magic-bento[data-motion] .magic-bento__card[data-active] .magic-bento__packet{animation: magic-bento-packet 1.8s cubic-bezier(0.45,0,0.55,1) calc(var(--i) * 0.45s) infinite}
.magic-bento[data-motion] .magic-bento__switch{animation: magic-bento-switch-track 420ms ease calc(var(--mb-delay) + 520ms + var(--i) * 200ms) both paused}
.magic-bento[data-motion] .magic-bento__switch::after{animation: magic-bento-switch-knob 520ms var(--mb-spring) calc(var(--mb-delay) + 520ms + var(--i) * 200ms) both paused}
.magic-bento[data-motion] .magic-bento__switch[data-off],.magic-bento[data-motion] .magic-bento__switch[data-off]::after{animation: none}
.magic-bento[data-motion] .magic-bento__cell[data-state='in'] :is( .magic-bento__chart-line,.magic-bento__chart-area,.magic-bento__bar,.magic-bento__selection,.magic-bento__pending,.magic-bento__spinner,.magic-bento__done,.magic-bento__step-time,.magic-bento__rail-fill,.magic-bento__hub-node,.magic-bento__hub-links line,.magic-bento__switch ){animation-play-state: running}
.magic-bento[data-motion] .magic-bento__cell[data-state='in'] .magic-bento__switch::after{animation-play-state: running}
.magic-bento[data-motion] .magic-bento__cell[data-state='in'] .magic-bento__cursor{animation-play-state: running,paused}
.magic-bento[data-motion] .magic-bento__cell[data-state='in'] .magic-bento__card[data-active] .magic-bento__cursor{animation-play-state: running,running}
.magic-bento[data-motion] .magic-bento__card[data-active] .magic-bento__caret{animation-play-state: running}
.magic-bento[data-motion] .magic-bento__cell[data-state='in'] .magic-bento__spinner{animation-play-state: running,running}
@keyframes magic-bento-draw{from{stroke-dashoffset: 1}to{stroke-dashoffset: 0}}
@keyframes magic-bento-fade{from{opacity: 0}to{opacity: 1}}
@keyframes magic-bento-grow{from{transform: scaleY(0)}to{transform: scaleY(1)}}
@keyframes magic-bento-pop{from{opacity: 0;scale: 0.6}to{opacity: 1;scale: 1}}
@keyframes magic-bento-select{from{clip-path: inset(0 100% 0 0)}to{clip-path: inset(0 0 0 0)}}
@keyframes magic-bento-blink{0%{opacity: 1}50%{opacity: 0}}
@keyframes magic-bento-wait{from{opacity: 1}to{opacity: 0}}
@keyframes magic-bento-run{0%{opacity: 0}1%,92%{opacity: 1}100%{opacity: 0}}
@keyframes magic-bento-spin{to{rotate: 360deg}}
@keyframes magic-bento-check{from{opacity: 0;scale: 0.4}to{opacity: 1;scale: 1}}
@keyframes magic-bento-rail{from{transform: scaleY(0)}to{transform: scaleY(1)}}
@keyframes magic-bento-packet{0%{top: var(--y);left: var(--x);opacity: 0}15%{opacity: 1}80%{opacity: 1}100%{top: 50%;left: 50%;opacity: 0}}
@keyframes magic-bento-switch-track{from{background-color: var(--mb-line)}to{background-color: rgb(var(--mb-accent-rgb))}}
@keyframes magic-bento-switch-knob{from{background: var(--mb-ink);transform: none}to{background: var(--mb-accent-ink);transform: translateX(10px)}}
@keyframes magic-bento-path-a{0%,100%{translate: 0 0}30%{translate: 46px -18px}62%{translate: 12px 26px}}
@keyframes magic-bento-path-b{0%,100%{translate: 0 0}35%{translate: -40px 14px}70%{translate: -8px -22px}}
`;

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const vars = (values: Record<string, string | number>) => values as CSSProperties;

export const parseRgb = (value?: string | null): number[] | null => {
  if (!value) return null;
  const text = String(value).trim();
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (hex) {
    const full = hex[1].length === 3 ? hex[1].replace(/./g, (digit) => digit + digit) : hex[1];
    return [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16));
  }
  const numbers = text.match(/[\d.]+/g);
  if (numbers && numbers.length >= 3 && /^(rgba?\(|[\d.\s,]+$)/i.test(text)) {
    return numbers.slice(0, 3).map((channel) => clamp(Math.round(parseFloat(channel)), 0, 255));
  }
  return null;
};

export const inkFor = (rgb: number[]) => {
  const [r, g, b] = rgb.map((channel) => channel / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#121016' : '#ffffff';
};

export function resolveColumnCount(width: number, columns: number, gap: number, minColumnWidth: number): number {
  const cell = (count: number) => (width - gap * (count - 1)) / count;
  if (cell(columns) >= minColumnWidth) return columns;
  if (columns > 3 && cell(3) >= minColumnWidth) return 3;
  if (columns >= 2 && cell(2) >= Math.min(minColumnWidth, MIN_PAIR)) return 2;
  return 1;
}

export function isPresetVisual(value: string): boolean {
  return value === 'collaboration' || value === 'automation' || value === 'integration' || value === 'security';
}
