import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from './app/AppShell.tsx';
import { HomePage } from './features/home/HomePage.tsx';
import { MarketsPage } from './features/markets-detail/MarketsPage.tsx';
import { FinanceDashboard } from './features/finance/FinanceDashboard.tsx';
import { TelegramPage } from './features/telegram/TelegramPage.tsx';

// Code-split large or secondary views behind lazy+Suspense so initial load
// stays lean (echarts alone is ~1MB).
const HeatmapDashboard = lazy(() =>
  import('./features/heatmap/HeatmapDashboard.tsx').then((module) => ({ default: module.HeatmapDashboard })),
);
const MarketsOverview = lazy(() =>
  import('./features/markets/MarketsOverview.tsx').then((module) => ({ default: module.MarketsOverview })),
);
const InvestmentsDashboard = lazy(() =>
  import('./features/investments/InvestmentsDashboard.tsx').then((module) => ({
    default: module.InvestmentsDashboard,
  })),
);
const MacroOverview = lazy(() =>
  import('./features/macro/MacroOverview.tsx').then((module) => ({ default: module.MacroOverview })),
);

function RouteLoadingState({ height }: { height: number }) {
  return (
    <div
      style={{ height }}
      aria-busy="true"
      aria-label="Cargando sección"
      className="flex items-center justify-center rounded-lg border border-hairline/60 bg-inset text-xs text-ink-muted"
    >
      Cargando…
    </div>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/mercados" element={<MarketsPage />} />
        <Route
          path="/panorama"
          element={
            <Suspense fallback={<RouteLoadingState height={420} />}>
              <MarketsOverview />
            </Suspense>
          }
        />
        <Route
          path="/macro"
          element={
            <Suspense fallback={<RouteLoadingState height={420} />}>
              <MacroOverview />
            </Suspense>
          }
        />
        <Route
          path="/mapa-de-calor"
          element={
            <Suspense fallback={<RouteLoadingState height={560} />}>
              <HeatmapDashboard />
            </Suspense>
          }
        />
        <Route path="/finanzas" element={<FinanceDashboard />} />
        <Route
          path="/inversiones"
          element={
            <Suspense fallback={<RouteLoadingState height={420} />}>
              <InvestmentsDashboard />
            </Suspense>
          }
        />
        <Route path="/telegram" element={<TelegramPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

export default App;
