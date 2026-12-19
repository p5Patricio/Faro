import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export interface ToastOptions {
  message: string;
  /** Optional button; pressing it dismisses the toast and cancels `onExpire`. */
  action?: { label: string; onAction: () => void };
  /** Runs only when the toast times out without the action being used. */
  onExpire?: () => void;
  durationMs?: number;
}

interface ToastItem {
  id: number;
  message: string;
  action?: ToastOptions['action'];
}

interface ToastApi {
  notify: (options: ToastOptions) => void;
}

const DEFAULT_DURATION_MS = 6000;
const ToastContext = createContext<ToastApi | null>(null);

// The hook lives beside its provider on purpose: they share one context and are always imported together.
// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside <ToastProvider>.');
  return api;
}

/** Minimal toast stack: one polite live region, timed dismissal, optional action. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const nextId = useRef(0);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);

  const remove = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(
    ({ message, action, onExpire, durationMs = DEFAULT_DURATION_MS }: ToastOptions) => {
      const id = (nextId.current += 1);
      setToasts((current) => [...current, { id, message, action }]);
      timers.current.set(
        id,
        setTimeout(() => {
          remove(id);
          onExpire?.();
        }, durationMs),
      );
    },
    [remove],
  );

  const api = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-center gap-3 rounded-lg border border-hairline bg-surface-2 px-4 py-2 text-sm text-ink shadow-lg"
          >
            <span>{toast.message}</span>
            {toast.action ? (
              <button
                type="button"
                onClick={() => {
                  remove(toast.id);
                  toast.action?.onAction();
                }}
                className="inline-flex h-9 items-center rounded-md px-3 font-medium text-cobalt hover:bg-cobalt/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/50"
              >
                {toast.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
