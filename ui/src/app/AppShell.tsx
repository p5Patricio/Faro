import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { IconMoon, IconSearch, IconSun } from '@tabler/icons-react';
import { useFinanceSpace } from '../features/finance/space.ts';
import { useTheme } from '../lib/theme.ts';
import { CommandPalette } from './CommandPalette.tsx';
import { sectionFor, sectionsFor } from './navigation.ts';

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 rounded-lg px-2 focus-ring">
      <img src="/brand/faro-logo.png" alt="" aria-hidden="true" className="h-8 w-8 object-contain" />
      <span className="font-display text-lg font-semibold text-ink">Faro</span>
    </Link>
  );
}

function ThemeButton({ compact = false }: { compact?: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';
  const label = isLight ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro';
  const Icon = isLight ? IconMoon : IconSun;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => toggleTheme(event.currentTarget)}
      className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-secondary hover:bg-surface-2 hover:text-ink focus-ring touch-target"
    >
      <Icon aria-hidden="true" size={18} stroke={1.75} />
      {compact ? null : <span>{isLight ? 'Tema oscuro' : 'Tema claro'}</span>}
    </button>
  );
}

function SpaceSelect({ compact = false }: { compact?: boolean }) {
  const { space, spaces, selectable, setSpace } = useFinanceSpace();
  if (!selectable) return null;
  return (
    <label className={compact ? 'block' : 'block space-y-1 px-3'}>
      <span className={compact ? 'sr-only' : 'text-xs text-ink-muted'}>Espacio</span>
      <select
        value={space}
        onChange={(event) => setSpace(event.target.value)}
        className={`${compact ? 'max-w-[9rem]' : 'w-full'} rounded-lg border border-hairline bg-surface-2 px-2 py-1.5 text-sm text-ink focus-ring`}
      >
        {spaces.map((item) => (
          <option key={item.slug} value={item.slug}>
            {item.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AppShell() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const location = useLocation();
  const current = sectionFor(location.pathname);
  const { space } = useFinanceSpace();
  const sections = sectionsFor(space);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:border focus:border-cobalt/50 focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:text-ink"
      >
        Saltar al contenido
      </a>

      {/* Wide screens: a fixed sidebar, every section one click away. */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-56 flex-col gap-1 border-r border-hairline bg-surface px-3 py-4 md:flex">
        <Brand />
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="mt-4 mb-2 flex items-center gap-2 rounded-lg border border-hairline bg-inset px-3 py-2 text-sm text-ink-muted hover:text-ink focus-ring"
        >
          <IconSearch aria-hidden="true" size={16} />
          <span className="flex-1 text-left">Ir a…</span>
          <kbd className="text-xs">Ctrl K</kbd>
        </button>
        <nav aria-label="Navegación principal">
          <ul className="space-y-1">
            {sections.map((section) => {
              const Icon = section.icon;
              const active = section === current;
              return (
                <li key={section.to}>
                  <NavLink
                    to={section.to}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium focus-ring ${
                      active ? 'bg-beam text-canvas' : 'text-ink-secondary hover:bg-surface-2 hover:text-ink'
                    }`}
                  >
                    <Icon aria-hidden="true" size={18} stroke={1.75} />
                    {section.label}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="flex-1" />
        <SpaceSelect />
        <ThemeButton />
      </aside>

      {/* Narrow screens: a slim top bar and a bottom tab bar. */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-hairline bg-surface px-3 py-2 md:hidden">
        <Brand />
        <div className="flex items-center gap-1">
          <SpaceSelect compact />
          <button
            type="button"
            aria-label="Ir a"
            onClick={() => setPaletteOpen(true)}
            className="rounded-lg p-2 text-ink-secondary focus-ring touch-target"
          >
            <IconSearch aria-hidden="true" size={18} />
          </button>
          <ThemeButton compact />
        </div>
      </header>

      <main
        id="main"
        aria-label="Contenido principal"
        className="mx-auto w-full max-w-[2400px] space-y-5 px-4 py-5 pb-24 md:pb-5 md:pl-[calc(14rem+1.5rem)] md:pr-6 xl:pr-8"
      >
        <Outlet />
      </main>

      <nav
        aria-label="Navegación inferior"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-surface md:hidden"
      >
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))` }}>
          {sections.map((section) => {
            const Icon = section.icon;
            const active = section === current;
            return (
              <li key={section.to}>
                <NavLink
                  to={section.to}
                  aria-current={active ? 'page' : undefined}
                  className={`flex flex-col items-center gap-0.5 py-2 text-xs focus-ring ${
                    active ? 'text-beam' : 'text-ink-secondary'
                  }`}
                >
                  <Icon aria-hidden="true" size={20} stroke={1.75} />
                  {section.label}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
