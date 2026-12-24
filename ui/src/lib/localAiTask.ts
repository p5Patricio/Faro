import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

/** A task of the AI that runs on this computer, as every local AI endpoint reports it. */
export interface LocalAiJob {
  status: 'running' | 'done' | 'canceled' | 'failed';
  done: number;
  total: number;
  error: string | null;
  /** Whether the memory was given back; `null` if the model never started. */
  released: boolean | null;
}

export interface LocalAiState<TJob extends LocalAiJob = LocalAiJob> {
  pending: number;
  /** `null` while a task runs. */
  local_ai: { ready: boolean; reasons: string[]; model: string } | null;
  job: TJob | null;
}

const POLL_MS = 2000;

/** GET reads the state, POST starts the task and DELETE stops it, all on `url`. */
export function useLocalAiTask<TJob extends LocalAiJob>(url: string, queryKey: readonly unknown[], params?: Record<string, string>) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const state = useQuery<LocalAiState<TJob>>({
    queryKey,
    retry: false,
    queryFn: async ({ signal }) => (await axios.get<LocalAiState<TJob>>(url, { params, signal })).data,
    refetchInterval: (query) => (query.state.data?.job?.status === 'running' ? POLL_MS : false),
  });
  const start = useMutation({ mutationFn: () => axios.post(url, null, { params }), onSettled: refresh });
  const cancel = useMutation({ mutationFn: () => axios.delete(url), onSettled: refresh });
  return { state: state.data, start, cancel };
}
