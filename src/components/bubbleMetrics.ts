/** Height reserved under each bubble for its name label. */
export const LABEL_H = 26
/** Same for a project bubble: project name, then builder name. */
export const PROJECT_LABEL_H = 39
/** Font size of the builder name under a project name. */
export const ownerFont = (cell: number) => (cell < 140 ? 10 : 12)
/** Largest outer cell (bubble + label) diameter. */
export const MAX_CELL = 220
/** Boards narrower than this (phones) pack the bubbles without names. */
export const COMPACT_W = 640
/** Circle diameter inside a cell: compact bubbles have no label, only a gap so shadows and stars stay apart. */
export const circleSize = (cell: number, compact: boolean, labelH = LABEL_H) => cell - (compact ? cell * 0.12 : labelH)
/** White rim of a soap bubble; thinner on tiny circles so the picture stays visible. */
export const rimSize = (d: number) => Math.min(5, d * 0.1)
/** Tier stars: their size, and how far from the centre they sit so they stay clear of the name. */
export function starMetrics(d: number) {
  const size = Math.round(Math.max(Math.min(11, d * 0.3), Math.min(18, d * 0.2)))
  return { size, radius: d / 2 - size * 0.2 }
}
