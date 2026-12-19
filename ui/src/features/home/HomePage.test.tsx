import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { HomePage } from './HomePage.tsx';

vi.mock('axios');

const NOW_ISO = '2026-11-28T15:00:00-06:00';
const IN_15_MIN = '2026-11-28T15:15:00-06:00';
const IN_4_HOURS = '2026-11-28T19:00:00-06:00';
const TWO_HOURS_AGO = '2026-11-28T13:00:00-06:00';

function defaultFixtures(): Record<string, unknown> {
  return {
    '/system/jobs': {
      as_of: NOW_ISO,
      timezone: 'America/Mexico_City',
      data_sufficient: true,
      reason: null,
      jobs: [
        {
          key: 'daily_backup',
          label: 'Respaldo diario',
          schedule_text: 'Todos los días a las 21:00',
          next_run_at: IN_4_HOURS,
          last_run_at: null,
        },
        {
          key: 'telegram_bot_sync',
          label: 'Sincronización del bot',
          schedule_text: 'Cada 15 minutos',
          next_run_at: IN_15_MIN,
          last_run_at: TWO_HOURS_AGO,
        },
      ],
    },
    '/finance/summary': {
      month: '2026-11',
      monthly_summary: {
        data_sufficient: true,
        income_cents: 5000000,
        expense_cents: 3200000,
        spending_cents: 2200000,
        saved_cents: 1000000,
        net_cents: 2800000,
        savings_rate_pct: 20,
        buckets: {
          necesidad: { actual_cents: 1500000, target_cents: 2500000 },
          deseo: { actual_cents: 700000, target_cents: 1500000 },
          ahorro_inversion: { actual_cents: 1000000, target_cents: 1000000 },
          sin_categoria: { actual_cents: 0 },
        },
        converted_transactions: 12,
      },
      history: [
        { month: '2026-10', income_cents: 4800000, spending_cents: 2100000 },
        { month: '2026-11', income_cents: 5000000, spending_cents: 2200000 },
      ],
    },
    '/investments/positions': {
      positions: [
        {
          account_id: 'acc-1',
          account_name: 'GBM',
          symbol: 'VOO',
          instrument_type: 'etf',
          quantity: '10',
          cost_basis_mxn_cents: 8500000,
          average_cost_mxn_cents: '850000',
        },
        {
          account_id: 'acc-1',
          account_name: 'GBM',
          symbol: 'AAPL',
          instrument_type: 'accion_sic',
          quantity: '5',
          cost_basis_mxn_cents: 2000000,
          average_cost_mxn_cents: '400000',
        },
      ],
      disclaimer: 'Informativo.',
    },
    '/dashboard/signals': {
      as_of: NOW_ISO,
      data_sufficient: true,
      reason: null,
      promising: [
        { ticker: 'MSFT', name: 'Microsoft', asset_class: 'equity', signal: 'BUY', confidence: 0.84, expected_return: null, predicted_at: NOW_ISO },
      ],
      discard: [
        { ticker: 'INTC', name: 'Intel', asset_class: 'equity', signal: 'SELL', confidence: 0.72, expected_return: null, predicted_at: NOW_ISO },
      ],
      crypto: [],
    },
    '/dashboard/crypto': {
      as_of: NOW_ISO,
      data_sufficient: true,
      reason: null,
      items: [
        {
          ticker: 'BTC-USD',
          name: 'Bitcoin',
          last_close: '92500.50',
          change_1d_pct: '2.45',
          change_7d_pct: '-1.10',
          as_of: NOW_ISO,
          sparkline: ['90000', '91000', '92500.50'],
        },
      ],
    },
    '/news': {
      as_of: NOW_ISO,
      data_sufficient: true,
      reason: null,
      configured: true,
      items: [
        {
          ticker: 'MSFT',
          headline: 'Resultados trimestrales superan expectativas',
          source: 'Reuters',
          url: 'https://example.com/msft',
          published_at: TWO_HOURS_AGO,
          sentiment_score: 0.8,
          sentiment_label: 'positive',
        },
      ],
      sentiment_summary: { window_days: 7, positive: 5, neutral: 2, negative: 1, unscored: 0, total: 8 },
    },
    '/markets/overview': {
      as_of: NOW_ISO,
      groups: [
        {
          key: 'indices_us',
          label: 'EE.UU.',
          items: [
            { ticker: '^GSPC', name: 'S&P 500', last: 6010.25, change_pct: 0.85, as_of: '2026-11-28', stale: false, currency: null, unit: 'points' },
          ],
        },
      ],
    },
    '/telegram/status': {
      as_of: NOW_ISO,
      data_sufficient: true,
      reason: null,
      configured: true,
      last_sync_at: TWO_HOURS_AGO,
      syncs_last_7d: 14,
      messages_imported_last_7d: 29,
      notification_rules: [],
      recent_notifications: [],
    },
  };
}

