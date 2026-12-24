import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { SettingsPage } from './SettingsPage.tsx';

vi.mock('axios');

const TELEGRAM = {
  configured: true,
  last_sync_at: null,
  next_sync_at: null,
  syncs_last_7d: 0,
  messages_imported_last_7d: 0,
  notification_rules: [],
  recent_notifications: [],
};

function mockApi(overrides: { ai?: unknown; jobs?: unknown } = {}) {
  vi.mocked(axios.get).mockImplementation((url: string) => {
    if (url.includes('/ai/status')) {
      return overrides.ai instanceof Error
        ? Promise.reject(overrides.ai)
        : Promise.resolve({ data: overrides.ai ?? { configured: true, models: [], window_timezone: 'America/Los_Angeles' } });
    }
    if (url.includes('/system/jobs')) {
      return Promise.resolve({
        data: overrides.jobs ?? { as_of: '', timezone: 'UTC', data_sufficient: true, reason: null, jobs: [] },
      });
    }
    if (url.includes('/ai/local-news')) {
      return Promise.resolve({ data: { pending: 12, job: null, local_ai: { ready: true, reasons: [], model: 'm' } } });
    }
    return Promise.resolve({ data: TELEGRAM });
  });
}

describe('SettingsPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the page title and the Telegram section as an h2', async () => {
    mockApi();
    renderWithQuery(<SettingsPage />);

    expect(screen.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Bot de Telegram', level: 2 })).toBeInTheDocument();
  });

  it('shows each AI model usage against its daily budget', async () => {
    mockApi({
      ai: {
        configured: true,
        window_timezone: 'America/Los_Angeles',
        models: [{ role: 'digest', model: 'gemini-3.8-flash', used_today: 12, budget: 50, rpm: 5 }],
      },
    });
    renderWithQuery(<SettingsPage />);

    expect(await screen.findByText('12 de 50 hoy')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Uso diario de gemini-3.8-flash' })).toHaveAttribute('aria-valuenow', '12');
  });

  it('offers the local backup for pending headlines and runs it only with the button', async () => {
    mockApi();
    vi.mocked(axios.post).mockResolvedValue({ data: {} });
    renderWithQuery(<SettingsPage />);

    expect(await screen.findByText('Hay 12 titulares pendientes.')).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Clasificar titulares' }));
    expect(vi.mocked(axios.post).mock.calls[0][0]).toContain('/ai/local-news');
  });

  it('degrades to a clear message when AI status is unavailable', async () => {
    mockApi({ ai: new Error('boom') });
    renderWithQuery(<SettingsPage />);

    expect(await screen.findByText('No se pudo consultar el uso de IA.')).toBeInTheDocument();
  });

  it('lists scheduled jobs with last and next run', async () => {
    mockApi({
      jobs: {
        as_of: '',
        timezone: 'UTC',
        data_sufficient: true,
        reason: null,
        jobs: [
          { key: 'news', label: 'Noticias', schedule_text: 'cada hora', next_run_at: '2026-12-20T10:00:00Z', last_run_at: null },
        ],
      },
    });
    renderWithQuery(<SettingsPage />);

    expect(await screen.findByText('Noticias')).toBeInTheDocument();
    expect(screen.getByText(/Última: Sin registro/)).toBeInTheDocument();
  });
});
