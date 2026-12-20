import { NavLink, Outlet } from 'react-router';
import type { NavSection } from './navigation.ts';

/**
 * Shared frame for a section with sub-pages: the section title and a row of
 * link tabs. Each tab is a URL, so the browser back button and bookmarks work.
 */
export function SectionLayout({ section }: { section: NavSection }) {
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold text-ink">{section.label}</h1>
        <nav aria-label={`Secciones de ${section.label}`}>
          <ul className="flex gap-1 overflow-x-auto border-b border-hairline [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {section.tabs.map((tab) => (
              <li key={tab.to}>
                <NavLink
                  to={tab.to}
                  end
                  className={({ isActive }) =>
                    `-mb-px inline-flex whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium focus-ring ${
                      isActive
                        ? 'border-beam text-ink'
                        : 'border-transparent text-ink-secondary hover:text-ink'
                    }`
                  }
                >
                  {tab.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
