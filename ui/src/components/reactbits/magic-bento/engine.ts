import type { MutableRefObject } from 'react';
import { drawCardStars, resizeStarCanvases } from './particles.ts';
import {
  computeWaveReach,
  createCardState,
  finite,
  nameOf,
  REPLAY,
  replayCardAnimations,
  stepCardPhysicsAndStyles,
  stepSpotlightAndWave,
  type LightState,
  type PointerState,
  type WaveState,
} from './spotlight.ts';
import { resolveColumnCount, STAGGER } from './styles.ts';
import type { BentoEngineHandle, CardState, MagicBentoSettings } from './types.ts';

interface EngineRefs {
  root: HTMLDivElement;
  cellRefs: MutableRefObject<(HTMLDivElement | null)[]>;
  cardRefs: MutableRefObject<(HTMLElement | null)[]>;
  starRefs: MutableRefObject<(HTMLCanvasElement | null)[]>;
  settingsRef: MutableRefObject<MagicBentoSettings>;
  setCols: (cols: number) => void;
}

export function mountStaticBentoEngine({
  root,
  cellRefs,
  cardRefs,
  settingsRef,
  setCols,
}: EngineRefs): { handle: BentoEngineHandle; cleanup: () => void } {
  cellRefs.current.forEach((cell) => {
    if (!cell) return;
    cell.style.setProperty('--mb-delay', '0ms');
    cell.dataset.state = 'in';
  });

  const onKeyDownStatic = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (!(event.target instanceof Element)) return;
    const card = event.target.closest('.magic-bento__card');
    if (!(card instanceof HTMLElement) || event.target !== card || card.tagName === 'A') return;
    if (cardRefs.current.indexOf(card) < 0) return;
    event.preventDefault();
    card.click();
  };

  const updateColsStatic = () => {
    const s = settingsRef.current;
    const width = root.clientWidth;
    if (width > 0) {
      setCols(resolveColumnCount(width, s.columns, s.gap, s.minColumnWidth));
    }
  };

  const resizeObserverStatic =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateColsStatic) : null;
  resizeObserverStatic?.observe(root);
  root.addEventListener('keydown', onKeyDownStatic);

  return {
    handle: {
      sync: () => {
        cellRefs.current.forEach((cell) => {
          if (!cell) return;
          if (cell.dataset.state !== 'in') {
            cell.style.setProperty('--mb-delay', '0ms');
            cell.dataset.state = 'in';
          }
        });
      },
    },
    cleanup: () => {
      resizeObserverStatic?.disconnect();
      root.removeEventListener('keydown', onKeyDownStatic);
    },
  };
}

