import { describe, expect, it } from 'vitest';
import { parseApiError } from './fieldErrors.tsx';

const rejection = (data: unknown) => ({ isAxiosError: true, response: { status: 422, data } });

describe('parseApiError', () => {
  it('maps FastAPI 422 items to form fields and joins the rest', () => {
    const error = rejection({
      detail: [
        { loc: ['body', 'amount_cents'], msg: 'too small' },
        { loc: ['body', 'other'], msg: 'bad other' },
      ],
    });
    expect(parseApiError(error, 'fallback', { amount_cents: 'amount' })).toEqual({
      message: 'bad other',
      fields: { amount: 'too small' },
    });
  });

  it('shows a string detail as-is and falls back only when there is none', () => {
    expect(parseApiError(rejection({ detail: ' Falta la migración. ' }), 'fallback').message).toBe('Falta la migración.');
    expect(parseApiError(new Error('boom'), 'fallback').message).toBe('fallback');
  });
});
