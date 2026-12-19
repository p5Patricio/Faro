import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { ConstanciasPanel } from './ConstanciasPanel.tsx';

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    put: vi.fn(),
    isAxiosError: (error: { isAxiosError?: boolean }) => Boolean(error?.isAxiosError),
  },
}));

const YEAR_DATA = {
  year: 2025,
  documents: [
    {
      uuid: 'u1', year: 2025, month_start: 1, month_end: 12, concept: 'intereses', emitter_rfc: 'AAA010101AAA',
      receiver_is_generic: false, operation_cents: 125_050, withheld_cents: 1_234,
    },
  ],
  reconciliation: [
    { concept: 'interest', constancia_cents: 125_050, ledger_cents: 125_100, difference_cents: -50, status: 'coincide',
      constancia_real_cents: 100_025, constancia_loss_cents: 5_000 },
    { concept: 'dividends', constancia_cents: 50_000, ledger_cents: 0, difference_cents: 50_000, status: 'sin_libro',
      constancia_accumulable_cents: 62_075 },
    { concept: 'sale', constancia_cents: 0, ledger_cents: 9_900, difference_cents: -9_900, status: 'sin_constancia' },
  ],
  warnings: ['Las constancias de AAA010101AAA de 2025 (intereses) se emitieron al RFC genérico.'],
  disclaimer: 'Informativo: revisa cualquier diferencia con tu contador.',
};

describe('ConstanciasPanel', () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockReset();
    vi.mocked(axios.put).mockReset();
  });

  it('shows documents, reconciliation statuses, real interest, warnings and the disclaimer', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: YEAR_DATA });

    renderWithQuery(<ConstanciasPanel year={2025} />);

    expect(await screen.findByText('Coincide')).toBeInTheDocument();
    expect(screen.getByText('Falta en tu libro')).toBeInTheDocument();
    expect(screen.getByText('Aún sin constancia')).toBeInTheDocument();
    expect(screen.getByText('AAA010101AAA')).toBeInTheDocument();
    expect(screen.getByText('$1,000.25')).toBeInTheDocument();
    expect(screen.getByText('Pérdida real por intereses')).toBeInTheDocument();
    expect(screen.getByText('Dividendo acumulable')).toBeInTheDocument();
    expect(screen.queryByText('Dividendo acumulable (piramidado)')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Qué es Dividendo acumulable' })).toBeInTheDocument();
    expect(screen.getByText('$620.75')).toBeInTheDocument();
    expect(screen.getByText(/RFC genérico/)).toBeInTheDocument();
    expect(screen.getByText(YEAR_DATA.disclaimer)).toBeInTheDocument();
    expect(vi.mocked(axios.get)).toHaveBeenCalledWith(
      expect.stringContaining('/investments/retentions'),
      expect.objectContaining({ params: { year: 2025 }, signal: expect.any(AbortSignal) }),
    );
  });

  it('imports each selected file and reports created, existing and rejected ones', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: YEAR_DATA });
    vi.mocked(axios.put)
      .mockResolvedValueOnce({ data: { created: true } })
      .mockResolvedValueOnce({ data: { created: false } })
      .mockRejectedValueOnce({ isAxiosError: true, response: { data: { detail: 'El archivo no es XML válido.' } } });
    const user = userEvent.setup();
    renderWithQuery(<ConstanciasPanel year={2025} />);
    await screen.findByText('Coincide');

    await user.upload(screen.getByLabelText(/Constancias de retenciones/), [
      new File(['<a/>'], 'a.xml', { type: 'text/xml' }),
      new File(['<b/>'], 'b.xml', { type: 'text/xml' }),
      new File(['x'], 'c.xml', { type: 'text/xml' }),
    ]);
    await user.click(screen.getByRole('button', { name: 'Importar archivos' }));

    expect(await screen.findByText(/Error: El archivo no es XML válido\./)).toBeInTheDocument();
    expect(screen.getByText(/Importada/)).toBeInTheDocument();
    expect(screen.getByText(/Ya existía/)).toBeInTheDocument();
    expect(vi.mocked(axios.put)).toHaveBeenNthCalledWith(1, expect.stringContaining('/retentions'), { xml: '<a/>' });
    expect(vi.mocked(axios.get)).toHaveBeenCalledTimes(2);
  });

  it('shows the API detail as-is when the migration is missing', async () => {
    vi.mocked(axios.get).mockRejectedValue({
      isAxiosError: true,
      response: { status: 503, data: { detail: 'falta aplicar la migración 0018.' } },
    });

    renderWithQuery(<ConstanciasPanel year={2025} />);

    expect(await screen.findByText('falta aplicar la migración 0018.')).toBeInTheDocument();
  });

  it('shows a neutral info state without error role or red styling when no constancia is imported yet', async () => {
    vi.mocked(axios.get).mockResolvedValue({
      data: {
        year: 2025,
        documents: [],
        reconciliation: [
          { concept: 'sale', constancia_cents: 0, ledger_cents: 9_900, difference_cents: -9_900, status: 'sin_constancia' },
        ],
        warnings: [],
        disclaimer: 'Informativo: revisa cualquier diferencia con tu contador.',
      },
    });
    const user = userEvent.setup();
    const { container } = renderWithQuery(<ConstanciasPanel year={2025} />);

    expect(await screen.findByText('Aún no importas la constancia de 2025.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Tu casa de bolsa la emite entre enero y febrero del año siguiente; impórtala en Inversiones → Constancias.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(container.querySelector('[class*="status-critical"]')).toBeNull();
    expect(screen.queryByText(/Falta constancia/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Importar constancia' }));
    expect(screen.getByLabelText(/Constancias de retenciones/)).toHaveFocus();
  });

  it('keeps the red alert state for a real mismatch between an imported constancia and the ledger', async () => {
    vi.mocked(axios.get).mockResolvedValue({
      data: {
        ...YEAR_DATA,
        reconciliation: [
          { concept: 'interest', constancia_cents: 125_050, ledger_cents: 100_000, difference_cents: 25_050, status: 'difiere' },
        ],
      },
    });

    renderWithQuery(<ConstanciasPanel year={2025} />);

    const alert = await screen.findByRole('alert');
    expect(alert.className).toContain('status-critical');
    expect(screen.getByText('Difiere').className).toContain('text-status-critical');
  });
});
