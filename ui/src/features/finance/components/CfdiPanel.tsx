import { useId, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { IconInfoCircle, IconReceipt } from '@tabler/icons-react';
import { Badge } from '../../../components/ui/Badge.tsx';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { MissingValue } from '../../../components/ui/MissingData.tsx';
import { Panel } from '../../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../../components/ui/Skeleton.tsx';
import { XmlImportForm } from '../../../components/ui/XmlImportForm.tsx';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { queryKeys } from '../../../lib/queryKeys.ts';
import { fetchCfdis, putCfdi, type CfdiYear } from '../lib/cfdi.ts';
import { formatCents, formatShortDate } from '../lib/format.ts';

const TH_CLASS = 'py-2 pr-3 font-medium';
const ACTION_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-cobalt/30 bg-cobalt/10 px-3.5 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/50';

/**
 * Expense invoices (CFDI 4.0): import the SAT XMLs and see the personal
 * deduction uses (D01–D10) added up by `UsoCFDI`. Informational only.
 */
export function CfdiPanel() {
  const yearSelectId = useId();
  const importContainerRef = useRef<HTMLDivElement>(null);
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const queryClient = useQueryClient();

  const focusImport = () => {
    const fileInput = importContainerRef.current?.querySelector<HTMLInputElement>('input[type="file"]');
    fileInput?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    fileInput?.focus();
  };

  const cfdiQuery = useQuery<CfdiYear>({
    queryKey: queryKeys.finance.cfdi(year),
    queryFn: ({ signal }) => fetchCfdis(year, signal),
  });

  const data = cfdiQuery.data ?? null;
  const error = cfdiQuery.error ? apiErrorDetail(cfdiQuery.error, 'No se pudieron cargar las facturas.') : null;

  return (
    <Panel title="Facturas (CFDI)" icon={<IconReceipt aria-hidden="true" size={16} stroke={1.75} />}>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[340px_minmax(0,1fr)] xl:items-start">
        <div className="space-y-4">
          <div ref={importContainerRef}>
            <XmlImportForm
              label="Facturas CFDI 4.0 (XML descargados del SAT)"
              upload={putCfdi}
              onDone={() => void queryClient.invalidateQueries({ queryKey: queryKeys.finance.cfdi(year) })}
            />
          </div>
          <div className="border-t border-hairline/50 pt-4">
            <label htmlFor={yearSelectId} className="block text-xs font-medium text-ink-muted">Año</label>
            <select
              id={yearSelectId}
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
              className="mt-1.5 h-11 w-36 rounded-lg border border-hairline bg-canvas px-3 text-sm text-ink outline-none transition focus:border-cobalt/50"
            >
              {[currentYear, currentYear - 1, currentYear - 2].map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>
        </div>

        <div className="border-t border-hairline/50 pt-4 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
          {error ? (
            <EmptyState variant="error" title="Facturas no disponibles" hint={error} onRetry={() => void cfdiQuery.refetch()} />
          ) : !data ? (
            <SkeletonLines rows={3} />
          ) : (
            <CfdiResult data={data} onFocusImport={focusImport} />
          )}
        </div>
      </div>
    </Panel>
  );
}

function CfdiResult({ data, onFocusImport }: { data: CfdiYear; onFocusImport: () => void }) {
  const cashCount = data.paid_in_cash_count;
  return (
    <div className="space-y-5">
      {cashCount > 0 ? (
        <p role="note" className="max-w-[70ch] rounded-lg border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-sm text-ink">
          {cashCount === 1 ? '1 factura de gastos personales indica' : `${cashCount} facturas de gastos personales indican`} pago en
          efectivo. Los gastos médicos pagados en efectivo pueden no ser deducibles; confírmalo con tu contador.
        </p>
      ) : null}

      {data.documents.length === 0 ? (
        <EmptyState
          icon={<IconReceipt aria-hidden="true" size={24} stroke={1.75} />}
          title={`Aún no hay facturas importadas para ${data.year}`}
          hint="Importa tus archivos XML descargados del SAT para ver el resumen de gastos personales."
          action={
            <button type="button" onClick={onFocusImport} className={ACTION_BUTTON_CLASS}>
              Importar facturas XML
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] 2xl:items-start">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="mb-2 text-left text-xs font-medium text-ink-muted">Gastos personales por uso del CFDI</caption>
              <thead className="text-left text-xs text-ink-muted">
                <tr>
                  <th scope="col" className={TH_CLASS}>Uso del CFDI</th>
                  <th scope="col" className={`${TH_CLASS} text-right`}>Facturas</th>
                  <th scope="col" className="py-2 text-right font-medium">Monto</th>
                </tr>
              </thead>
              <tbody>
                {data.personal_deductions_by_use.length === 0 ? (
                  <tr className="border-t border-hairline/50">
                    <td colSpan={3} className="py-2 text-ink-muted">Ninguna factura usa claves D01 a D10.</td>
                  </tr>
                ) : (
                  data.personal_deductions_by_use.map((row) => (
                    <tr key={`${row.uso_cfdi}-${row.currency}`} className="border-t border-hairline/50">
                      <th scope="row" className="py-2 pr-3 text-left font-normal">
                        <span className="font-medium text-ink">{row.uso_cfdi}</span> · {row.use_label}
                        {row.use_label_status === 'verificado' ? null : <span className="block text-xs text-ink-muted">Etiqueta por verificar</span>}
                      </th>
                      <td className="py-2 pr-3 text-right tabular-nums">{row.count}</td>
                      <td className="py-2 text-right tabular-nums">{formatCents(row.total_cents, row.currency)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="mb-2 text-left text-xs font-medium text-ink-muted">Facturas importadas de {data.year}</caption>
              <thead className="text-left text-xs text-ink-muted">
                <tr>
                  <th scope="col" className={TH_CLASS}>Fecha</th>
                  <th scope="col" className={TH_CLASS}>Emisor</th>
                  <th scope="col" className={TH_CLASS}>Uso</th>
                  <th scope="col" className={`${TH_CLASS} text-right`}>Total</th>
                  <th scope="col" className="py-2 font-medium">Pago</th>
                </tr>
              </thead>
              <tbody>
                {data.documents.map((document) => (
                  <tr key={document.uuid} className="border-t border-hairline/50">
                    <td className="py-2 pr-3 text-ink-secondary">{formatShortDate(document.issued_at)}</td>
                    <td className="py-2 pr-3">
                      <span className="text-ink">{document.issuer_name ?? document.issuer_rfc ?? <MissingValue />}</span>
                      {document.issuer_name && document.issuer_rfc ? (
                        <span className="block text-xs text-ink-muted">{document.issuer_rfc}</span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3 text-ink-secondary">{document.uso_cfdi ?? <MissingValue />}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatCents(document.total_cents, document.currency)}</td>
                    <td className="py-2">{document.paid_in_cash ? <Badge tone="warning">Efectivo</Badge> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="flex max-w-[70ch] items-start gap-2 text-xs text-ink-muted">
        <IconInfoCircle aria-hidden="true" size={14} stroke={1.75} className="mt-0.5 shrink-0" />
        {data.disclaimer}
      </p>
    </div>
  );
}
