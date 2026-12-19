import { useEffect, useState } from 'react';

const hasMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

/** Reactively tracks a CSS media query. `false` where `matchMedia` does not exist (jsdom, SSR). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => hasMatchMedia() && Boolean(window.matchMedia(query)?.matches));

  useEffect(() => {
    if (!hasMatchMedia()) return undefined;
    const media = window.matchMedia(query);
    if (!media) return undefined;
    const onChange = () => setMatches(media.matches);
    onChange();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    return undefined;
  }, [query]);

  return matches;
}
