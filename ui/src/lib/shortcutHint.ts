interface NavigatorWithUserAgentData extends Navigator {
  userAgentData?: { platform?: string };
}

/** True on macOS / iOS, where the command key (⌘) is the primary shortcut modifier. */
export function isApplePlatform(nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  if (!nav) return false;
  const platform = (nav as NavigatorWithUserAgentData).userAgentData?.platform ?? nav.platform ?? '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** Primary modifier label for shortcut hints: "⌘" on Apple platforms, "Ctrl" elsewhere. */
export function modifierKeyLabel(nav?: Navigator): string {
  return isApplePlatform(nav) ? '⌘' : 'Ctrl';
}

/** Compact shortcut hint, e.g. "⌘ K" or "Ctrl K". */
export function shortcutHint(key: string, nav?: Navigator): string {
  return `${modifierKeyLabel(nav)} ${key}`;
}
