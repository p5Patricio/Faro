import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';

export type FieldErrors = Record<string, string>;

export interface ParsedApiError {
  /** Text for the form-level alert (server detail, joined messages, or the fallback). May be empty. */
  message: string;
  /** Messages the server tied to a known field, keyed by the form's own field names. */
  fields: FieldErrors;
}

function responseDetail(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return undefined;
  const data = (error as { response?: { data?: unknown } }).response?.data;
  return typeof data === 'object' && data !== null ? (data as { detail?: unknown }).detail : undefined;
}

/**
 * Turns a rejected API call into field messages plus one form-level message.
 * A string `detail` is shown as-is; a FastAPI 422 `detail` array maps each
 * item's `loc` to a form field through `fieldMap` (API name -> form field),
 * and whatever cannot be mapped is joined into `message`.
 */
export function parseApiError(error: unknown, fallback: string, fieldMap: Record<string, string> = {}): ParsedApiError {
  const detail = responseDetail(error);
  if (typeof detail === 'string' && detail.trim()) return { message: detail.trim(), fields: {} };
  if (Array.isArray(detail)) {
    const fields: FieldErrors = {};
    const unmatched: string[] = [];
    for (const item of detail as Array<{ loc?: unknown; msg?: unknown }>) {
      const text = typeof item?.msg === 'string' ? item.msg : '';
      if (!text) continue;
      const loc = Array.isArray(item.loc) ? item.loc : [];
      const key = [...loc].reverse().find((part) => typeof part === 'string' && part in fieldMap) as string | undefined;
      if (key && !fields[fieldMap[key]]) fields[fieldMap[key]] = text;
      else unmatched.push(text);
    }
    if (Object.keys(fields).length > 0 || unmatched.length > 0) return { message: unmatched.join(' '), fields };
  }
  return { message: fallback, fields: {} };
}

export interface FieldErrorsApi {
  errors: FieldErrors;
  /** Replaces the errors and, once rendered, focuses the first invalid field in DOM order. */
  fail: (errors: FieldErrors) => void;
  reset: () => void;
  /** Spread on the input: `aria-invalid` and `aria-describedby` only while the field has a message. */
  attrs: (name: string) => { 'aria-invalid'?: true; 'aria-describedby'?: string; 'data-field-errors'?: string };
  /** The visible message to render right after the field (null when valid). */
  message: (name: string) => ReactNode;
}

/** Per-field validation messages with the ARIA wiring and focus handling shared by every form. */
export function useFieldErrors(): FieldErrorsApi {
  const prefix = useId();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (attempt === 0) return;
    // Every field this hook marks carries its prefix, so other forms on the page are never touched.
    Array.from(document.querySelectorAll<HTMLElement>('[aria-invalid="true"]'))
      .find((element) => element.dataset.fieldErrors === prefix)
      ?.focus();
  }, [attempt, prefix]);

  const fail = useCallback((next: FieldErrors) => {
    setErrors(next);
    setAttempt((count) => count + 1);
  }, []);
  const reset = useCallback(() => setErrors({}), []);
  const errorId = (name: string) => `${prefix}-${name}-error`;

  return {
    errors,
    fail,
    reset,
    attrs: (name) => (errors[name] ? { 'aria-invalid': true, 'aria-describedby': errorId(name), 'data-field-errors': prefix } : {}),
    message: (name) =>
      errors[name] ? (
        <p id={errorId(name)} className="mt-1 text-xs text-status-critical">
          {errors[name]}
        </p>
      ) : null,
  };
}
