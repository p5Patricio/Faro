import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { IconSearch } from '@tabler/icons-react';
import { useFinanceSpace } from '../features/finance/space.ts';
import { destinationsFor } from './navigation.ts';

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Opens with Ctrl K / Cmd K. Type to filter, Enter or click to jump. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  // Mounted only while open, so every opening starts with an empty search.
  return open ? <PaletteDialog onClose={() => onOpenChange(false)} /> : null;
}

function PaletteDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { space } = useFinanceSpace();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const results = useMemo(() => {
    const needle = normalize(query.trim());
    return destinationsFor(space).filter((item) => normalize(`${item.label} ${item.hint}`).includes(needle));
  }, [query, space]);

  function go(to: string) {
    onClose();
    navigate(to);
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/50 px-4 pt-[15vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ir a"
        className="w-full max-w-md overflow-hidden rounded-xl border border-hairline bg-surface shadow-2xl"
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive((index) => Math.min(index + 1, results.length - 1));
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
          }
          if (event.key === 'Enter' && results[active]) go(results[active].to);
        }}
      >
        <label className="flex items-center gap-2 border-b border-hairline px-3">
          <IconSearch aria-hidden="true" size={16} className="text-ink-muted" />
          <span className="sr-only">Buscar sección</span>
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            placeholder="Ir a… (Mercados, Inversiones, Macro)"
            className="h-11 w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
        </label>
        <ul role="listbox" aria-label="Resultados" className="max-h-72 overflow-y-auto p-1">
          {results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-ink-muted">Sin resultados</li>
          ) : (
            results.map((item, index) => (
              <li key={item.to} role="option" aria-selected={index === active}>
                <button
                  type="button"
                  onClick={() => go(item.to)}
                  onMouseEnter={() => setActive(index)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
                    index === active ? 'bg-surface-2 text-ink' : 'text-ink-secondary'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="text-xs text-ink-muted">{item.hint}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
