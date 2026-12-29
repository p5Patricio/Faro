import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import type { ReactNode } from 'react';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { Panel } from '../../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../../components/ui/Skeleton.tsx';
import { API_BASE_URL } from '../../../lib/apiBase.ts';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { formatDay } from '../../../lib/formStyles.ts';
import { queryKeys } from '../../../lib/queryKeys.ts';

type CheckKey = 'piotroski' | 'roe' | 'debt_to_equity';
type Trait = 'crecimiento' | 'valor' | 'dividendos';

interface Card {
  available: true;
  ticker: string;
  sector: string;
  pe: number | null;
  eps: number | null;
  loss: boolean;
  growth: { pct: number; years: number; from: string; to: string } | null;
  payback_years: number | null;
  payback_years_growing: number | null;
  roe: number | null;
  debt_to_equity: number | null;
  piotroski: number | null;
  dividend_yield: number | null;
  income: { value: number; period_end: string; basis: string };
  medians: { scope: string | null; count: number; pe: number | null };
  position: {
    checks: { key: CheckKey; value: number; reference: number; ok: boolean }[];
    solid: boolean | null;
    cheap: boolean | null;
  };
  traits: Trait[];
  note: string;
}
export type CompanyResponse = Card | { available: false; ticker: string; reason: string };

const SECTORS: Record<string, string> = {
  'Information Technology': 'tecnología', 'Health Care': 'salud', 'Real Estate': 'bienes raíces',
  'Consumer Discretionary': 'consumo no básico', Financials: 'finanzas', Industrials: 'industria',
  'Consumer Staples': 'consumo básico', 'Communication Services': 'comunicaciones', Energy: 'energía',
  Utilities: 'servicios públicos', Materials: 'materiales',
};
const TRAITS: Record<Trait, { label: string; text: string }> = {
  crecimiento: { label: 'Crecimiento', text: 'su utilidad por acción creció 10% o más al año.' },
  valor: { label: 'Valor', text: 'su P/U está al menos 25% abajo de la mediana.' },
  dividendos: { label: 'Dividendos', text: 'pagó 3% o más de su precio en los últimos 12 meses.' },
};
const CHECKS: Record<CheckKey, { label: string; format: (value: number) => string; rule: string }> = {
  piotroski: { label: 'Puntaje Piotroski', format: (v) => `${v} de 9`, rule: 'se compara con 6' },
  roe: { label: 'Rentabilidad del capital (ROE)', format: (v) => `${v}%`, rule: 'más es mejor' },
  debt_to_equity: { label: 'Deuda entre capital', format: (v) => v.toFixed(2), rule: 'menos es mejor' },
};
const QUADRANTS = [
  { solid: true, cheap: true, label: 'Números sólidos, precio bajo' },
  { solid: true, cheap: false, label: 'Números sólidos, precio alto' },
  { solid: false, cheap: true, label: 'Números débiles, precio bajo' },
  { solid: false, cheap: false, label: 'Números débiles, precio alto' },
];

function Figure({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-hairline/70 bg-inset p-3">
      <dt className="text-xs text-ink-secondary">{label}</dt>
      <dd>
        <span className="block text-lg font-semibold tabular-nums text-ink">{value}</span>
        <span className="mt-1 block text-xs text-ink-muted">{children}</span>
      </dd>
    </div>
  );
}

const years = (value: number | null) => (value === null ? 'Sin dato' : `${value.toFixed(1)} años`);

