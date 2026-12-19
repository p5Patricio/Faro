import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './Toast.tsx';

function Trigger({ onExpire, onAction }: { onExpire: () => void; onAction: () => void }) {
  const { notify } = useToast();
  return (
    <button
      type="button"
      onClick={() => notify({ message: 'Eliminado', action: { label: 'Deshacer', onAction }, onExpire })}
    >
      Borrar
    </button>
  );
}

describe('Toast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = () => {
    const onExpire = vi.fn();
    const onAction = vi.fn();
    render(
      <ToastProvider>
        <Trigger onExpire={onExpire} onAction={onAction} />
      </ToastProvider>,
    );
    return { onExpire, onAction };
  };

  it('announces politely, then expires after about 6 s and runs onExpire once', async () => {
    const { onExpire } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Borrar' }));
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('Eliminado')).toBeInTheDocument();

    await act(async () => void vi.advanceTimersByTime(5900));
    expect(onExpire).not.toHaveBeenCalled();
    await act(async () => void vi.advanceTimersByTime(200));

    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Eliminado')).not.toBeInTheDocument();
  });

  it('runs the action and cancels onExpire when the button is pressed', async () => {
    const { onExpire, onAction } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Borrar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    await act(async () => void vi.advanceTimersByTime(7000));

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onExpire).not.toHaveBeenCalled();
  });
});
