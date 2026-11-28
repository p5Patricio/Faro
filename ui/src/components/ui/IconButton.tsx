import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import WarmTooltip, { type WarmTooltipSide } from '../reactbits/WarmTooltip.tsx';
import { cn } from '../../lib/cn.ts';

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  'aria-label': string;
  /** Short Spanish description shown in WarmTooltip; falls back to aria-label. */
  tooltip?: ReactNode;
  side?: WarmTooltipSide;
  icon?: ReactNode;
  tooltipDisabled?: boolean;
}

/**
 * Accessible icon-only button wrapped in React Bits WarmTooltip.
 * Requires `aria-label` so screen readers and tooltip copy stay explicit.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    'aria-label': ariaLabel,
    tooltip,
    side = 'bottom',
    icon,
    children,
    className,
    type = 'button',
    disabled,
    tooltipDisabled = false,
    ...rest
  },
  ref
) {
  return (
    <WarmTooltip
      content={tooltip ?? ariaLabel}
      side={side}
      surfaceColor="var(--color-ink)"
      inkColor="var(--color-canvas)"
      disabled={tooltipDisabled}
    >
      <button
        ref={ref}
        type={type}
        aria-label={ariaLabel}
        disabled={disabled}
        className={cn(
          'inline-flex h-9 w-9 items-center justify-center rounded-lg border border-hairline/70 bg-surface-2 text-ink transition hover:border-cobalt/60 hover:text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60 disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        {...rest}
      >
        {icon ?? children}
      </button>
    </WarmTooltip>
  );
});
