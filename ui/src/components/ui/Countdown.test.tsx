import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Countdown } from './Countdown.tsx';

describe('Countdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ticks every second inside the leaf without re-rendering its parent', () => {
    let parentRenders = 0;

    function Parent({ target }: { target: string }) {
      parentRenders += 1;
      return <Countdown target={target} ariaLabelPrefix="Sincronización" />;
    }

    render(<Parent target="2026-12-18T12:00:10Z" />);

    expect(screen.getByLabelText('Sincronización: 00:00:10')).toBeInTheDocument();
    expect(parentRenders).toBe(1);

    act(() => {
      vi.advanceTimersByTime(3_000);
    });

    expect(screen.getByLabelText('Sincronización: 00:00:07')).toBeInTheDocument();
    expect(parentRenders).toBe(1);
  });
});
