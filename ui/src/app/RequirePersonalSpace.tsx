import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { DEFAULT_SPACE, useFinanceSpace } from '../features/finance/space.ts';

/** Markets and settings belong to the personal space; any other space is sent back to Home. */
export function RequirePersonalSpace({ children }: { children: ReactNode }) {
  const { space } = useFinanceSpace();
  return space === DEFAULT_SPACE ? children : <Navigate to="/" replace />;
}
