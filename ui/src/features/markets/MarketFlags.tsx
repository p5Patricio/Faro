import { CA, CN, HK, MX, US } from 'country-flag-icons/react/3x2';

const FLAGS = { US, MX, CA, CN, HK } as const;
type FlagCode = keyof typeof FLAGS;

// Each index group is one market: its flag(s) go in the group header.
const GROUP_FLAGS: Record<string, FlagCode[]> = {
  indices_us: ['US'],
  indices_mx: ['MX'],
  indices_ca: ['CA'],
  indices_cn: ['CN', 'HK'],
};

// Currency pairs and US rates belong to the countries they link; keyed by the stable ticker.
const ITEM_FLAGS: Record<string, FlagCode[]> = {
  'MXN=X': ['US', 'MX'],
  'CNY=X': ['US', 'CN'],
  'CAD=X': ['US', 'CA'],
  '^TNX': ['US'],
  '^IRX': ['US'],
};

/**
 * Flags next to a market group title or an instrument name. Decorative on purpose:
 * the visible text already names the country, so screen readers skip them. They are
 * SVG, not emoji, because Windows draws flag emoji as two plain letters.
 */
export function MarketFlags({ groupKey, ticker }: { groupKey?: string; ticker?: string }) {
  const codes = (ticker ? ITEM_FLAGS[ticker] : undefined) ?? (groupKey ? GROUP_FLAGS[groupKey] : undefined);
  if (!codes) return null;
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-1">
      {codes.map((code) => {
        const Flag = FLAGS[code];
        return <Flag key={code} data-flag={code} className="h-3 w-[18px] rounded-[2px] ring-1 ring-hairline/70" />;
      })}
    </span>
  );
}
