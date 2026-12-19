import { useRef, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { IconFileText, IconInfoCircle } from '@tabler/icons-react';
import { Badge } from '../../components/ui/Badge.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { InfoLabel } from '../../components/ui/Tooltip.tsx';
import { XmlImportForm } from '../../components/ui/XmlImportForm.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { formatCents, formatSignedCents } from '../finance/lib/format.ts';
import {
  fetchRetentions,
  putRetention,
  type ReconciliationConcept,
  type ReconciliationRow,
  type ReconciliationStatus,
  type RetentionsYear,
} from './api.ts';

const DOCUMENT_CONCEPT_LABELS: Record<string, ReactNode> = {
  intereses: 'Intereses',
  dividendos: 'Dividendos',
  enajenacion: (
    <InfoLabel
      label="Venta de acciones"
      hint="En la constancia fiscal aparece como enajenación de acciones."
    />
  ),
};

const RECONCILIATION_LABELS: Record<ReconciliationConcept, ReactNode> = {
  interest: 'Intereses (nominal)',
  interest_withheld: (
    <InfoLabel
      label="ISR retenido por intereses"
      hint="Impuesto sobre la renta descontado sobre los intereses pagados por tu banco o casa de bolsa."
    />
  ),
  dividends: 'Dividendos pagados',
  sale: (
    <InfoLabel
      label="Ganancia o pérdida en ventas"
      hint="Resultado por venta (enajenación) de títulos reportado para revisión informativa con tu contador."
    />
  ),
};

const ACTION_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-cobalt/30 bg-cobalt/10 px-3.5 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/50';

const STATUS_BADGES: Record<ReconciliationStatus, { label: string; tone: 'ok' | 'warning' | 'critical' | 'neutral' }> = {
  coincide: { label: 'Coincide', tone: 'ok' },
  difiere: { label: 'Difiere', tone: 'critical' },
  sin_libro: { label: 'Falta en tu libro', tone: 'warning' },
  sin_constancia: { label: 'Aún sin constancia', tone: 'neutral' },
};

const TH_CLASS = 'py-2 pr-3 font-medium';

function monthName(month: number): string {
  return new Intl.DateTimeFormat('es-MX', { month: 'short' }).format(new Date(2000, month - 1, 1));
}

function periodLabel(start: number, end: number, year: number): string {
  return start === end ? `${monthName(start)} ${year}` : `${monthName(start)}–${monthName(end)} ${year}`;
}

function findRow(rows: ReconciliationRow[], concept: ReconciliationConcept): ReconciliationRow | undefined {
  return rows.find((row) => row.concept === concept);
}

/**
 * Broker constancias (CFDI de Retenciones): import the XMLs and see them
 * reconciled against the investment ledger for `year`. Informational only.
 */
export function ConstanciasPanel({ year }: { year: number }) {
  const importContainerRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const retentionsQuery = useQuery<RetentionsYear>({
    queryKey: queryKeys.investments.retentions(year),
    queryFn: ({ signal }) => fetchRetentions(year, signal),
  });

  const focusImport = () => {
    const fileInput = importContainerRef.current?.querySelector<HTMLInputElement>('input[type="file"]');
    fileInput?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    fileInput?.focus();
  };

  const data = retentionsQuery.data ?? null;
  const error = retentionsQuery.error
    ? apiErrorDetail(retentionsQuery.error, 'No se pudieron cargar las constancias.')
    : null;

  return (
    <Panel
      title={(
        <h2 className="truncate text-sm font-medium text-ink">
          <InfoLabel
            label={`Constancias fiscales ${year}`}
            hint="Documento XML que emite tu intermediario cada año con intereses, dividendos, ventas e impuestos retenidos."
          />
        </h2>
      )}
      icon={<IconFileText aria-hidden="true" size={16} stroke={1.75} />}
    >
      <div ref={importContainerRef}>
        <XmlImportForm
          label="Constancias de retenciones (XML de tu intermediario)"
          upload={putRetention}
          onDone={() => void queryClient.invalidateQueries({ queryKey: queryKeys.investments.retentions(year) })}
        />
      </div>
      <p className="mt-2 text-xs text-ink-muted">Se muestra el año seleccionado en «Papeles de trabajo para tu contador».</p>
      <div className="mt-4 border-t border-hairline/50 pt-4">
        {error ? (
          <p role="alert" className="text-sm text-status-critical">{error}</p>
        ) : !data ? (
          <SkeletonLines rows={3} />
        ) : (
          <ConstanciasResult data={data} onFocusImport={focusImport} />
        )}
      </div>
    </Panel>
  );
}

function ConstanciasResult({ data, onFocusImport }: { data: RetentionsYear; onFocusImport: () => void }) {
  const interest = findRow(data.reconciliation, 'interest');
  const dividends = findRow(data.reconciliation, 'dividends');
  const extras: Array<{ key: string; label: ReactNode; cents: number }> = [];
  if (interest?.constancia_real_cents !== undefined) {
    extras.push({
      key: 'real-interest',
      label: (
        <InfoLabel
          label="Interés real"
          hint="Interés obtenido después de descontar la inflación del año, según tu constancia."
        />
      ),
      cents: interest.constancia_real_cents,
    });
  }
  if (interest?.constancia_loss_cents !== undefined) {
    extras.push({
      key: 'real-interest-loss',
      label: (
        <InfoLabel
          label="Pérdida real por intereses"
          hint="Cuando la inflación supera al interés pagado, el saldo negativo se reporta como pérdida real."
        />
      ),
      cents: interest.constancia_loss_cents,
    });
  }
  if (dividends?.constancia_accumulable_cents !== undefined) {
    extras.push({
      key: 'accumulable-dividend',
      label: (
        <InfoLabel
          label="Dividendo acumulable"
          hint="Dividendo nacional ajustado con el impuesto que ya pagó la empresa (llamado piramidado). Dato informativo para revisar con tu contador."
        />
      ),
      cents: dividends.constancia_accumulable_cents,
    });
  }

  const hasMismatch = data.documents.length > 0 && data.reconciliation.some((row) => row.status === 'difiere');

  return (
    <div className="space-y-5">
      {data.warnings.length > 0 ? (
        <ul className="space-y-1 rounded-lg border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-sm text-ink">
          {data.warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      ) : null}

      {hasMismatch ? (
        <p role="alert" className="rounded-lg border border-status-critical/40 bg-status-critical/10 px-3 py-2 text-sm text-status-critical">
          Hay diferencias entre tus constancias importadas y tu libro de inversiones. Revísalas con tu intermediario y tu contador.
        </p>
      ) : null}

      {data.documents.length === 0 ? (
        <EmptyState
          icon={<IconInfoCircle aria-hidden="true" size={24} stroke={1.75} />}
          title={`Aún no importas la constancia de ${data.year}.`}
          hint="Tu casa de bolsa la emite entre enero y febrero del año siguiente; impórtala en Inversiones → Constancias."
          action={
            <button type="button" onClick={onFocusImport} className={ACTION_BUTTON_CLASS}>
              Importar constancia
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 2xl:grid-cols-2 2xl:items-start">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Constancias importadas de {data.year}</caption>
              <thead className="text-left text-xs text-ink-muted">
                <tr>
                  <th scope="col" className={TH_CLASS}>Concepto</th>
                  <th scope="col" className={TH_CLASS}>Periodo</th>
                  <th scope="col" className={TH_CLASS}>RFC del emisor</th>
                  <th scope="col" className={`${TH_CLASS} text-right`}>Operación</th>
                  <th scope="col" className="py-2 text-right font-medium">
                    <InfoLabel
                      label="Retenido"
                      hint="Impuesto descontado por tu intermediario y reportado al SAT como retención."
                    />
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.documents.map((document) => (
                  <tr key={document.uuid} className="border-t border-hairline/50">
                    <th scope="row" className="py-2 pr-3 text-left font-medium text-ink">
                      {DOCUMENT_CONCEPT_LABELS[document.concept] ?? 'Otro'}
                    </th>
                    <td className="py-2 pr-3 text-ink-secondary">{periodLabel(document.month_start, document.month_end, document.year)}</td>
                    <td className="py-2 pr-3 text-ink-secondary">{document.emitter_rfc ?? '—'}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatCents(document.operation_cents)}</td>
                    <td className="py-2 text-right tabular-nums">{formatCents(document.withheld_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.reconciliation.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="mb-2 text-left text-xs font-medium text-ink-muted">Constancias contra tu libro de inversiones</caption>
                <thead className="text-left text-xs text-ink-muted">
                  <tr>
                    <th scope="col" className={TH_CLASS}>Concepto</th>
                    <th scope="col" className={`${TH_CLASS} text-right`}>
                      <InfoLabel
                        label="Constancia"
                        hint="Monto reportado en los archivos XML emitidos por tu intermediario."
                      />
                    </th>
                    <th scope="col" className={`${TH_CLASS} text-right`}>Tu libro</th>
                    <th scope="col" className={`${TH_CLASS} text-right`}>Diferencia</th>
                    <th scope="col" className="py-2 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {data.reconciliation.map((row) => (
                    <tr key={row.concept} className="border-t border-hairline/50">
                      <th scope="row" className="py-2 pr-3 text-left font-medium text-ink">{RECONCILIATION_LABELS[row.concept]}</th>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatCents(row.constancia_cents)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatCents(row.ledger_cents)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatSignedCents(row.difference_cents)}</td>
                      <td className="py-2"><Badge tone={STATUS_BADGES[row.status].tone}>{STATUS_BADGES[row.status].label}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}

      {extras.length > 0 ? (
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_auto] sm:justify-start">
          {extras.map((extra) => (
            <div key={extra.key} className="flex justify-between gap-6">
              <dt className="text-ink-muted">{extra.label}</dt>
              <dd className="tabular-nums text-ink">{formatCents(extra.cents)}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <p className="flex items-start gap-2 text-xs text-ink-muted">
        <IconInfoCircle aria-hidden="true" size={14} stroke={1.75} className="mt-0.5 shrink-0" />
        {data.disclaimer}
      </p>
    </div>
  );
}
