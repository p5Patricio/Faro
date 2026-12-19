import { clamp, MAGNET, TILT } from './styles.ts';
import type { CardState, MagicBentoSettings, Spring } from './types.ts';

export const REPLAY = new Set([
  'magic-bento-draw',
  'magic-bento-fade',
  'magic-bento-grow',
  'magic-bento-pop',
  'magic-bento-select',
  'magic-bento-wait',
  'magic-bento-run',
  'magic-bento-check',
  'magic-bento-rail',
  'magic-bento-switch-track',
  'magic-bento-switch-knob',
]);

export const FLOW = new Set([
  'magic-bento-wait',
  'magic-bento-run',
  'magic-bento-check',
  'magic-bento-rail',
  'magic-bento-fade',
]);

export const finite = (animation: Animation) => {
  const timing = animation.effect?.getTiming?.();
  return timing ? timing.iterations !== Infinity : false;
};

export const nameOf = (animation: Animation) => (animation as CSSAnimation).animationName || '';

export function createCardState(): CardState {
  return {
    hot: 0,
    rx: 0,
    ry: 0,
    tx: 0,
    ty: 0,
    vrx: 0,
    vry: 0,
    vtx: 0,
    vty: 0,
    press: 1,
    vpress: 0,
    stars: 0,
    particles: null,
    active: false,
    written: {},
  };
}

export function writeStyleProp(element: HTMLElement, state: CardState, name: string, value: string) {
  if (state.written[name] === value) return;
  state.written[name] = value;
  element.style.setProperty(name, value);
}

export function replayCardAnimations(card: HTMLElement, filter: Set<string>, motion: boolean) {
  if (!motion || !card.getAnimations) return;
  for (const animation of card.getAnimations({ subtree: true })) {
    if (!filter.has(nameOf(animation)) || !finite(animation)) continue;
    const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
    if (target instanceof Element && target.classList.contains('magic-bento__cursor')) continue;
    animation.currentTime = 0;
    animation.play();
  }
}

export function computeWaveReach(x: number, y: number, bounds: DOMRect): number {
  return (
    Math.max(
      Math.hypot(x - bounds.left, y - bounds.top),
      Math.hypot(x - bounds.right, y - bounds.top),
      Math.hypot(x - bounds.left, y - bounds.bottom),
      Math.hypot(x - bounds.right, y - bounds.bottom),
    ) + 140
  );
}

export interface PointerState {
  x: number;
  y: number;
  inside: boolean;
  down: number;
}

export interface LightState {
  x: number;
  y: number;
  near: number;
  ready: boolean;
}

export interface WaveState {
  x: number;
  y: number;
  t: number;
  duration: number;
  reach: number;
}

export function stepSpotlightAndWave(
  pointer: PointerState,
  light: LightState,
  wave: WaveState,
  bounds: DOMRect | null,
  spotlightRadius: number,
  motion: boolean,
  dt: number,
): { waveRadius: number; waveAlpha: number; busy: boolean } {
  let busy = false;
  const margin = spotlightRadius * 0.5;
  const near =
    pointer.inside &&
    bounds &&
    pointer.x > bounds.left - margin &&
    pointer.x < bounds.right + margin &&
    pointer.y > bounds.top - margin &&
    pointer.y < bounds.bottom + margin
      ? 1
      : 0;
  if (!light.ready && near) {
    light.x = pointer.x;
    light.y = pointer.y;
    light.ready = true;
  }
  const follow = motion ? 1 - Math.exp(-dt / 0.05) : 1;
  light.x += (pointer.x - light.x) * follow;
  light.y += (pointer.y - light.y) * follow;
  const fade = motion ? 1 - Math.exp(-dt / (near > light.near ? 0.12 : 0.4)) : 1;
  light.near += (near - light.near) * fade;
  if (Math.abs(near - light.near) < 0.002) light.near = near;
  else busy = true;
  if (motion && Math.abs(pointer.x - light.x) + Math.abs(pointer.y - light.y) > 0.3) busy = true;

  let waveRadius = 0;
  let waveAlpha = 0;
  if (wave.t >= 0) {
    wave.t += dt;
    const progress = Math.min(1, wave.t / wave.duration);
    waveRadius = wave.reach * (1 - Math.pow(1 - progress, 2.2));
    waveAlpha = Math.pow(1 - progress, 1.3);
    if (progress >= 1) {
      wave.t = -1;
      waveAlpha = 0;
    } else busy = true;
  }

  return { waveRadius, waveAlpha, busy };
}

