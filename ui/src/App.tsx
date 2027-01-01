import { Suspense, lazy, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from './app/AppShell.tsx';
import { RequirePersonalSpace } from './app/RequirePersonalSpace.tsx';
import { SectionLayout } from './app/SectionLayout.tsx';
import { LEGACY_REDIRECTS, NAV_SECTIONS } from './app/navigation.ts';

// Code-split every route behind lazy+Suspense so the initial bundle stays lean.
const HomePage = lazy(() =>
  import('./features/home/HomePage.tsx').then((module) => ({ default: module.HomePage })),
);
const MarketsPage = lazy(() =>
  import('./features/markets-detail/MarketsPage.tsx').then((module) => ({ default: module.MarketsPage })),
);
const BotLabPage = lazy(() =>
  import('./features/bot-lab/BotLabPage.tsx').then((module) => ({ default: module.BotLabPage })),
);
const JournalPage = lazy(() =>
  import('./features/journal/JournalPage.tsx').then((module) => ({ default: module.JournalPage })),
);
const EtfGuidePage = lazy(() =>
  import('./features/etf-guide/EtfGuidePage.tsx').then((module) => ({ default: module.EtfGuidePage })),
);
const SimulatorPage = lazy(() =>
  import('./features/simulator/SimulatorPage.tsx').then((module) => ({ default: module.SimulatorPage })),
);
const HeatmapPage = lazy(() =>
  import('./features/heatmap/HeatmapPage.tsx').then((module) => ({ default: module.HeatmapPage })),
);
const ScreenerPage = lazy(() =>
  import('./features/screener/ScreenerPage.tsx').then((module) => ({ default: module.ScreenerPage })),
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
const MacroPage = lazy(() =>
  import('./features/macro/MacroPage.tsx').then((module) => ({ default: module.MacroPage })),
);
const SettingsPage = lazy(() =>
  import('./features/settings/SettingsPage.tsx').then((module) => ({ default: module.SettingsPage })),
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

function page(element: ReactNode, height = 420) {
  return <Suspense fallback={<RouteLoadingState height={height} />}>{element}</Suspense>;
}

const MONEY = NAV_SECTIONS.find((section) => section.to === '/dinero')!;
const MARKETS = NAV_SECTIONS.find((section) => section.to === '/mercados')!;

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={page(<HomePage />)} />
        <Route path="/dinero" element={<SectionLayout section={MONEY} />}>
          <Route index element={page(<FinanceDashboard />)} />
          <Route path="inversiones" element={page(<InvestmentsDashboard />)} />
        </Route>
        <Route
          path="/mercados"
          element={
            <RequirePersonalSpace>
              <SectionLayout section={MARKETS} />
            </RequirePersonalSpace>
          }
        >
          <Route index element={page(<MarketsPage />)} />
          <Route path="panorama" element={page(<MarketsOverview />)} />
          <Route path="macro" element={page(<MacroPage />)} />
          <Route path="mapa-de-calor" element={page(<HeatmapPage />, 560)} />
          <Route path="buscador" element={page(<ScreenerPage />, 560)} />
          <Route path="etfs" element={page(<EtfGuidePage />)} />
          <Route path="simulador" element={page(<SimulatorPage />)} />
          <Route path="bots" element={page(<BotLabPage />)} />
          <Route path="diario" element={page(<JournalPage />)} />
        </Route>
        <Route path="/ajustes" element={<RequirePersonalSpace>{page(<SettingsPage />)}</RequirePersonalSpace>} />
        {Object.entries(LEGACY_REDIRECTS).map(([from, to]) => (
          <Route key={from} path={from} element={<Navigate to={to} replace />} />
        ))}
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
