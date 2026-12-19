/** Panel width; the app shell reads it to push the page content aside by the same amount. */
export const STAGGERED_MENU_PANEL_WIDTH = 'clamp(260px, 32vw, 360px)';

export interface StaggeredMenuItem {
  label: string;
  ariaLabel: string;
  link: string;
}
