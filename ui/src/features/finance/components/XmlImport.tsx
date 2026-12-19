import { useId, useRef, useState, type DragEvent } from 'react';
import { cn } from '../../../lib/cn.ts';

export const MAX_XML_BYTES = 1024 * 1024;

type Outcome =
  | { name: string; kind: 'created' | 'exists' | 'imported' }
  | { name: string; kind: 'error'; detail: string };

interface XmlImportProps {
  /** Visible label of the file picker. */
  label: string;
  /** Sends one XML; rejects with an `Error` whose message is shown to the user. */
  upload: (xml: string, filename: string) => Promise<{ created?: boolean }>;
  /** Called once after every item of a batch was processed (even if some failed). */
  onDone: () => void;
}

interface Item {
  name: string;
  size: number;
  read: () => Promise<string>;
}

const OUTCOME_TEXT = { created: 'Nuevo', exists: 'Ya existía', imported: 'Importado' } as const;

/** Client-side checks that run before anything is read or sent; returns the reason or null. */
function rejection(item: Item): string | null {
  if (!item.name.toLowerCase().endsWith('.xml')) return 'solo se aceptan archivos .xml.';
  if (item.size > MAX_XML_BYTES) return 'el archivo pesa más de 1 MB.';
  return null;
}

/**
 * XML import: drop zone and file picker (several .xml files at once) as the
 * primary input, pasted text as a secondary option. Items are validated and
 * uploaded one at a time so a bad one never blocks the rest, and each gets its
 * own result line, announced politely to assistive technology.
 */
export function XmlImport({ label, upload, onDone }: XmlImportProps) {
  const inputId = useId();
  const hintId = useId();
  const pasteId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pasted, setPasted] = useState('');
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);

  const run = async (items: Item[]) => {
    if (items.length === 0 || busy) return;
    setBusy(true);
    setOutcomes([]);
    for (const item of items) {
      let outcome: Outcome;
      const reason = rejection(item);
      if (reason) {
        outcome = { name: item.name, kind: 'error', detail: reason };
      } else {
        try {
          const { created } = await upload(await item.read(), item.name);
          outcome = { name: item.name, kind: created === undefined ? 'imported' : created ? 'created' : 'exists' };
        } catch (caught) {
          outcome = {
            name: item.name,
            kind: 'error',
            detail: caught instanceof Error ? caught.message : 'no se pudo importar el archivo.',
          };
        }
      }
      setOutcomes((current) => [...current, outcome]);
    }
    setBusy(false);
    onDone();
  };

  const runFiles = (files: FileList | File[]) =>
    run(Array.from(files).map((file) => ({ name: file.name, size: file.size, read: () => file.text() })));

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void runFiles(event.dataTransfer.files);
  };

  const importPasted = async () => {
    const text = pasted;
    await run([{ name: 'pegado.xml', size: new Blob([text]).size, read: async () => text }]);
    setPasted('');
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'rounded-xl border border-dashed p-4 transition',
          dragging ? 'border-cobalt bg-cobalt/10' : 'border-hairline bg-surface-2/40',
        )}
      >
        <label htmlFor={inputId} className="block text-xs font-medium text-ink-muted">
          {label}
        </label>
        <p className="mt-1 text-sm text-ink-secondary">Arrastra tus archivos .xml aquí o elígelos desde tu equipo.</p>
        <input
          ref={fileInput}
          id={inputId}
          type="file"
          accept=".xml,text/xml,application/xml"
          multiple
          disabled={busy}
          aria-describedby={hintId}
          onChange={(event) => {
            void runFiles(event.target.files ?? []).then(() => {
              if (fileInput.current) fileInput.current.value = '';
            });
          }}
          className="mt-2 block w-full text-sm text-ink-secondary file:mr-3 file:h-11 file:cursor-pointer file:rounded-lg file:border file:border-cobalt/30 file:bg-cobalt/10 file:px-4 file:text-sm file:font-medium file:text-cobalt"
        />
        <p id={hintId} className="mt-1 text-xs text-ink-muted">
          Puedes subir varios a la vez, de hasta 1 MB cada uno. Se leen en tu navegador y solo se envían a tu Faro local.
        </p>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-ink-secondary">Pegar XML</summary>
        <label htmlFor={pasteId} className="mt-2 block text-xs font-medium text-ink-muted">
          Contenido del XML
        </label>
        <textarea
          id={pasteId}
          value={pasted}
          onChange={(event) => setPasted(event.target.value)}
          rows={4}
          className="mt-1.5 w-full rounded-lg border border-hairline bg-canvas px-3 py-2 font-mono text-xs text-ink outline-none transition focus:border-cobalt/50"
        />
        <button
          type="button"
          onClick={() => void importPasted()}
          disabled={busy || !pasted.trim()}
          className="mt-2 inline-flex h-11 items-center justify-center rounded-lg border border-cobalt/30 bg-cobalt/10 px-4 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Importar XML pegado
        </button>
      </details>

      <div role="status" aria-live="polite">
        {busy ? <p className="text-sm text-ink-muted">Importando…</p> : null}
        {outcomes.length > 0 ? (
          <ul className="space-y-1 text-sm">
            {outcomes.map((outcome, index) => (
              <li
                key={`${outcome.name}-${index}`}
                className={outcome.kind === 'error' ? 'text-status-critical' : 'text-ink-secondary'}
              >
                <span className="font-medium text-ink">{outcome.name}</span>
                {': '}
                {outcome.kind === 'error' ? `Error: ${outcome.detail}` : OUTCOME_TEXT[outcome.kind]}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
