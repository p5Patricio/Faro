import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { TelegramPage } from './TelegramPage.tsx';
import type { SystemJobsResponse, TelegramStatusResponse } from '../home/types.ts';

vi.mock('axios');

const NOW_ISO = '2026-11-28T15:00:00-06:00';
const LAST_SYNC_ISO = '2026-11-28T14:45:00-06:00';
const NEXT_SYNC_ISO = '2026-11-28T15:15:00-06:00';

function makeStatus(overrides: Partial<TelegramStatusResponse> = {}): TelegramStatusResponse {
  return {
    as_of: NOW_ISO,
    data_sufficient: true,
    reason: null,
    configured: true,
    last_sync_at: LAST_SYNC_ISO,
    syncs_last_7d: 18,
    messages_imported_last_7d: 42,
    notification_rules: [
      {
        id: '11111111-1111-1111-1111-111111111111',
        kind: 'signal_transition',
        name: 'Cambio de señal',
        enabled: true,
      },
      {
        id: '22222222-2222-2222-2222-222222222222',
        kind: 'job_failure',
        name: 'Fallo de tarea programada',
        enabled: false,
      },
    ],
    recent_notifications: [
      {
        created_at: LAST_SYNC_ISO,
        kind: 'signal_transition',
        title: 'MSFT cambió a BUY',
        status: 'sent',
      },
      {
        created_at: '2026-11-28T12:00:00-06:00',
        kind: 'job_failure',
        title: 'Falló la ingesta de fundamentales',
        status: 'failed',
      },
    ],
    ...overrides,
  };
}

function makeJobs(): SystemJobsResponse {
  return {
    as_of: NOW_ISO,
    timezone: 'America/Mexico_City',
    data_sufficient: true,
    reason: null,
    jobs: [
      {
        key: 'telegram_bot_sync',
        label: 'Sincronización del bot',
        schedule_text: 'Cada 15 minutos',
        next_run_at: NEXT_SYNC_ISO,
        last_run_at: LAST_SYNC_ISO,
      },
    ],
  };
}

