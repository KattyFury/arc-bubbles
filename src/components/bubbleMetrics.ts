/** Height reserved under each bubble for its two label lines: name, then points (people) or builder name (projects). */
export const LABEL_H = 39
/** Font size of the first line, and of the second. */
export const nameFont = (cell: number) => (cell < 60 ? 9 : cell < 84 ? 10 : cell < 140 ? 12 : 15)
export const ownerFont = (cell: number) => (cell < 140 ? 10 : 12)
/** Largest outer cell (bubble + label) diameter. */
export const MAX_CELL = 220
/** Boards narrower than this (phones) show one label line, the name, so everyone still fits on the screen. */
export const COMPACT_W = 640
/** Circle diameter inside a cell: what the label leaves. */
export const circleSize = (cell: number, compact: boolean) => cell - (compact ? nameFont(cell) + 6 : LABEL_H)
/** White rim of a soap bubble; thinner on tiny circles so the picture stays visible. */
export const rimSize = (d: number) => Math.min(5, d * 0.1)
/** Tier stars: their size, and how far from the centre they sit so they stay clear of the name. */
export function starMetrics(d: number) {
  const size = Math.round(Math.max(Math.min(11, d * 0.3), Math.min(18, d * 0.2)))
  return { size, radius: d / 2 - size * 0.2 }
}
