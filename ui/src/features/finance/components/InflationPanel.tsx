import { useQuery } from '@tanstack/react-query';
import { MissingData } from '../../../components/ui/MissingData.tsx';
import { Panel } from '../../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { BODY, HEAD, formatDay, money } from '../../../lib/formStyles.ts';
import { queryKeys } from '../../../lib/queryKeys.ts';
import { getPersonalInflation, type PersonalInflation } from '../lib/insights.ts';

const signed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-hairline/70 bg-surface p-4">
      <p className="text-xs text-ink-secondary">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{value}</p>
      <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>
    </div>
  );
}

function Products({ data }: { data: PersonalInflation }) {
  return (
    <Panel title="Productos que se repiten">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-ink">
          <thead className={HEAD}>
            <tr><th scope="col">Producto</th><th scope="col">Antes</th><th scope="col">Ahora</th><th scope="col">Cambio</th></tr>
          </thead>
          <tbody className={BODY}>
            {data.products.map((row) => (
              <tr key={`${row.issuer}-${row.description}-${row.old_price_cents}`}>
                <td>{row.description}<span className="block text-xs text-ink-muted">{row.issuer}</span></td>
                <td className="tabular-nums">{money(row.old_price_cents)}</td>
                <td className="tabular-nums">{money(row.new_price_cents)}</td>
                <td className="tabular-nums">{signed(row.change_pct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** The user's own price index, from the products repeated across their invoices. */
export function InflationPanel() {
  const query = useQuery({ queryKey: queryKeys.personalInflation(), queryFn: getPersonalInflation });
  if (query.isPending) return <SkeletonLines rows={4} />;
  if (query.error) {
    return <MissingData reason={apiErrorDetail(query.error, 'No se pudo calcular tu inflación.')} onRetry={() => void query.refetch()} />;
  }
  const data = query.data;
  return (
    <div className="space-y-4">
      {data.data_sufficient && data.inflation_pct !== null ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Tile
            label="Tu inflación" value={signed(data.inflation_pct)}
            hint={`Con ${data.products_count} productos: ${data.coverage_pct}% de lo que facturaste del ${formatDay(data.from)} al ${formatDay(data.middle)}.`}
          />
          {data.official ? (
            <Tile label="Inflación oficial (INEGI)" value={signed(data.official.value)} hint={`Anual, dato del ${formatDay(data.official.date)}.`} />
          ) : null}
        </div>
      ) : (
        <MissingData
          reason={`Hacen falta al menos ${data.min_products} productos que se repitan entre un año y otro; hay ${data.products_count}.`}
          hint="Importa más facturas en Finanzas → Facturas."
        />
      )}
      {data.without_quantity_count > 0 ? (
        <p className="text-sm text-ink-secondary">
          {data.without_quantity_count} conceptos no tienen cantidad guardada y no se cuentan. Vuelve a importar esos XML para completarlos.
        </p>
      ) : null}
      {data.products.length > 0 ? <Products data={data} /> : null}
      <p className="text-xs text-ink-muted">
        {data.note}
        {data.different_presentation_count > 0
          ? ` Se excluyeron ${data.different_presentation_count} con un cambio tan grande que parece otra presentación.`
          : ''}
      </p>
    </div>
  );
}
