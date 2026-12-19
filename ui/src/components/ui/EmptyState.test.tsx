import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EmptyState } from './EmptyState.tsx';

describe('EmptyState', () => {
  it('renders the title and hint', () => {
    render(<EmptyState title="Sin backtests" hint="Se actualiza en el ciclo diario" />);
    expect(screen.getByText('Sin backtests')).toBeInTheDocument();
    expect(screen.getByText('Se actualiza en el ciclo diario')).toBeInTheDocument();
  });

  it('shows a retry affordance in the error variant', async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();

    render(<EmptyState title="Falló" variant="error" onRetry={onRetry} />);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });
});
