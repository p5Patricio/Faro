import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { queryKeys } from '../../lib/queryKeys.ts';
import { FinanceDashboard } from './FinanceDashboard.tsx';
import { SPACE_STORAGE_KEY } from './space.ts';

vi.mock('axios');

const SPACES = [
  { slug: 'personal', name: 'Mis finanzas' },
  { slug: 'familia', name: 'Mis papás' },
];

function mockApi(spaces: unknown = SPACES) {
  vi.mocked(axios.get).mockImplementation((url) => {
    if (String(url).endsWith('/finance/spaces')) {
      return spaces instanceof Error ? Promise.reject(spaces) : Promise.resolve({ data: spaces });
    }
    return Promise.reject(new Error('sin datos'));
  });
}

const financeSpaces = () =>
  vi.mocked(axios.get).mock.calls
    .filter(([url]) => String(url).endsWith('/finance/summary'))
    .map(([, config]) => (config?.params as { space: string }).space);

beforeEach(() => {
  vi.mocked(axios.get).mockReset();
  window.localStorage.clear();
});

describe('finance space selector', () => {
  it('defaults to personal and sends it on finance requests', async () => {
    mockApi();
    renderWithQuery(<FinanceDashboard />);
    await screen.findByLabelText('Espacio');
    await waitFor(() => expect(financeSpaces()).toContain('personal'));
    expect(screen.queryByText(/Estás viendo/)).not.toBeInTheDocument();
  });

  it('switching to Mis papás sends space=familia, persists it and names the space', async () => {
    mockApi();
    renderWithQuery(<FinanceDashboard />);
    await userEvent.selectOptions(await screen.findByLabelText('Espacio'), 'familia');
    await waitFor(() => expect(financeSpaces()).toContain('familia'));
    expect(screen.getByText('Estás viendo: Mis papás')).toBeInTheDocument();
    expect(window.localStorage.getItem(SPACE_STORAGE_KEY)).toBe('familia');
  });

  it('restores the persisted choice', async () => {
    window.localStorage.setItem(SPACE_STORAGE_KEY, 'familia');
    mockApi();
    renderWithQuery(<FinanceDashboard />);
    expect(await screen.findByText('Estás viendo: Mis papás')).toBeInTheDocument();
  });

  it('falls back to personal when the stored slug does not exist', async () => {
    window.localStorage.setItem(SPACE_STORAGE_KEY, 'borrado');
    mockApi();
    renderWithQuery(<FinanceDashboard />);
    expect(await screen.findByLabelText('Espacio')).toHaveValue('personal');
    expect(screen.queryByText(/Estás viendo/)).not.toBeInTheDocument();
  });

  it('hides the selector and keeps personal when the spaces list fails', async () => {
    window.localStorage.setItem(SPACE_STORAGE_KEY, 'familia');
    mockApi(new Error('503'));
    renderWithQuery(<FinanceDashboard />);
    await waitFor(() => expect(financeSpaces()).toContain('personal'));
    expect(screen.queryByLabelText('Espacio')).not.toBeInTheDocument();
  });
});

describe('finance query keys', () => {
  it('never share cache between spaces', () => {
    expect(queryKeys.finance.summary('familia', '2026-12')).not.toEqual(queryKeys.finance.summary('personal', '2026-12'));
  });
});
