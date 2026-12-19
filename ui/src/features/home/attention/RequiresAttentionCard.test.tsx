import { screen } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../../test/renderWithQuery.tsx';
import { RequiresAttentionCard } from './RequiresAttentionCard.tsx';

vi.mock('axios');

const FIXTURES: Record<string, unknown> = {
  '/system/jobs': { jobs: [] },
  '/dashboard/crypto': { items: [] },
  '/news': { configured: true, items: [] },
  '/dashboard/signals': { promising: [], discard: [], crypto: [] },
  '/telegram/status': { configured: true, recent_notifications: [] },
  '/ai/status': { configured: true },
  '/investments/retentions': { year: 2025, documents: [], reconciliation: [] },
};

function mockEndpoints(failing?: string) {
  vi.mocked(axios.get).mockImplementation((url: string) => {
    const key = Object.keys(FIXTURES).find((path) => url.endsWith(path));
    if (!key || key === failing) return Promise.reject(new Error('down'));
    return Promise.resolve({ data: FIXTURES[key] });
  });
}

const renderCard = () =>
  renderWithQuery(
    <MemoryRouter>
      <RequiresAttentionCard />
    </MemoryRouter>,
  );

describe('RequiresAttentionCard', () => {
  beforeEach(() => vi.resetAllMocks());

  it('shows the calm state when every source answered', async () => {
    mockEndpoints();
    renderCard();
    expect(await screen.findByText(/Todo en orden: no hay pendientes/)).toBeInTheDocument();
  });

  it('names a failing source instead of saying all is fine', async () => {
    mockEndpoints('/ai/status');
    renderCard();
    expect(await screen.findByText(/No se pudo revisar: estado de la IA/)).toBeInTheDocument();
    expect(screen.queryByText(/Todo en orden/)).not.toBeInTheDocument();
  });

  it('does not claim all is fine while loading', () => {
    vi.mocked(axios.get).mockReturnValue(new Promise(() => {}));
    renderCard();
    expect(screen.queryByText(/Todo en orden/)).not.toBeInTheDocument();
  });
});
