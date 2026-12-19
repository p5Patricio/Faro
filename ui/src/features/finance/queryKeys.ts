/** Query keys for the finance endpoints added with the redesign; same `['finance', space, ...]` root. */
export const financeKeys = {
  trend: (space: string, month: string, months: number) => ['finance', space, 'trend', month, months] as const,
};