function mockEndpoints(overrides: Record<string, unknown> = {}) {
  const fixtures = { ...defaultFixtures(), ...overrides };
  vi.mocked(axios.get).mockImplementation((url: string) => {
    const match = Object.keys(fixtures).find((path) => url.endsWith(path));
    if (!match) return Promise.reject(new Error(`Unexpected URL: ${url}`));
    const payload = fixtures[match];
    if (payload instanceof Error) return Promise.reject(payload);
    return Promise.resolve({ data: payload });
  });
}

function renderHome() {
  return renderWithQuery(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  );
}

describe('HomePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(NOW_ISO));
  });

  it('renders greeting, soonest job countdown, and all seven summary cards with links and charts', async () => {
    mockEndpoints();
    renderHome();

    expect(screen.getByRole('heading', { name: '¡Hola, Patricio!', level: 1 })).toBeInTheDocument();

    const banner = screen.getByRole('region', { name: 'Próximo análisis programado' });
    await waitFor(() => {
      expect(within(banner).getByText('Sincronización del bot')).toBeInTheDocument();
    });
    expect(within(banner).getByLabelText('Cuenta regresiva para Sincronización del bot: 00:15:00')).toBeInTheDocument();
    expect(within(banner).getByText('Respaldo diario')).toBeInTheDocument();

    for (const cardName of [
      'Mis finanzas',
      'Mi portafolio',
      'Mercados hoy',
      'Acciones con futuro y a descartar',
      'Criptomonedas',
      'Noticias y sentimiento',
      'Bot de Telegram',
    ]) {
      expect(screen.getByRole('region', { name: cardName })).toBeInTheDocument();
    }

    await waitFor(() => {
      expect(within(screen.getByRole('region', { name: 'Mi portafolio' })).getByText('VOO')).toBeInTheDocument();
      expect(within(screen.getByRole('region', { name: 'Acciones con futuro y a descartar' })).getByText('MSFT')).toBeInTheDocument();
      expect(within(screen.getByRole('region', { name: 'Acciones con futuro y a descartar' })).getByText('INTC')).toBeInTheDocument();
      expect(within(screen.getByRole('region', { name: 'Criptomonedas' })).getByText('BTC-USD')).toBeInTheDocument();
      expect(
        within(screen.getByRole('region', { name: 'Noticias y sentimiento' })).getByText(
          'Resultados trimestrales superan expectativas',
        ),
      ).toBeInTheDocument();
      expect(within(screen.getByRole('region', { name: 'Mercados hoy' })).getByText('S&P 500')).toBeInTheDocument();
      expect(within(screen.getByRole('region', { name: 'Bot de Telegram' })).getByText('Sí')).toBeInTheDocument();
    });

    expect(screen.getByText(/Valor de mercado aún no disponible/i)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Comparativa de ingresos y gastos/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Distribución del top 5 por costo base/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Tendencia reciente de Bitcoin/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Sentimiento de noticias/i })).toBeInTheDocument();

    const hrefs = screen.getAllByRole('link').map((el) => el.getAttribute('href'));
    for (const route of ['/finanzas', '/inversiones', '/panorama', '/mercados', '/macro', '/mapa-de-calor', '/telegram']) {
      expect(hrefs).toContain(route);
    }

    const bento = screen.getByRole('region', { name: 'Resumen' });
    expect(within(bento).getByText('Ahorro neto (mes)')).toBeInTheDocument();
    expect(within(bento).getByText('Costo base portafolio')).toBeInTheDocument();
    expect(within(bento).getByText('Señales del modelo')).toBeInTheDocument();
    expect(within(bento).getByText('Bitcoin (1d)')).toBeInTheDocument();
    expect(within(bento).getByText('Sentimiento noticias')).toBeInTheDocument();
    expect(within(bento).getByText('Próxima tarea')).toBeInTheDocument();

    expect(within(bento).getByText(/28,000/)).toBeInTheDocument();
    expect(within(bento).getByText(/105,000/)).toBeInTheDocument();
    expect(within(bento).getByText('1 con futuro · 1 a descartar')).toBeInTheDocument();
    expect(within(bento).getByText('1 compra')).toBeInTheDocument();
    expect(within(bento).getByText('1 venta')).toBeInTheDocument();
    expect(within(bento).getByText('+2.45%')).toBeInTheDocument();
    expect(within(bento).getByText('4 más positivas')).toBeInTheDocument();
    expect(within(bento).getByText('Sincronización del bot')).toBeInTheDocument();

    // Shared data hook: exactly one GET per endpoint (8 shared + AI status and previous-year constancias for the attention card + the finance spaces list), no duplicate fetches.
    expect(vi.mocked(axios.get)).toHaveBeenCalledTimes(11);
  });

  it('shows the API reason when data_sufficient is false and isolates a failing card', async () => {
    const finnhubReason = 'Aún no hay noticias almacenadas. Configura la variable de entorno FINNHUB_API_KEY.';
    mockEndpoints({
      '/finance/summary': new Error('Service Unavailable'),
      '/news': {
        as_of: NOW_ISO,
        data_sufficient: false,
        reason: finnhubReason,
        configured: false,
        items: [],
        sentiment_summary: { window_days: 7, positive: 0, neutral: 0, negative: 0, unscored: 0, total: 0 },
      },
    });
    renderHome();

    const financeCard = screen.getByRole('region', { name: 'Mis finanzas' });
    await waitFor(() => {
      expect(within(financeCard).getByRole('alert')).toHaveTextContent('No se pudo cargar el resumen financiero.');
    });

    const newsCard = screen.getByRole('region', { name: 'Noticias y sentimiento' });
    expect(within(newsCard).getByText(finnhubReason)).toBeInTheDocument();

    // Sibling cards still load normally despite the finance error.
    expect(screen.getByText('S&P 500')).toBeInTheDocument();
  });

  it('groups duplicate news headlines, blocks finnhub API links, explains sentiment, and flags stale crypto prices', async () => {
    const staleCryptoIso = '2026-11-26T10:00:00-06:00';
    mockEndpoints({
      '/dashboard/crypto': {
        as_of: NOW_ISO,
        data_sufficient: true,
        reason: null,
        items: [
          {
            ticker: 'BTC-USD',
            name: 'Bitcoin',
            last_close: '92500.50',
            change_1d_pct: '2.45',
            change_7d_pct: '-1.10',
            as_of: staleCryptoIso,
            sparkline: ['90000', '91000', '92500.50'],
          },
        ],
      },
      '/news': {
        as_of: NOW_ISO,
        data_sufficient: true,
        reason: null,
        configured: true,
        items: [
          {
            ticker: 'AAPL',
            headline: 'Apple   launches  new chip',
            source: 'finnhub',
            url: 'https://finnhub.io/api/news?id=123',
            published_at: TWO_HOURS_AGO,
            sentiment_score: 0.7,
            sentiment_label: 'positive',
          },
          {
            ticker: 'MSFT',
            headline: 'apple launches new chip',
            source: 'Reuters',
            url: 'https://reuters.com/tech/apple-chip',
            published_at: TWO_HOURS_AGO,
            sentiment_score: -0.2,
            sentiment_label: 'negative',
          },
          {
            ticker: 'NVDA',
            headline: 'Only API URL item',
            source: 'finnhub',
            url: 'https://finnhub.io/api/news?id=456',
            published_at: TWO_HOURS_AGO,
            sentiment_score: 0,
            sentiment_label: 'neutral',
          },
        ],
        sentiment_summary: { window_days: 7, positive: 1, neutral: 1, negative: 1, unscored: 0, total: 3 },
      },
    });
    renderHome();

    const newsCard = screen.getByRole('region', { name: 'Noticias y sentimiento' });
    await waitFor(() => {
      expect(within(newsCard).getAllByRole('listitem')).toHaveLength(2);
    });

    const groupedLink = within(newsCard).getByRole('link', { name: /Apple\s+launches\s+new chip/i });
    expect(groupedLink).toHaveAttribute('href', 'https://reuters.com/tech/apple-chip');
    expect(within(newsCard).getByText(/finnhub, Reuters/)).toBeInTheDocument();

    expect(within(newsCard).queryByRole('link', { name: /Only API URL item/i })).not.toBeInTheDocument();
    expect(within(newsCard).getByText('Only API URL item')).toBeInTheDocument();

    const sentimentBadge = within(newsCard).getByText('Positivo');
    fireEvent.focus(sentimentBadge);
    expect(within(newsCard).getByRole('tooltip')).toHaveTextContent(
      'Calculado automáticamente a partir del titular; puede equivocarse',
    );

    const cryptoCard = screen.getByRole('region', { name: 'Criptomonedas' });
    expect(within(cryptoCard).getByText('Precios')).toBeInTheDocument();
    expect(within(cryptoCard).getByText('Desactualizado')).toBeInTheDocument();
  });

  it('renders top primary action buttons in empty finance and portfolio cards', async () => {
    mockEndpoints({
      '/finance/summary': {
        month: '2026-11',
        data_sufficient: false,
        reason: 'Sin movimientos este mes.',
        monthly_summary: { data_sufficient: false },
        history: [],
      },
      '/investments/positions': {
        data_sufficient: false,
        reason: 'Sin posiciones abiertas.',
        positions: [],
        disclaimer: 'Informativo.',
      },
    });
    renderHome();

    const financeCard = screen.getByRole('region', { name: 'Mis finanzas' });
    const financeButton = await within(financeCard).findByRole('button', { name: '+ Nueva transacción' });
    const financeReason = within(financeCard).getByText('Sin movimientos este mes.');
    expect(Boolean(financeButton.compareDocumentPosition(financeReason) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    const portfolioCard = screen.getByRole('region', { name: 'Mi portafolio' });
    const portfolioButton = await within(portfolioCard).findByRole('button', { name: '+ Registrar operación' });
    const portfolioReason = within(portfolioCard).getByText('Sin posiciones abiertas.');
    expect(Boolean(portfolioButton.compareDocumentPosition(portfolioReason) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });
});
