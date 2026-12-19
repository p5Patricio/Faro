import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MissingData, MissingValue } from './MissingData.tsx';

describe('MissingData', () => {
  it('renders status role, fixed title, reason and hint', () => {
    render(<MissingData reason="Sin conexión con la base de datos." hint="Se actualiza a las 06:20." />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Falta información aquí');
    expect(status).toHaveTextContent('Sin conexión con la base de datos.');
    expect(status).toHaveTextContent('Se actualiza a las 06:20.');
  });

  it('shows the retry button only when onRetry is provided', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<MissingData />);
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();

    const onRetry = vi.fn();
    rerender(<MissingData onRetry={onRetry} />);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('renders MissingValue with optional title and aria-label', () => {
    const { rerender } = render(<MissingValue reason="Sin cotización reciente" />);
    const withReason = screen.getByText('Falta información');
    expect(withReason).toHaveAttribute('title', 'Sin cotización reciente');
    expect(withReason).toHaveAttribute('aria-label', 'Falta información: Sin cotización reciente');

    rerender(<MissingValue />);
    const withoutReason = screen.getByText('Falta información');
    expect(withoutReason).not.toHaveAttribute('title');
    expect(withoutReason).not.toHaveAttribute('aria-label');
  });
});
