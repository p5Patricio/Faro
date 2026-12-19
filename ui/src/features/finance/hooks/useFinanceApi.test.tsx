import { act, renderHook, waitFor } from '@testing-library/react';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryWrapper } from '../../../test/renderWithQuery.tsx';
import { useFinanceSummary } from './useFinanceApi.ts';
import type { FinanceSummary } from '../types.ts';

vi.mock('axios');

/** A GET whose response the test releases by hand, to control the arrival order. */
function deferredGet() {
  let resolve: (value: { data: FinanceSummary }) => void = () => {};
  const promise = new Promise<{ data: FinanceSummary }>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const summaryFor = (month: string) => ({ month }) as unknown as FinanceSummary;

describe('useFinanceSummary', () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockReset();
  });

  it('ignores a slow response for a month the user already left', async () => {
    const monthA = deferredGet();
    const monthB = deferredGet();
    vi.mocked(axios.get).mockImplementation((url, config) => {
      if (String(url).endsWith('/finance/spaces')) return Promise.resolve({ data: [] });
      return (config?.params as { month: string }).month === '2026-08' ? monthA.promise : monthB.promise;
    });
    const summaryCalls = () =>
      vi.mocked(axios.get).mock.calls.filter(([url]) => String(url).endsWith('/finance/summary')).length;

    const { result, rerender } = renderHook(({ month }) => useFinanceSummary(month), {
      initialProps: { month: '2026-08' },
      wrapper: createQueryWrapper(),
    });
    await waitFor(() => expect(summaryCalls()).toBe(1));

    rerender({ month: '2026-09' });
    await waitFor(() => expect(summaryCalls()).toBe(2));

    // September answers first; August's late reply must not replace it.
    await act(async () => monthB.resolve({ data: summaryFor('2026-09') }));
    await act(async () => monthA.resolve({ data: summaryFor('2026-08') }));

    await waitFor(() => expect(result.current.data).toEqual(summaryFor('2026-09')));
    expect(result.current.loading).toBe(false);
  });
});