function Position({ card }: { card: Card }) {
  const { checks, solid, cheap } = card.position;
  const group = card.medians.scope ? `del sector de ${SECTORS[card.medians.scope] ?? card.medians.scope}` : 'del S&P 100';
  const unknown = [
    solid === null && (checks.length >= 2
      ? 'sus números salen mixtos: igual de comparaciones a favor que en contra'
      : card.sector === 'Financials'
        ? 'en empresas financieras la deuda y Piotroski no significan lo mismo, así que no se comparan'
        : 'faltan datos para comparar sus números'),
    cheap === null && (card.loss ? 'con pérdidas no hay P/U que comparar' : 'falta el P/U para comparar su precio'),
  ].filter(Boolean);
  return (
    <Panel title="Calidad y precio frente a sus pares">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <ul className="grid grid-cols-2 gap-2" aria-label="Cuadrante de calidad y precio">
            {QUADRANTS.map((item) => {
              const here = item.solid === solid && item.cheap === cheap;
              return (
                <li key={item.label} aria-current={here ? 'true' : undefined}
                  className={`min-h-20 rounded-lg border p-3 text-sm ${here ? 'border-cobalt bg-cobalt/10 font-semibold text-ink' : 'border-hairline/70 text-ink-muted'}`}>
                  {item.label}
                  {here ? <span className="mt-1 block text-xs text-cobalt">Aquí está {card.ticker}</span> : null}
                </li>
              );
            })}
          </ul>
          {unknown.length > 0 ? (
            <p className="text-sm text-ink-secondary">{card.ticker} no entra en un cuadro: {unknown.join('; ')}.</p>
          ) : null}
        </div>
        <div className="space-y-2 text-sm">
          <p className="text-ink-secondary">Comparado con la mediana de {card.medians.count} empresas {group}:</p>
          <ul className="space-y-2">
            {card.pe !== null && card.medians.pe !== null ? (
              <li className="text-ink">
                P/U: {card.pe} contra {card.medians.pe} <span className="text-ink-muted">({cheap ? 'más barata' : 'más cara'})</span>
              </li>
            ) : null}
            {checks.map((check) => {
              const { label, format, rule } = CHECKS[check.key];
              return (
                <li key={check.key} className="text-ink">
                  {label}: {format(check.value)} contra {format(check.reference)}{' '}
                  <span className="text-ink-muted">({check.ok ? 'a favor' : 'en contra'}; {rule})</span>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-ink-muted">Un precio bajo puede tener una buena razón: el mercado a veces espera que la utilidad caiga.</p>
        </div>
      </div>
    </Panel>
  );
}

/** What the share costs against what the company earns. It describes; it never says to buy. */
export function CompanyPanel({ ticker }: { ticker: string }) {
  const query = useQuery({
    queryKey: queryKeys.markets.company(ticker),
    queryFn: async () => (await axios.get<CompanyResponse>(`${API_BASE_URL}/company/${encodeURIComponent(ticker)}`)).data,
  });
  if (query.isLoading) return <SkeletonLines rows={6} />;
  if (query.error || !query.data) {
    return <EmptyState variant="error" title="No se pudo cargar la ficha" hint={apiErrorDetail(query.error, 'Intenta de nuevo más tarde.')} />;
  }
  const card = query.data;
  if (!card.available) return <EmptyState title={`Sin estados financieros de ${card.ticker}`} hint={card.reason} />;
  const { growth } = card;
  return (
    <div className="space-y-4">
      <Panel title="Cuánto cuesta lo que gana">
        <div className="space-y-3">
          {card.loss ? (
            <p role="note" className="text-sm text-ink-secondary">
              La empresa perdió dinero en los {card.income.basis === 'año fiscal' ? 'últimos resultados anuales' : 'últimos 12 meses'}: no tiene P/U ni años para recuperar el precio.
            </p>
          ) : null}
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Figure label="Utilidad por acción" value={card.eps === null ? 'Sin dato' : `${card.eps.toFixed(2)} USD`}>
              {card.income.basis === 'año fiscal' ? 'Último año fiscal' : 'Últimos 12 meses'}, al {formatDay(card.income.period_end)}.
            </Figure>
            <Figure label="P/U (precio entre utilidad)" value={card.pe === null ? 'Sin dato' : card.pe.toFixed(1)}>
              Lo que pagas por cada dólar de utilidad anual.
            </Figure>
            <Figure label="Crecimiento de la utilidad por acción" value={growth ? `${growth.pct}% al año` : 'Sin dato'}>
              {growth ? `Del año que cerró el ${formatDay(growth.from)} al que cerró el ${formatDay(growth.to)}.` : 'Falta un año comparable o hubo pérdidas.'}
            </Figure>
            <Figure label="Años de utilidad que suman el precio" value={years(card.payback_years)}>
              {card.payback_years_growing !== null
                ? `Si gana lo mismo cada año. Si siguiera creciendo así (tope de 15% anual): ${years(card.payback_years_growing)}.`
                : 'Si gana lo mismo cada año.'}
            </Figure>
          </dl>
        </div>
      </Panel>
      <Position card={card} />
      <Panel title="Rasgos">
        {card.traits.length === 0 ? (
          <p className="text-sm text-ink-secondary">Hoy no cumple ninguno de los tres rasgos: crecimiento, valor o dividendos.</p>
        ) : (
          <ul className="space-y-1 text-sm text-ink-secondary">
            {card.traits.map((trait) => (
              <li key={trait}><strong className="font-semibold text-ink">{TRAITS[trait].label}:</strong> {TRAITS[trait].text}</li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-ink-muted">Describen los números de hoy; no son una razón para comprar.</p>
      </Panel>
      <p className="text-xs text-ink-muted">{card.note}</p>
    </div>
  );
}
