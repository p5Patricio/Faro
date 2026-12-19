/*
 * Adapted from Rosen Charts — Treemap Chart (DIV)
 * Source: https://rosencharts.com/docs/treemap
 * Reference: https://github.com/Filsommer/rosencharts/blob/main/treemap-charts/1_TreemapChart_DIV.tsx
 * Copyright (c) 2025 Filipe Sommer — MIT License
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { hierarchy, treemap, treemapSquarify, type HierarchyRectangularNode } from 'd3';
import { cn } from '../../lib/cn.ts';
import { GROUP_HEADER_PX, groupHeaderFits } from './treemapLayout.ts';

export interface TreemapLeafInput<TMeta = unknown> {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
  /** CSS color token or color-mix() expression. */
  color: string;
  /** CSS text color token matching contrast against `color`. */
  textColor?: string;
  ariaLabel: string;
  meta: TMeta;
}

export interface TreemapGroupInput<TMeta = unknown> {
  name: string;
  children: TreemapLeafInput<TMeta>[];
}

export interface TreemapChartProps<TMeta = unknown> {
  groups: TreemapGroupInput<TMeta>[];
  ariaLabel: string;
  renderTooltip: (leaf: TreemapLeafInput<TMeta>) => ReactNode;
  heightClassName?: string;
  className?: string;
}

type TreemapNodeDatum<TMeta> =
  | { name: string; children: TreemapNodeDatum<TMeta>[] }
  | (TreemapLeafInput<TMeta> & { children?: never });

function isLeafDatum<TMeta>(node: TreemapNodeDatum<TMeta>): node is TreemapLeafInput<TMeta> {
  return 'id' in node && 'value' in node;
}

const SHOW_LABEL_MIN_WIDTH_PCT = 4.2;
const SHOW_LABEL_MIN_HEIGHT_PCT = 3.8;
const SHOW_SUBLABEL_MIN_WIDTH_PCT = 5.5;
const SHOW_SUBLABEL_MIN_HEIGHT_PCT = 6.2;
// Used until the box is measured (and where there is no ResizeObserver, e.g. jsdom).
const FALLBACK_SIZE = { width: 1000, height: 600 };

