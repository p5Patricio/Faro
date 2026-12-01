// The treemap layout runs in percent, but a sector header is text: it needs a
// fixed number of CSS pixels, whatever the chart size is.
export const GROUP_HEADER_PX = 16;
const GROUP_HEADER_MIN_WIDTH_PX = 64; // narrower than this the sector name is unreadable
const GROUP_MIN_ROOM_BELOW_HEADER_PX = 10; // the tiles keep at least this much under the header

export function groupHeaderFits(widthPx: number, heightPx: number): boolean {
  return widthPx >= GROUP_HEADER_MIN_WIDTH_PX && heightPx >= GROUP_HEADER_PX + GROUP_MIN_ROOM_BELOW_HEADER_PX;
}
