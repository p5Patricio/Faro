import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from './app/AppShell.tsx';

// Code-split every route behind lazy+Suspense so the initial bundle stays lean.
const HomePage = lazy(() =>
  import('./features/home/HomePage.tsx').then((module) => ({ default: module.HomePage })),
);
const MarketsPage = lazy(() =>
  import('./features/markets-detail/MarketsPage.tsx').then((module) => ({ default: module.MarketsPage })),
);
const HeatmapDashboard = lazy(() =>
  import('./features/heatmap/HeatmapDashboard.tsx').then((module) => ({ default: module.HeatmapDashboard })),
);
const MarketsOverview = lazy(() =>
  import('./features/markets/MarketsOverview.tsx').then((module) => ({ default: module.MarketsOverview })),
);
const FinanceDashboard = lazy(() =>
  import('./features/finance/FinanceDashboard.tsx').then((module) => ({ default: module.FinanceDashboard })),
);
const InvestmentsDashboard = lazy(() =>
  import('./features/investments/InvestmentsDashboard.tsx').then((module) => ({
    default: module.InvestmentsDashboard,
  })),
);
const MacroOverview = lazy(() =>
  import('./features/macro/MacroOverview.tsx').then((module) => ({ default: module.MacroOverview })),
);
const TelegramPage = lazy(() =>
  import('./features/telegram/TelegramPage.tsx').then((module) => ({ default: module.TelegramPage })),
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
        <Route
          path="/"
          element={
            <Suspense fallback={<RouteLoadingState height={420} />}>
              <HomePage />
            </Suspense>
          }
        />
        <Route
          path="/mercados"
          element={
            <Suspense fallback={<RouteLoadingState height={420} />}>
              <MarketsPage />
            </Suspense>
          }
        />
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
        <Route
          path="/finanzas"
          element={
            <Suspense fallback={<RouteLoadingState height={420} />}>
              <FinanceDashboard />
            </Suspense>
          }
        />
        <Route
          path="/inversiones"
          element={
            <Suspense fallback={<RouteLoadingState height={420} />}>
              <InvestmentsDashboard />
            </Suspense>
          }
        />
        <Route
          path="/telegram"
          element={
            <Suspense fallback={<RouteLoadingState height={420} />}>
              <TelegramPage />
            </Suspense>
          }
        />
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
