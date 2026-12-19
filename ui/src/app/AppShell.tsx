import { Suspense, lazy, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { IconMenu2, IconMoon, IconSun, IconX } from '@tabler/icons-react';
import SquishSwitch from '../components/reactbits/SquishSwitch.tsx';
import {
  STAGGERED_MENU_PANEL_WIDTH,
  type StaggeredMenuItem,
} from '../components/reactbits/staggeredMenuConstants.ts';
import WarmTooltip, { WarmTooltipGroup, type WarmTooltipGroupHandle } from '../components/reactbits/WarmTooltip.tsx';
import { IconButton } from '../components/ui/IconButton.tsx';
import { readCssColor, useTheme, type Theme } from '../lib/theme.ts';
import { useMediaQuery } from '../lib/useMediaQuery.ts';
import { useReducedMotion } from '../lib/useReducedMotion.ts';

const SlicedWaves = lazy(() => import('../components/reactbits/SlicedWaves.tsx'));
const StaggeredMenu = lazy(() => import('../components/reactbits/StaggeredMenu.tsx'));

// From here up the page is wide enough to sit next to the menu panel; below it the panel overlays.
const PUSH_CONTENT_QUERY = '(min-width: 768px)';

const NAV_ITEMS: StaggeredMenuItem[] = [
  { label: 'Inicio', ariaLabel: 'Inicio', link: '/' },
  { label: 'Mercados', ariaLabel: 'Mercados', link: '/mercados' },
  { label: 'Panorama', ariaLabel: 'Panorama', link: '/panorama' },
  { label: 'Macro', ariaLabel: 'Macro', link: '/macro' },
  { label: 'Mapa de calor', ariaLabel: 'Mapa de calor', link: '/mapa-de-calor' },
  { label: 'Finanzas', ariaLabel: 'Finanzas', link: '/finanzas' },
  { label: 'Inversiones', ariaLabel: 'Inversiones', link: '/inversiones' },
  { label: 'Telegram', ariaLabel: 'Telegram', link: '/telegram' },
];

interface WavePalette {
  color1: string;
  color2: string;
  color3: string;
}

function resolveWavePalette(theme: Theme): WavePalette {
  const domMatches = typeof document !== 'undefined' && document.documentElement.dataset.theme === theme;
  if (theme === 'light') {
    return {
      color1: '#ffffff',
      color2: domMatches ? readCssColor('--color-hairline', '#c7d2e5') : '#c7d2e5',
      color3: domMatches ? readCssColor('--color-cobalt', '#2453cc') : '#2453cc',
    };
  }
  return {
    color1: domMatches ? readCssColor('--color-cobalt', '#4472e6') : '#4472e6',
    color2: domMatches ? readCssColor('--color-hairline', '#2b3d68') : '#2b3d68',
    color3: domMatches ? readCssColor('--color-surface-2', '#16213f') : '#16213f',
  };
}

export function AppShell() {
  const { theme, setTheme, toggleTheme } = useTheme();
  const reducedMotion = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuMounted, setMenuMounted] = useState(false);
  const pushContent = useMediaQuery(PUSH_CONTENT_QUERY);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const themeSwitchRef = useRef<HTMLSpanElement>(null);
  const tooltipGroupRef = useRef<WarmTooltipGroupHandle>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const isLight = theme === 'light';
  const themeActionLabel = isLight ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro';
  const menuActionLabel = menuOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación';
  const menuTooltip = menuOpen ? 'Cerrar menú' : 'Abrir menú';
  const wavePalette = useMemo(() => resolveWavePalette(theme), [theme]);

  return (
    <WarmTooltipGroup ref={tooltipGroupRef} delay={150}>
      <div className="relative isolate min-h-screen bg-canvas text-ink">
        <div
          aria-hidden="true"
          data-testid="sliced-waves-bg"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <Suspense fallback={null}>
            <SlicedWaves
              color1={wavePalette.color1}
              color2={wavePalette.color2}
              color3={wavePalette.color3}
              speed={0.1}
              lightMode={isLight}
              opacity={isLight ? 0.22 : 0.32}
              fade={0.35}
              brightness={isLight ? 1.05 : 0.95}
              glow={isLight ? 0.45 : 0.7}
              grain={0.04}
              mouseInteraction={!reducedMotion}
              intro={!reducedMotion}
              paused={reducedMotion}
            />
          </Suspense>
        </div>

        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:border focus:border-cobalt/50 focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:text-ink"
        >
          Saltar al contenido
        </a>

        <header className="sticky top-0 z-50 border-b border-hairline/70 bg-surface/90 backdrop-blur-md">
          <div className="mx-auto flex w-full max-w-[2400px] items-center justify-between gap-3 px-4 py-3 md:px-6 xl:px-8 2xl:px-10">
            <div className="flex items-center gap-3">
              <IconButton
                ref={menuButtonRef}
                aria-label={menuActionLabel}
                tooltip={menuTooltip}
                aria-expanded={menuOpen}
                aria-controls="staggered-menu-panel"
                onClick={() => {
                  tooltipGroupRef.current?.reset();
                  setMenuMounted(true);
                  setMenuOpen((prev) => !prev);
                }}
                icon={
                  menuOpen ? (
                    <IconX aria-hidden="true" size={18} stroke={1.75} />
                  ) : (
                    <IconMenu2 aria-hidden="true" size={18} stroke={1.75} />
                  )
                }
              />

              <Link
                to="/"
                className="flex items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
              >
                <img
                  src="/brand/faro-logo.png"
                  alt=""
                  aria-hidden="true"
                  className="h-9 w-9 object-contain drop-shadow-[0_0_12px_rgba(242,179,58,0.28)]"
                />
                <span className="font-display text-lg font-semibold tracking-normal text-ink">
                  Faro
                </span>
              </Link>
            </div>

            <WarmTooltip
              content={themeActionLabel}
              side="bottom"
              surfaceColor="var(--color-ink)"
              inkColor="var(--color-canvas)"
            >
              <div className="flex items-center gap-2">
                <IconButton
                  aria-label={themeActionLabel}
                  tooltipDisabled
                  onClick={(event) => toggleTheme(event.currentTarget)}
                  icon={
                    isLight ? (
                      <IconSun aria-hidden="true" size={18} stroke={1.75} className="text-beam" />
                    ) : (
                      <IconMoon aria-hidden="true" size={18} stroke={1.75} className="text-beam" />
                    )
                  }
                />

                <span ref={themeSwitchRef} className="inline-flex items-center">
                  <SquishSwitch
                    checked={isLight}
                    onChange={(checked) => setTheme(checked ? 'light' : 'dark', themeSwitchRef.current)}
                    ariaLabel={themeActionLabel}
                    width={52}
                    height={28}
                    radius={14}
                    trackColor="var(--color-inset)"
                    trackOnColor="var(--color-cobalt)"
                    thumbColor="var(--color-beam)"
                    thumbOnColor="var(--color-surface)"
                  />
                </span>
              </div>
            </WarmTooltip>
          </div>
        </header>

        {menuMounted ? (
          <Suspense fallback={null}>
            <StaggeredMenu
              position="left"
              isFixed
              hideHeader
              modal={!pushContent}
              open={menuOpen}
              onOpenChange={setMenuOpen}
              excludeClickAwayRef={menuButtonRef}
              items={NAV_ITEMS}
              activeLink={location.pathname}
              displaySocials={false}
              displayItemNumbering
              colors={['var(--color-inset)', 'var(--color-surface-2)']}
              accentColor="var(--color-beam)"
              panelBackground="var(--color-surface)"
              panelInkColor="var(--color-ink)"
              panelBorderColor="var(--color-hairline)"
              onItemClick={(item, event) => {
                event.preventDefault();
                navigate(item.link);
              }}
            />
          </Suspense>
        ) : null}

        {/* Wide screens: the open panel pushes the page aside instead of covering it. */}
        <div
          data-testid="content-offset"
          className="pl-[var(--content-offset)] motion-safe:transition-[padding-left] motion-safe:duration-500 motion-safe:ease-out"
          style={{ '--content-offset': pushContent && menuOpen ? STAGGERED_MENU_PANEL_WIDTH : '0px' } as CSSProperties}
        >
          <main
            id="main"
            aria-label="Contenido principal"
            className="mx-auto w-full max-w-[2400px] space-y-5 px-4 py-5 md:px-6 xl:px-8 2xl:px-10"
          >
            <Outlet />
          </main>
        </div>
      </div>
    </WarmTooltipGroup>
  );
}