function mockGetEndpoints(
  statusOverrides: Partial<TelegramStatusResponse> = {},
  jobsPayload: SystemJobsResponse | Error = makeJobs(),
) {
  const statusPayload = makeStatus(statusOverrides);
  vi.mocked(axios.get).mockImplementation((url: string) => {
    if (url.endsWith('/telegram/status')) return Promise.resolve({ data: statusPayload });
    if (url.endsWith('/system/jobs')) {
      return jobsPayload instanceof Error
        ? Promise.reject(jobsPayload)
        : Promise.resolve({ data: jobsPayload });
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  });
}

describe('TelegramPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(NOW_ISO));
  });

  it('renders status metrics, countdown, notification rules, recent notifications, and bot usage guide', async () => {
    mockGetEndpoints();
    renderWithQuery(<TelegramPage />);

    expect(screen.getByRole('heading', { name: 'Bot de Telegram', level: 1 })).toBeInTheDocument();

    const statusSection = screen.getByRole('region', { name: 'Estado' });
    await waitFor(() => {
      expect(within(statusSection).getByText('Configurado')).toBeInTheDocument();
    });
    expect(within(statusSection).getByText('hace 15 min')).toBeInTheDocument();
    expect(within(statusSection).getByText('18')).toBeInTheDocument();
    expect(within(statusSection).getByText('42')).toBeInTheDocument();
    expect(
      within(statusSection).getByLabelText('Cuenta regresiva para la próxima sincronización: 00:15:00'),
    ).toBeInTheDocument();

    const rulesSection = screen.getByRole('region', { name: 'Reglas de notificación' });
    expect(within(rulesSection).getByText('1 de 2 activas')).toBeInTheDocument();
    expect(
      within(rulesSection).getByRole('switch', { name: 'Desactivar regla Cambio de señal' }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(
      within(rulesSection).getByRole('switch', { name: 'Activar regla Fallo de tarea programada' }),
    ).toHaveAttribute('aria-checked', 'false');

    const recentSection = screen.getByRole('region', { name: 'Notificaciones recientes' });
    expect(within(recentSection).getByText('MSFT cambió a BUY')).toBeInTheDocument();
    expect(within(recentSection).getByText('Enviada')).toBeInTheDocument();
    expect(within(recentSection).getByText('Fallida')).toBeInTheDocument();

    const helpSection = screen.getByRole('region', { name: 'Cómo usar el bot' });
    expect(
      within(helpSection).getByText('<monto> [moneda] <categoría> [cuenta] [notas...]'),
    ).toBeInTheDocument();
  });

  it('shows a clear TELEGRAM_BOT_TOKEN callout when the bot is not configured', async () => {
    mockGetEndpoints({ configured: false, last_sync_at: null, syncs_last_7d: 0, messages_imported_last_7d: 0 });
    renderWithQuery(<TelegramPage />);

    const callout = await screen.findByRole('status', {
      name: 'Configuración requerida del bot de Telegram',
    });
    expect(within(callout).getByText(/TELEGRAM_BOT_TOKEN/)).toBeInTheDocument();
    expect(within(callout).getByText(/\.env/)).toBeInTheDocument();
  });

  it('toggles a notification rule via PUT and persists the updated switch state', async () => {
    mockGetEndpoints();
    vi.mocked(axios.put).mockResolvedValueOnce({
      data: {
        id: '11111111-1111-1111-1111-111111111111',
        kind: 'signal_transition',
        name: 'Cambio de señal',
        enabled: false,
      },
    });

    renderWithQuery(<TelegramPage />);

    const ruleSwitch = await screen.findByRole('switch', {
      name: 'Desactivar regla Cambio de señal',
    });
    expect(ruleSwitch).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(ruleSwitch);

    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(
        expect.stringMatching(/\/telegram\/rules\/11111111-1111-1111-1111-111111111111$/),
        { enabled: false },
      );
    });

    await waitFor(() => {
      expect(
        screen.getByRole('switch', { name: 'Activar regla Cambio de señal' }),
      ).toHaveAttribute('aria-checked', 'false');
    });
  });

  it('rolls back the switch and shows an inline error when PUT fails', async () => {
    mockGetEndpoints();
    let rejectPut!: (error: Error) => void;
    vi.mocked(axios.put).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectPut = reject;
        }),
    );

    renderWithQuery(<TelegramPage />);

    const ruleSwitch = await screen.findByRole('switch', {
      name: 'Activar regla Fallo de tarea programada',
    });
    expect(ruleSwitch).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(ruleSwitch);

    // Optimistic update flips immediately before PUT settles.
    await waitFor(() => {
      expect(
        screen.getByRole('switch', { name: 'Desactivar regla Fallo de tarea programada' }),
      ).toHaveAttribute('aria-checked', 'true');
    });

    rejectPut(new Error('Network Error'));

    const rulesSection = screen.getByRole('region', { name: 'Reglas de notificación' });
    await waitFor(() => {
      expect(within(rulesSection).getByRole('alert')).toHaveTextContent(
        'No se pudo actualizar la regla. Se restauró su estado anterior.',
      );
    });
    expect(
      within(rulesSection).getByRole('switch', { name: 'Activar regla Fallo de tarea programada' }),
    ).toHaveAttribute('aria-checked', 'false');
  });

  it('never renders a UUID or raw rule kind as the label and falls back to Regla de notificación', async () => {
    const knownUuid = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const unknownUuid = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    mockGetEndpoints({
      notification_rules: [
        { id: knownUuid, kind: 'stale_data', name: knownUuid, enabled: true },
        { id: unknownUuid, kind: 'mystery_rule', name: unknownUuid, enabled: false },
      ],
      recent_notifications: [
        {
          created_at: LAST_SYNC_ISO,
          kind: 'mystery_rule',
          title: 'AAPL price data is stale',
          status: 'sent',
        },
      ],
    });

    renderWithQuery(<TelegramPage />);

    const rulesSection = screen.getByRole('region', { name: 'Reglas de notificación' });
    expect(await within(rulesSection).findByText('Datos desactualizados')).toBeInTheDocument();
    expect(within(rulesSection).getByText('Regla de notificación')).toBeInTheDocument();
    expect(rulesSection.textContent).not.toContain(knownUuid);
    expect(rulesSection.textContent).not.toContain(unknownUuid);
    expect(rulesSection.textContent).not.toContain('stale_data');
    expect(rulesSection.textContent).not.toContain('mystery_rule');

    const recentSection = screen.getByRole('region', { name: 'Notificaciones recientes' });
    expect(within(recentSection).getByText('Regla de notificación')).toBeInTheDocument();
    expect(within(recentSection).getByText('Precios de AAPL desactualizados')).toBeInTheDocument();
    expect(recentSection.textContent).not.toContain('mystery_rule');
  });

  it('groups notifications by es-MX day headings and collapses repeated alerts per day with ticker chips and time', async () => {
    mockGetEndpoints({
      recent_notifications: [
        {
          created_at: '2026-11-28T14:45:00-06:00',
          kind: 'stale_data',
          title: 'AAPL price data is stale',
          status: 'sent',
        },
        {
          created_at: '2026-11-28T14:30:00-06:00',
          kind: 'stale_data',
          title: 'MSFT price data is stale',
          status: 'sent',
        },
        {
          created_at: '2026-11-27T09:15:00-06:00',
          kind: 'signal_transition',
          title: 'NVDA signal changed to BUY',
          status: 'sent',
        },
      ],
    });

    renderWithQuery(<TelegramPage />);

    const recentSection = screen.getByRole('region', { name: 'Notificaciones recientes' });
    const headings = await within(recentSection).findAllByRole('heading', { level: 3 });
    expect(headings).toHaveLength(2);
    expect(headings[0]).toHaveTextContent(/28 de noviembre de 2026/i);
    expect(headings[1]).toHaveTextContent(/27 de noviembre de 2026/i);

    const tables = within(recentSection).getAllByRole('table');
    expect(tables).toHaveLength(2);

    // Day 1: two stale_data alerts collapsed into one data row listing both tickers.
    const day1Rows = within(tables[0]).getAllByRole('row');
    expect(day1Rows).toHaveLength(2); // header + 1 grouped alert row
    expect(day1Rows[1]).toHaveTextContent('Precios desactualizados');
    expect(within(day1Rows[1]).getByText('AAPL')).toBeInTheDocument();
    expect(within(day1Rows[1]).getByText('MSFT')).toBeInTheDocument();
    expect(day1Rows[1].querySelector('time')).toBeInTheDocument();

    // Day 2: single alert row with its time.
    const day2Rows = within(tables[1]).getAllByRole('row');
    expect(day2Rows).toHaveLength(2);
    expect(day2Rows[1]).toHaveTextContent('NVDA cambió a Comprar');
    expect(day2Rows[1].querySelector('time')).toBeInTheDocument();
  });
});
