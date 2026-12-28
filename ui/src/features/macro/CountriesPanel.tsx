import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { BODY, HEAD } from '../../lib/formStyles.ts';
import { queryKeys } from '../../lib/queryKeys.ts';

const COLUMNS = [
  { key: 'gdp_usd_bn', label: 'PIB (miles de millones de USD)', digits: 0, suffix: '' },
  { key: 'gdp_per_person_usd', label: 'PIB por persona (USD)', digits: 0, suffix: '' },
  { key: 'growth_pct', label: 'Crecimiento', digits: 1, suffix: '%' },
  { key: 'inflation_pct', label: 'Inflación', digits: 1, suffix: '%' },
  { key: 'debt_pct_gdp', label: 'Deuda pública (% del PIB)', digits: 0, suffix: '%' },
  { key: 'unemployment_pct', label: 'Desempleo', digits: 1, suffix: '%' },
  { key: 'population_m', label: 'Población (millones)', digits: 0, suffix: '' },
] as const;

type Figures = Record<(typeof COLUMNS)[number]['key'], number | null>;
interface CountriesResponse {
  year: number;
  editions: string[];
  countries: ({ code: string; name: string; etfs: string[] } & Figures)[];
}

const show = (value: number | null, digits: number, suffix: string) =>
  value === null ? 'Sin dato' : `${value.toLocaleString('es-MX', { minimumFractionDigits: digits, maximumFractionDigits: digits })}${suffix}`;

/** Countries side by side in alphabetical order: no score and no "best country". */
export function CountriesPanel() {
  const query = useQuery({
    queryKey: queryKeys.macro.countries(),
    queryFn: async ({ signal }) => (await axios.get<CountriesResponse>(`${API_BASE_URL}/macro/countries`, { signal })).data,
  });
  const data = query.data;
  return (
    <Panel title="Comparador de países">
      {query.isLoading ? (
        <SkeletonLines rows={5} />
      ) : query.error || !data ? (
        <EmptyState variant="error" title="No se pudo cargar el comparador" hint={apiErrorDetail(query.error, 'Intenta de nuevo más tarde.')} />
      ) : data.countries.length === 0 ? (
        <EmptyState title="Aún no hay datos por país" hint="Se descargan con la tarea semanal." />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink-secondary">
            Datos de {data.year}, con los fondos que invierten en cada bolsa. No hay calificación ni «mejor país»: que una economía crezca más
            no significa que su bolsa rinda más. En 16 países, entre 1900 y 2002, la relación entre ambas cosas fue negativa (
            <a href="https://site.warrington.ufl.edu/ritter/files/2015/04/Economic-growth-and-equity-returns-2005.pdf" target="_blank" rel="noreferrer"
              className="rounded text-cobalt underline underline-offset-2 focus-ring">Ritter, 2005</a>).
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm">
              <caption className="sr-only">Comparador de países</caption>
              <thead className={HEAD}>
                <tr>
                  <th scope="col">País</th><th scope="col">ETFs</th>
                  {COLUMNS.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
                </tr>
              </thead>
              <tbody className={BODY}>
                {data.countries.map((country) => (
                  <tr key={country.code}>
                    <th scope="row" className="py-2 pr-4 text-left font-medium text-ink">{country.name}</th>
                    <td>{country.etfs.map((ticker) => ticker.replace('ISHRS.MX', '')).join(', ')}</td>
                    {COLUMNS.map(({ key, digits, suffix }) => (
                      <td key={key} className={`tabular-nums ${country[key] === null ? 'text-ink-muted' : ''}`}>{show(country[key], digits, suffix)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-ink-muted">
            Fuente: FMI, {data.editions.join('; ')}. Algunas cifras son estimaciones que el FMI corrige en la siguiente edición.
          </p>
        </div>
      )}
    </Panel>
  );
}