export function mountInteractiveBentoEngine(
  { root, cellRefs, cardRefs, starRefs, settingsRef, setCols }: EngineRefs,
  playIntro: boolean,
): { handle: BentoEngineHandle; cleanup: () => void } {
  const motion = true;
  const pointer: PointerState = { x: -1e5, y: -1e5, inside: false, down: -1 };
  const light: LightState = { x: -1e5, y: -1e5, near: 0, ready: false };
  const states: CardState[] = [];
  const wave: WaveState = { x: 0, y: 0, t: -1, duration: 1.1, reach: 800 };
  let rects: (DOMRect | null)[] = [];
  let bounds: DOMRect | null = null;
  let dirty = true;
  let raf = 0;
  let last = 0;
  let visible = true;
  let entered = !playIntro;
  let settleTimer = 0;
  let introTimer = 0;
  const lastFlow: number[] = [];

  const stateFor = (index: number): CardState => {
    if (!states[index]) {
      states[index] = createCardState();
    }
    return states[index];
  };

  const measure = () => {
    dirty = false;
    bounds = root.getBoundingClientRect();
    rects = cellRefs.current.map((cell) => (cell ? cell.getBoundingClientRect() : null));
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    resizeStarCanvases(starRefs.current, rects, ratio);
  };

  const startWave = (x: number, y: number, duration: number) => {
    if (!bounds) return;
    wave.x = x;
    wave.y = y;
    wave.t = 0;
    wave.duration = duration;
    wave.reach = computeWaveReach(x, y, bounds);
  };

  const frame = (now: number) => {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (dirty) measure();
    const s = settingsRef.current;
    const cards = cardRefs.current;
    const spot = stepSpotlightAndWave(pointer, light, wave, bounds, s.spotlightRadius, motion, dt);
    let busy = spot.busy;

    cards.forEach((card, index) => {
      const rect = rects[index];
      if (!card || !rect) return;
      const state = stateFor(index);
      const cardResult = stepCardPhysicsAndStyles(
        card,
        rect,
        state,
        index,
        s,
        pointer,
        light,
        wave,
        spot.waveRadius,
        spot.waveAlpha,
        entered,
        motion,
        dt,
        now,
        lastFlow,
      );
      if (cardResult.busy) busy = true;

      if (s.enableStars && starRefs.current[index]) {
        const starTarget = cardResult.inside && motion ? 1 : 0;
        state.stars += (starTarget - state.stars) * (1 - Math.exp(-dt / (starTarget ? 0.3 : 0.5)));
        if (state.stars < 0.004 && !starTarget) state.stars = 0;
        if (state.stars > 0 || starTarget) {
          drawCardStars(starRefs.current[index], rect, state, s, cardResult.lx, cardResult.ly, dt, now);
          state.drawn = true;
          busy = true;
        } else if (state.drawn) {
          drawCardStars(starRefs.current[index], rect, state, s, cardResult.lx, cardResult.ly, dt, now);
          state.drawn = false;
        }
      }
    });

    if (busy && visible) raf = requestAnimationFrame(frame);
  };

  const wake = () => {
    if (raf || !visible) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const cardIndex = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return -1;
    const card = target.closest('.magic-bento__card');
    return card instanceof HTMLElement ? cardRefs.current.indexOf(card) : -1;
  };

  const onPointerMove = (event: PointerEvent) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.inside = true;
    wake();
  };

  const onPointerOut = (event: PointerEvent) => {
    if (event.relatedTarget) return;
    pointer.inside = false;
    pointer.down = -1;
    wake();
  };

  const onPointerDown = (event: PointerEvent) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.inside = true;
    pointer.down = cardIndex(event.target);
    wake();
  };

  const release = () => {
    if (pointer.down < 0) return;
    pointer.down = -1;
    wake();
  };

  const activate = (index: number, x: number, y: number) => {
    const s = settingsRef.current;
    const card = cardRefs.current[index];
    if (!card) return;
    if (s.clickEffect) {
      if (dirty) measure();
      startWave(x, y, 1.1);
      replayCardAnimations(card, REPLAY, motion);
      lastFlow[index] = performance.now();
    }
    wake();
  };

  const onClick = (event: MouseEvent) => {
    const index = cardIndex(event.target);
    const card = cardRefs.current[index];
    if (!card) return;
    if (event.detail === 0) {
      const rect = card.getBoundingClientRect();
      activate(index, rect.left + rect.width / 2, rect.top + rect.height / 2);
    } else activate(index, event.clientX, event.clientY);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = cardRefs.current[cardIndex(event.target)];
    if (!card || event.target !== card || card.tagName === 'A') return;
    event.preventDefault();
    card.click();
  };

  const onScroll = () => {
    dirty = true;
    wake();
  };

  const updateCols = () => {
    const s = settingsRef.current;
    const width = root.clientWidth;
    if (width > 0) {
      setCols(resolveColumnCount(width, s.columns, s.gap, s.minColumnWidth));
    }
    dirty = true;
    wake();
  };

  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateCols) : null;
  resizeObserver?.observe(root);

  const enter = () => {
    entered = true;
    let order = 0;
    cellRefs.current.forEach((cell) => {
      if (!cell) return;
      cell.style.setProperty('--mb-delay', `${order++ * STAGGER}ms`);
      cell.dataset.state = 'in';
    });
    if (dirty) measure();
    if (settingsRef.current.clickEffect) {
      introTimer = window.setTimeout(() => {
        if (bounds) startWave(bounds.left, bounds.top, 1.7);
        wake();
      }, 260);
    }
    settleTimer = window.setTimeout(
      () => {
        cellRefs.current.forEach((cell) => cell?.style.setProperty('--mb-delay', '0ms'));
      },
      order * STAGGER + 2600,
    );
    wake();
  };

  let gate: IntersectionObserver | null = null;
  if (playIntro && typeof IntersectionObserver !== 'undefined') {
    gate = new IntersectionObserver(
      (entries, observer) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        enter();
      },
      { threshold: 0.15 },
    );
    gate.observe(root);
  } else {
    cellRefs.current.forEach((cell) => {
      if (!cell) return;
      cell.style.setProperty('--mb-delay', '0ms');
      cell.dataset.state = 'in';
    });
    for (const animation of root.getAnimations ? root.getAnimations({ subtree: true }) : []) {
      if (REPLAY.has(nameOf(animation)) && finite(animation)) animation.finish();
    }
  }

  const visibility =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          visible = entries.some((entry) => entry.isIntersecting);
          if (visible) {
            dirty = true;
            wake();
          }
        })
      : null;
  visibility?.observe(root);

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', release, { passive: true });
  window.addEventListener('pointercancel', release, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true, capture: true });
  window.addEventListener('resize', onScroll, { passive: true });
  document.addEventListener('pointerout', onPointerOut);
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKeyDown);

  return {
    handle: {
      sync: () => {
        cellRefs.current.forEach((cell) => {
          if (!cell || (!entered && playIntro)) return;
          if (cell.dataset.state !== 'in') {
            cell.style.setProperty('--mb-delay', '0ms');
            cell.dataset.state = 'in';
          }
        });
        dirty = true;
        wake();
      },
    },
    cleanup: () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      window.clearTimeout(introTimer);
      gate?.disconnect();
      visibility?.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('pointerout', onPointerOut);
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKeyDown);
    },
  };
}
