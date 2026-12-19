import { useEffect, useState } from 'react';
import Counter from '../reactbits/Counter.tsx';
import { formatRelativeTimeEs, splitCountdown } from '../../features/home/format.ts';
import { cn } from '../../lib/cn.ts';

export interface CountdownProps {
  target: string | null | undefined;
  ariaLabelPrefix: string;
  fontSize?: string;
  className?: string;
  separatorClassName?: string;
}

/**
 * Self-contained 1-second countdown leaf component so ticking updates only
 * re-render this element instead of parent dashboard pages.
 */
export function Countdown({
  target,
  ariaLabelPrefix,
  fontSize = '1.35rem',
  className,
  separatorClassName = 'text-lg',
}: CountdownProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timerId = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timerId);
  }, []);

  const countdown = splitCountdown(target, nowMs);
  const paddedCountdown = `${String(countdown.hours).padStart(2, '0')}:${String(countdown.minutes).padStart(2, '0')}:${String(countdown.seconds).padStart(2, '0')}`;

  return (
    <div
      aria-label={`${ariaLabelPrefix}: ${paddedCountdown}`}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg border border-hairline/70 px-3.5 py-2 text-ink',
        className,
      )}
    >
      <Counter
        value={countdown.hours}
        minDigits={2}
        format={{ useGrouping: false }}
        duration={0.45}
        bounce={0.1}
        intro={false}
        motionBlur={false}
        fontSize={fontSize}
        fontWeight={600}
        textColor="var(--color-ink)"
      />
      <span aria-hidden="true" className={cn('font-semibold text-ink-muted', separatorClassName)}>
        :
      </span>
      <Counter
        value={countdown.minutes}
        minDigits={2}
        format={{ useGrouping: false }}
        duration={0.45}
        bounce={0.1}
        intro={false}
        motionBlur={false}
        fontSize={fontSize}
        fontWeight={600}
        textColor="var(--color-ink)"
      />
      <span aria-hidden="true" className={cn('font-semibold text-ink-muted', separatorClassName)}>
        :
      </span>
      <Counter
        value={countdown.seconds}
        minDigits={2}
        format={{ useGrouping: false }}
        duration={0.45}
        bounce={0.1}
        intro={false}
        motionBlur={false}
        fontSize={fontSize}
        fontWeight={600}
        textColor="var(--color-beam)"
      />
    </div>
  );
}

export interface RelativeTimeProps {
  iso: string | null | undefined;
  intervalMs?: number;
}

/**
 * Self-contained relative timestamp leaf component so periodic clock updates
 * never re-render parent cards or pages.
 */
export function RelativeTime({ iso, intervalMs = 30_000 }: RelativeTimeProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timerId = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(timerId);
  }, [intervalMs]);

  return <>{formatRelativeTimeEs(iso, nowMs)}</>;
}
