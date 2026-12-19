/*
 * Source: React Bits (https://reactbits.dev/components/magic-bento)
 * Copyright (c) 2026 David Haz — MIT + Commons Clause License Condition v1.0
 */
'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../lib/useReducedMotion.ts';
import { BentoCard } from './magic-bento/BentoCard.tsx';
import { mountInteractiveBentoEngine, mountStaticBentoEngine } from './magic-bento/engine.ts';
import {
  clamp,
  INK,
  inkFor,
  MIN_CELL,
  parseRgb,
  ROOT_CLASS,
  STYLE,
  THEMES,
  vars,
} from './magic-bento/styles.ts';
import type {
  BentoEngineHandle,
  MagicBentoItem,
  MagicBentoProps,
  MagicBentoSettings,
  MagicBentoVisual,
} from './magic-bento/types.ts';

export type { MagicBentoVisual, MagicBentoItem, MagicBentoProps };

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const MagicBento = ({
  items = [],
  columns = 4,
  minColumnWidth = MIN_CELL,
  rowHeight = 200,
  gap = 12,
  radius = 20,
  theme = 'dark',
  glowColor,
  textAutoHide = true,
  enableBorderGlow = true,
  enableSpotlight = true,
  spotlightRadius = 300,
  enableStars = false,
  particleCount = 24,
  enableTilt = false,
  enableMagnetism = false,
  clickEffect = true,
  intro = true,
  disableAnimations = false,
  onItemClick,
  className = '',
  style,
}: MagicBentoProps) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const starRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const engineRef = useRef<BentoEngineHandle | null>(null);
  const [cols, setCols] = useState(Math.max(1, Math.round(columns)));
  const reducedMotion = useReducedMotion();
  const animationsDisabled = disableAnimations || reducedMotion;

  const palette = theme === 'light' ? 'light' : 'dark';
  const glow = parseRgb(glowColor) ?? INK[palette];
  const settings: MagicBentoSettings = {
    items,
    columns: Math.max(1, Math.round(columns)),
    minColumnWidth: Math.max(100, minColumnWidth),
    gap: Math.max(0, gap),
    enableBorderGlow,
    enableSpotlight,
    spotlightRadius: Math.max(40, spotlightRadius),
    enableStars,
    particleCount: clamp(Math.round(particleCount), 0, 120),
    enableTilt,
    enableMagnetism,
    clickEffect,
    intro,
    disableAnimations: animationsDisabled,
    onItemClick,
    glow,
  };
  const settingsRef = useRef(settings);

  useIsomorphicLayoutEffect(() => {
    settingsRef.current = settings;
    cellRefs.current.length = items.length;
    cardRefs.current.length = items.length;
    starRefs.current.length = items.length;
    engineRef.current?.sync();
  });

  useIsomorphicLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const motion = !animationsDisabled;
    const playIntro = motion && settingsRef.current.intro;
    if (motion) root.dataset.motion = '';
    else delete root.dataset.motion;
    if (playIntro) root.dataset.intro = '';
    else delete root.dataset.intro;

    const refs = { root, cellRefs, cardRefs, starRefs, settingsRef, setCols };
    const engine = motion ? mountInteractiveBentoEngine(refs, playIntro) : mountStaticBentoEngine(refs);
    engineRef.current = engine.handle;

    return () => {
      engine.cleanup();
      engineRef.current = null;
    };
  }, [animationsDisabled]);

  const ink = INK[palette];
  const accent = parseRgb(glowColor) ?? ink;
  const corner = Math.max(0, radius);
  const span = Math.max(1, cols);

  return (
    <div
      ref={rootRef}
      className={`${ROOT_CLASS} ${className}`.trim()}
      data-autohide={textAutoHide ? '' : undefined}
      data-motion={animationsDisabled ? undefined : ''}
      data-intro={intro && !animationsDisabled ? '' : undefined}
      style={{
        ...vars({
          ...THEMES[palette],
          '--mb-glow-rgb': glow.join(', '),
          '--mb-accent-rgb': accent.join(', '),
          '--mb-accent-ink': inkFor(accent),
          '--mb-radius': `${corner}px`,
          '--mb-inner-radius': `${Math.round(clamp(corner * 0.5, 6, 12))}px`,
          '--mb-pad': `${Math.round(clamp(corner * 0.85, 14, 20))}px`,
          '--mb-spot-size': `${Math.max(40, spotlightRadius)}px`,
          '--mb-border-size': `${Math.round(Math.max(40, spotlightRadius) * 0.75)}px`,
        }),
        gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))`,
        gridAutoRows: span === 1 ? `minmax(${rowHeight}px, auto)` : `minmax(${rowHeight}px, auto)`,
        gap: `${Math.max(0, gap)}px`,
        ...style,
      }}
    >
      <style>{STYLE}</style>
      {items.map((item, index) => (
        <BentoCard
          key={(item ?? {}).id ?? index}
          item={item}
          index={index}
          span={span}
          enableSpotlight={enableSpotlight}
          enableStars={enableStars}
          onItemClick={onItemClick}
          setCellRef={(element) => {
            cellRefs.current[index] = element;
          }}
          setCardRef={(element) => {
            cardRefs.current[index] = element;
          }}
          setStarRef={(element) => {
            starRefs.current[index] = element;
          }}
        />
      ))}
    </div>
  );
};

export default MagicBento;
