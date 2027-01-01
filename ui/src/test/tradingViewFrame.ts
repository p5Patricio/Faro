/** Settings a TradingView frame was opened with (they travel in the URL hash). */
export function frameConfig(frame: Element): Record<string, unknown> {
  return JSON.parse(decodeURIComponent(new URL((frame as HTMLIFrameElement).src).hash.slice(1)));
}
