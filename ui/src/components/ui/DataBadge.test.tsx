import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataBadge } from './DataBadge.tsx';

const NOW_ISO = '2026-12-18T18:00:00Z';
const NOW_MS = Date.parse(NOW_ISO);

describe('DataBadge', () => {
  it('renders source, relative time, and absolute title without stale mark when fresh', () => {
    const twoHoursAgo = '2026-12-18T16:00:00Z';
    const expectedTitle = new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(twoHoursAgo));

    render(
      <DataBadge source="Precios" timestamp={twoHoursAgo} staleAfterHours={24} nowMs={NOW_MS} />,
    );

    const badge = screen.getByText('Precios').parentElement!;
    expect(badge).toHaveAttribute('title', expectedTitle);
    expect(screen.getByText(/Actualizado hace 2 h/i)).toBeInTheDocument();
    expect(screen.queryByText('Desactualizado')).not.toBeInTheDocument();
  });

  it('titles a daily bar with its trading day and no time', () => {
    render(<DataBadge source="Precios" timestamp="2026-12-17T18:00:00-06:00" dailyBar nowMs={NOW_MS} />);

    expect(screen.getByText('Precios').parentElement).toHaveAttribute('title', '18 dic 2026');
  });

  it('shows the Desactualizado mark when timestamp exceeds staleAfterHours', () => {
    const fortyDaysAgo = '2026-11-08T18:00:00Z';
    const expectedTitle = new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(fortyDaysAgo));

    render(
      <DataBadge source="Modelo" timestamp={fortyDaysAgo} staleAfterHours={30 * 24} nowMs={NOW_MS} />,
    );

    const badge = screen.getByText('Modelo').parentElement!;
    expect(badge).toHaveAttribute('title', expectedTitle);
    expect(screen.getByText(/Actualizado hace 40 d/i)).toBeInTheDocument();
    expect(screen.getByText('Desactualizado')).toBeInTheDocument();
  });

  it.each([null, undefined, 'not-a-date'])(
    'falls back to MissingValue copy when timestamp is %s',
    (invalidTimestamp) => {
      render(
        <DataBadge source="Predicción" timestamp={invalidTimestamp} staleAfterHours={72} nowMs={NOW_MS} />,
      );

      expect(screen.getByText('Predicción')).toBeInTheDocument();
      expect(screen.getByText('Falta información')).toBeInTheDocument();
      expect(screen.queryByText('Desactualizado')).not.toBeInTheDocument();
      expect(screen.queryByText(/Actualizado hace/i)).not.toBeInTheDocument();
    },
  );

  it('ignores weekend hours when skipWeekends is set, so a Friday close is fresh on Sunday', () => {
    const fridayBar = '2026-12-18T00:00:00Z';
    const sundayNight = Date.parse('2026-12-21T04:30:00Z');
    const { rerender } = render(
      <DataBadge source="Precios" timestamp={fridayBar} staleAfterHours={72} nowMs={sundayNight} skipWeekends />,
    );
    expect(screen.queryByText('Desactualizado')).not.toBeInTheDocument();
    rerender(<DataBadge source="Precios" timestamp={fridayBar} staleAfterHours={72} nowMs={sundayNight} />);
    expect(screen.getByText('Desactualizado')).toBeInTheDocument();
  });
});