export function TreemapChart<TMeta = unknown>({
  groups,
  ariaLabel,
  renderTooltip,
  heightClassName = 'h-[560px]',
  className,
}: TreemapChartProps<TMeta>) {
  const [activeTileId, setActiveTileId] = useState<string | null>(null);
  // Roving tabindex: the whole treemap is one tab stop; arrows/Home/End move inside it.
  const [rovingId, setRovingId] = useState<string | null>(null);
  const tileRefs = useRef(new Map<string, HTMLButtonElement>());
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState(FALLBACK_SIZE);

  // Pixel size of the chart: sector headers are fixed-height text, not a share of the box.
  useEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  const { groupNodes, leaves } = useMemo(() => {
    const cleanGroups = groups
      .map((group) => ({
        name: group.name,
        children: group.children.filter((item) => Number.isFinite(item.value) && item.value > 0),
      }))
      .filter((group) => group.children.length > 0);

    if (cleanGroups.length === 0) {
      return {
        groupNodes: [] as HierarchyRectangularNode<TreemapNodeDatum<TMeta>>[],
        leaves: [] as HierarchyRectangularNode<TreemapNodeDatum<TMeta>>[],
      };
    }

    const rootDatum: TreemapNodeDatum<TMeta> = {
      name: 'root',
      children: cleanGroups,
    };

    const root = hierarchy<TreemapNodeDatum<TMeta>>(rootDatum)
      .sum((datum) => (isLeafDatum(datum) ? datum.value : 0))
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    const layoutRoot = treemap<TreemapNodeDatum<TMeta>>()
      .tile(treemapSquarify)
      .size([100, 100])
      .paddingOuter((node) => (node.depth === 0 ? 0.5 : 0.3))
      .paddingTop((node) => {
        if (node.depth === 0) return 0.5;
        const fits = groupHeaderFits(((node.x1 - node.x0) * size.width) / 100, ((node.y1 - node.y0) * size.height) / 100);
        return fits ? (GROUP_HEADER_PX / size.height) * 100 : 0.3;
      })
      .paddingInner((node) => (node.depth === 0 ? 0.65 : 0.25))
      .round(false)(root);

    return {
      groupNodes: layoutRoot.children ?? [],
      leaves: layoutRoot.leaves(),
    };
  }, [groups, size]);

  if (leaves.length === 0) return null;

  const leafIds = leaves.flatMap((node) => (isLeafDatum(node.data) ? [node.data.id] : []));
  const tabStopId = rovingId !== null && leafIds.includes(rovingId) ? rovingId : leafIds[0];

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = leafIds.indexOf((event.target as HTMLElement).dataset.tileId ?? '');
    if (current < 0) return;
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = Math.min(leafIds.length - 1, current + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = Math.max(0, current - 1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = leafIds.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setRovingId(leafIds[next]);
    tileRefs.current.get(leafIds[next])?.focus();
  };

  const activeNode = activeTileId
    ? leaves.find((node) => isLeafDatum(node.data) && node.data.id === activeTileId) ?? null
    : null;

  return (
    <div
      ref={setElement}
      role="group"
      aria-label={ariaLabel}
      className={cn('relative w-full overflow-hidden rounded-xl border border-hairline/60 bg-inset', heightClassName, className)}
      onMouseLeave={() => setActiveTileId(null)}
      onKeyDown={handleKeyDown}
    >
      {groupNodes.map((groupNode) => {
        if (isLeafDatum(groupNode.data)) return null;
        const width = groupNode.x1 - groupNode.x0;
        const height = groupNode.y1 - groupNode.y0;
        if (width <= 0 || height <= 0) return null;
        const showHeader = groupHeaderFits((width * size.width) / 100, (height * size.height) / 100);

        return (
          <div
            key={groupNode.data.name}
            data-treemap-group={groupNode.data.name}
            className="pointer-events-none absolute overflow-hidden rounded-lg border border-hairline bg-surface/80"
            style={{
              left: `${groupNode.x0}%`,
              top: `${groupNode.y0}%`,
              width: `${width}%`,
              height: `${height}%`,
            }}
          >
            {showHeader ? (
              <div
                className="flex items-center px-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-secondary"
                style={{ height: GROUP_HEADER_PX }}
              >
                <span className="min-w-0 truncate">{groupNode.data.name}</span>
              </div>
            ) : null}
          </div>
        );
      })}

      {leaves.map((node) => {
        if (!isLeafDatum(node.data)) return null;
        const leaf = node.data;
        const width = node.x1 - node.x0;
        const height = node.y1 - node.y0;
        if (width <= 0 || height <= 0) return null;
        const showLabel = width >= SHOW_LABEL_MIN_WIDTH_PCT && height >= SHOW_LABEL_MIN_HEIGHT_PCT;
        const showSublabel =
          Boolean(leaf.sublabel) && width >= SHOW_SUBLABEL_MIN_WIDTH_PCT && height >= SHOW_SUBLABEL_MIN_HEIGHT_PCT;

        return (
          <button
            key={leaf.id}
            ref={(el) => {
              if (el) tileRefs.current.set(leaf.id, el);
              else tileRefs.current.delete(leaf.id);
            }}
            type="button"
            data-tile-id={leaf.id}
            tabIndex={leaf.id === tabStopId ? 0 : -1}
            aria-label={leaf.ariaLabel}
            onMouseEnter={() => setActiveTileId(leaf.id)}
            onFocus={() => {
              setActiveTileId(leaf.id);
              setRovingId(leaf.id);
            }}
            onBlur={() => setActiveTileId((current) => (current === leaf.id ? null : current))}
            className="absolute flex flex-col items-start justify-start overflow-hidden rounded-md border border-canvas/60 p-1.5 text-left transition-opacity hover:opacity-90 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-cobalt"
            style={{
              left: `${node.x0}%`,
              top: `${node.y0}%`,
              width: `${width}%`,
              height: `${height}%`,
              backgroundColor: leaf.color,
              color: leaf.textColor ?? 'var(--color-ink)',
            }}
          >
            {showLabel ? (
              <span className="max-w-full truncate text-xs font-semibold leading-tight tracking-tight">
                {leaf.label}
              </span>
            ) : null}
            {showSublabel ? (
              <span className="max-w-full truncate text-[11px] tabular-nums leading-tight opacity-85">
                {leaf.sublabel}
              </span>
            ) : null}
          </button>
        );
      })}

      {activeNode && isLeafDatum(activeNode.data) ? (
        <div
          role="tooltip"
          className={cn(
            'pointer-events-none absolute z-20 max-w-xs rounded-lg border border-hairline bg-surface-2/95 px-3 py-2 text-xs text-ink shadow-lg backdrop-blur-sm',
            activeNode.x0 > 55 ? '-translate-x-full' : 'translate-x-0',
            activeNode.y0 > 65 ? '-translate-y-full' : 'translate-y-0',
          )}
          style={{
            left: `${activeNode.x0 > 55 ? activeNode.x1 : activeNode.x0}%`,
            top: `${activeNode.y0 > 65 ? activeNode.y0 : Math.min(92, activeNode.y1)}%`,
          }}
        >
          {renderTooltip(activeNode.data)}
        </div>
      ) : null}
    </div>
  );
}
