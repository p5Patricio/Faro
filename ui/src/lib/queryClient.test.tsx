import { screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMarketsOverview } from '../features/markets/useMarketsOverview.ts';
import type { MarketsOverviewResponse } from '../features/markets/types.ts';
import { renderWithQuery } from '../test/renderWithQuery.tsx';
import { shouldRetryQuery } from './queryClient.ts';

vi.mock('axios');

function OverviewConsumer({ label }: { label: string }) {
  const { data, loading } = useMarketsOverview();
  return <div data-testid={label}>{loading ? 'loading' : (data?.as_of ?? 'empty')}</div>;
}

describe('TanStack Query setup', () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockReset();
  });

  it('aborts an in-flight query signal when the component unmounts', async () => {
    let capturedSignal: AbortSignal | undefined;
    vi.mocked(axios.get).mockImplementation((_url, config) => {
      capturedSignal = config?.signal as AbortSignal | undefined;
      return new Promise(() => {});
    });

    const { unmount } = renderWithQuery(<OverviewConsumer label="single" />);

    await waitFor(() => expect(capturedSignal).toBeDefined());
    expect(capturedSignal?.aborted).toBe(false);

    unmount();

    expect(capturedSignal?.aborted).toBe(true);
  });

  it('deduplicates concurrent requests from two components sharing the same query key', async () => {
    const payload: MarketsOverviewResponse = { as_of: '2026-12-18T12:00:00Z', groups: [] };
    vi.mocked(axios.get).mockResolvedValue({ data: payload });

    renderWithQuery(
      <>
        <OverviewConsumer label="first" />
        <OverviewConsumer label="second" />
      </>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('first')).toHaveTextContent('2026-12-18T12:00:00Z');
      expect(screen.getByTestId('second')).toHaveTextContent('2026-12-18T12:00:00Z');
    });
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  it('retries transient errors once and never retries 4xx responses', () => {
    expect(shouldRetryQuery(0, { isAxiosError: true, response: { status: 404 } })).toBe(false);
    expect(shouldRetryQuery(0, { isAxiosError: true, response: { status: 422 } })).toBe(false);
    expect(shouldRetryQuery(0, { isAxiosError: true, response: { status: 503 } })).toBe(true);
    expect(shouldRetryQuery(1, { isAxiosError: true, response: { status: 503 } })).toBe(false);
    expect(shouldRetryQuery(0, new Error('Network Error'))).toBe(true);
    expect(shouldRetryQuery(1, new Error('Network Error'))).toBe(false);
  });
});