export function stepCardPhysicsAndStyles(
  card: HTMLElement,
  rect: DOMRect,
  state: CardState,
  index: number,
  settings: MagicBentoSettings,
  pointer: PointerState,
  light: LightState,
  wave: WaveState,
  waveRadius: number,
  waveAlpha: number,
  entered: boolean,
  motion: boolean,
  dt: number,
  now: number,
  lastFlow: number[],
): { busy: boolean; lx: number; ly: number; inside: boolean } {
  let busy = false;
  const lx = light.x - rect.left;
  const ly = light.y - rect.top;
  const px = pointer.x - rect.left;
  const py = pointer.y - rect.top;
  const inside = pointer.inside && entered && px >= 0 && py >= 0 && px <= rect.width && py <= rect.height;

  if (inside !== state.active) {
    state.active = inside;
    if (inside) {
      card.dataset.active = '';
      if (now - (lastFlow[index] || -1e9) > 3200 && card.querySelector('.magic-bento__steps')) {
        lastFlow[index] = now;
        replayCardAnimations(card, FLOW, motion);
      }
    } else delete card.dataset.active;
  }

  const hotTarget = inside && settings.enableSpotlight ? 1 : 0;
  state.hot += (hotTarget - state.hot) * (motion ? 1 - Math.exp(-dt / (hotTarget > state.hot ? 0.14 : 0.32)) : 1);
  if (Math.abs(hotTarget - state.hot) < 0.002) state.hot = hotTarget;
  else busy = true;

  const u = clamp(px / Math.max(1, rect.width), 0, 1) - 0.5;
  const v = clamp(py / Math.max(1, rect.height), 0, 1) - 0.5;
  const tilt = inside && settings.enableTilt && motion;
  const magnet = inside && settings.enableMagnetism && motion;
  const targets = [
    tilt ? -v * 2 * TILT : 0,
    tilt ? u * 2 * TILT : 0,
    magnet ? u * 2 * MAGNET : 0,
    magnet ? v * 2 * MAGNET : 0,
  ];
  const keys: Spring[] = [
    ['rx', 'vrx'],
    ['ry', 'vry'],
    ['tx', 'vtx'],
    ['ty', 'vty'],
  ];
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  keys.forEach(([key, velocity], k) => {
    for (let step = 0; step < steps; step++) {
      state[velocity] += (170 * (targets[k] - state[key]) - 20 * state[velocity]) * h;
      state[key] += state[velocity] * h;
    }
    if (Math.abs(targets[k] - state[key]) < 0.002 && Math.abs(state[velocity]) < 0.01) {
      state[key] = targets[k];
      state[velocity] = 0;
    } else busy = true;
  });
  const pressTarget = pointer.down === index && settings.clickEffect && motion ? 0.985 : 1;
  for (let step = 0; step < steps; step++) {
    state.vpress += (420 * (pressTarget - state.press) - 28 * state.vpress) * h;
    state.press += state.vpress * h;
  }
  if (Math.abs(pressTarget - state.press) < 0.0002 && Math.abs(state.vpress) < 0.001) {
    state.press = pressTarget;
    state.vpress = 0;
  } else busy = true;

  writeStyleProp(card, state, '--mb-x', `${lx.toFixed(1)}px`);
  writeStyleProp(card, state, '--mb-y', `${ly.toFixed(1)}px`);
  writeStyleProp(card, state, '--mb-near', (settings.enableBorderGlow ? light.near : 0).toFixed(3));
  writeStyleProp(card, state, '--mb-hot', state.hot.toFixed(3));
  writeStyleProp(card, state, '--mb-rx', `${state.rx.toFixed(3)}deg`);
  writeStyleProp(card, state, '--mb-ry', `${state.ry.toFixed(3)}deg`);
  writeStyleProp(card, state, '--mb-tx', `${state.tx.toFixed(2)}px`);
  writeStyleProp(card, state, '--mb-ty', `${state.ty.toFixed(2)}px`);
  writeStyleProp(card, state, '--mb-press', state.press.toFixed(4));
  writeStyleProp(card, state, '--mb-wx', `${(wave.x - rect.left).toFixed(1)}px`);
  writeStyleProp(card, state, '--mb-wy', `${(wave.y - rect.top).toFixed(1)}px`);
  writeStyleProp(card, state, '--mb-wr', `${waveRadius.toFixed(1)}px`);
  writeStyleProp(card, state, '--mb-wa', waveAlpha.toFixed(3));

  return { busy, lx, ly, inside };
}
