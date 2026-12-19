import type { MouseEvent as ReactMouseEvent } from 'react';
import {
  BORDER_CLASS,
  BORDER_STYLE,
  CARD_CLASS,
  CELL_CLASS,
  CONTENT_CLASS,
  DESCRIPTION_CLASS,
  HEADER_CLASS,
  ICON_CLASS,
  IMAGE_CLASS,
  isPresetVisual,
  LABEL_CLASS,
  LIGHT_CLASS,
  LIGHT_STYLE,
  RIM_CLASS,
  SCRIM_CLASS,
  SCRIM_STYLE,
  STARS_CLASS,
  TEXT_CLASS,
  TITLE_CLASS,
  VISUAL_CLASS,
} from './styles.ts';
import type { MagicBentoItem } from './types.ts';
import { MagicBentoVisualContent } from './visuals.tsx';

export function BentoCard({
  item,
  index,
  span,
  enableSpotlight,
  enableStars,
  onItemClick,
  setCellRef,
  setCardRef,
  setStarRef,
}: {
  item: MagicBentoItem;
  index: number;
  span: number;
  enableSpotlight: boolean;
  enableStars: boolean;
  onItemClick?: (item: MagicBentoItem, index: number) => void;
  setCellRef: (element: HTMLDivElement | null) => void;
  setCardRef: (element: HTMLElement | null) => void;
  setStarRef: (element: HTMLCanvasElement | null) => void;
}) {
  const entry: MagicBentoItem = item ?? {};
  const hasVisual = typeof entry.visual === 'string' ? isPresetVisual(entry.visual) : Boolean(entry.visual);
  const clickable = Boolean(entry.href || entry.onClick || onItemClick);
  const handleClick = (event: ReactMouseEvent<HTMLElement>) => {
    entry.onClick?.(event);
    onItemClick?.(entry, index);
  };
  const cardProps = {
    ref: setCardRef,
    className: CARD_CLASS,
    'data-clickable': clickable ? '' : undefined,
    'data-image': entry.image ? '' : undefined,
    onClick: clickable ? handleClick : undefined,
  };
  const body = (
    <>
      {entry.image && <img className={IMAGE_CLASS} src={entry.image} alt="" draggable={false} />}
      {entry.image && <span className={SCRIM_CLASS} style={SCRIM_STYLE} />}
      {enableSpotlight && <span className={LIGHT_CLASS} style={LIGHT_STYLE} />}
      {enableStars && (
        <canvas
          ref={setStarRef}
          className={STARS_CLASS}
          aria-hidden="true"
        />
      )}
      <div className={CONTENT_CLASS}>
        {entry.content ?? (
          <>
            {(entry.icon || entry.label) && (
              <div className={HEADER_CLASS}>
                {entry.icon && <span className={ICON_CLASS}>{entry.icon}</span>}
                {entry.label && <span className={LABEL_CLASS}>{entry.label}</span>}
              </div>
            )}
            {hasVisual && (
              <div className={VISUAL_CLASS} aria-hidden="true">
                <MagicBentoVisualContent visual={entry.visual} />
              </div>
            )}
            {(entry.title || entry.description) && (
              <div className={TEXT_CLASS}>
                {entry.title && <h3 className={TITLE_CLASS}>{entry.title}</h3>}
                {entry.description && <p className={DESCRIPTION_CLASS}>{entry.description}</p>}
              </div>
            )}
          </>
        )}
      </div>
      <span className={RIM_CLASS} />
      <span className={BORDER_CLASS} style={BORDER_STYLE} />
    </>
  );

  return (
    <div
      ref={setCellRef}
      className={CELL_CLASS}
      style={{
        gridColumn: `span ${Math.min(span, Math.max(1, Math.round(entry.colSpan ?? 1)))}`,
        gridRow: `span ${Math.max(1, Math.round(entry.rowSpan ?? 1))}`,
      }}
    >
      {entry.href ? (
        <a {...cardProps} href={entry.href} target={entry.target} rel={entry.rel}>
          {body}
        </a>
      ) : (
        <div
          {...cardProps}
          role={clickable ? 'button' : undefined}
          tabIndex={clickable ? 0 : undefined}
          aria-label={clickable ? entry.label ?? entry.title : undefined}
        >
          {body}
        </div>
      )}
    </div>
  );
}
