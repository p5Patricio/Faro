import type { ComponentType } from 'react';
import { IconChartLine, IconHome, IconSettings, IconWallet } from '@tabler/icons-react';

export interface NavTab {
  label: string;
  to: string;
}

export interface NavSection {
  label: string;
  to: string;
  icon: ComponentType<{ size?: number; stroke?: number; className?: string; 'aria-hidden'?: boolean | 'true' }>;
  tabs: NavTab[];
}

/** The four top-level sections. Every page of the app lives under one of them. */
export const NAV_SECTIONS: NavSection[] = [
  { label: 'Inicio', to: '/', icon: IconHome, tabs: [] },
  {
    label: 'Dinero',
    to: '/dinero',
    icon: IconWallet,
    tabs: [
      { label: 'Finanzas', to: '/dinero' },
      { label: 'Inversiones', to: '/dinero/inversiones' },
    ],
  },
  {
    label: 'Mercados',
    to: '/mercados',
    icon: IconChartLine,
    tabs: [
      { label: 'Señales', to: '/mercados' },
      { label: 'Panorama', to: '/mercados/panorama' },
      { label: 'Macro', to: '/mercados/macro' },
      { label: 'Mapa de calor', to: '/mercados/mapa-de-calor' },
    ],
  },
  { label: 'Ajustes', to: '/ajustes', icon: IconSettings, tabs: [] },
];

/** Old URLs (before the four-section layout) and where they live now. */
export const LEGACY_REDIRECTS: Record<string, string> = {
  '/finanzas': '/dinero',
  '/inversiones': '/dinero/inversiones',
  '/panorama': '/mercados/panorama',
  '/macro': '/mercados/macro',
  '/mapa-de-calor': '/mercados/mapa-de-calor',
  '/telegram': '/ajustes',
};

export interface Destination {
  label: string;
  hint: string;
  to: string;
}

/** Flat list for the quick-jump palette: each section, plus each of its tabs. */
export const DESTINATIONS: Destination[] = NAV_SECTIONS.flatMap((section) =>
  section.tabs.length === 0
    ? [{ label: section.label, hint: 'Sección', to: section.to }]
    : section.tabs.map((tab) => ({ label: tab.label, hint: section.label, to: tab.to })),
);

export function sectionFor(pathname: string): NavSection {
  const match = NAV_SECTIONS.filter((section) => section.to !== '/').find(
    (section) => pathname === section.to || pathname.startsWith(`${section.to}/`),
  );
  return match ?? NAV_SECTIONS[0];
}
