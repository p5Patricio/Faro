import { useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { IconMenu2, IconMoon, IconSun, IconX } from '@tabler/icons-react';
import SquishSwitch from '../components/reactbits/SquishSwitch.tsx';
import StaggeredMenu, { type StaggeredMenuItem } from '../components/reactbits/StaggeredMenu.tsx';
import WarmTooltip, { WarmTooltipGroup } from '../components/reactbits/WarmTooltip.tsx';
import { IconButton } from '../components/ui/IconButton.tsx';
import { useTheme } from '../lib/theme.ts';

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

export function AppShell() {
  const { theme, setTheme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const isLight = theme === 'light';
  const themeActionLabel = isLight ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro';
  const menuActionLabel = menuOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación';

  return (
    <WarmTooltipGroup>
      <div className="min-h-screen bg-canvas text-ink">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:border focus:border-cobalt/50 focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:text-ink"
        >
          Saltar al contenido
        </a>

        <header className="sticky top-0 z-50 border-b border-hairline/70 bg-surface">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 md:px-6">
            <div className="flex items-center gap-3">
              <IconButton
                ref={menuButtonRef}
                aria-label={menuActionLabel}
                tooltip={menuOpen ? 'Cerrar menú' : 'Abrir menú de navegación'}
                aria-expanded={menuOpen}
                aria-controls="staggered-menu-panel"
                onClick={() => setMenuOpen((prev) => !prev)}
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
                  onClick={toggleTheme}
                  icon={
                    isLight ? (
                      <IconSun aria-hidden="true" size={18} stroke={1.75} className="text-beam" />
                    ) : (
                      <IconMoon aria-hidden="true" size={18} stroke={1.75} className="text-beam" />
                    )
                  }
                />

                <span className="inline-flex items-center">
                  <SquishSwitch
                    checked={isLight}
                    onChange={(checked) => setTheme(checked ? 'light' : 'dark')}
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

        <StaggeredMenu
          position="left"
          isFixed
          hideHeader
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

        <main id="main" aria-label="Contenido principal" className="mx-auto max-w-6xl space-y-5 px-4 py-5 md:px-6">
          <Outlet />
        </main>
      </div>
    </WarmTooltipGroup>
  );
}
