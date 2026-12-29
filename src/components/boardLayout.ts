/** Offset-row grid that fills the board: the biggest cell at which everyone fits without scrolling. */
import { COMPACT_W, MAX_CELL } from './bubbleMetrics'

/** Below this cell size two label lines leave too little circle: the board turns compact. */
const MIN_NAMED = 70
/** Stars hang a little below the last row. */
const BOTTOM = 6

export interface Grid {
  /** Name only. */
  compact: boolean
  cell: number
  cols: number
  /** Distance between neighbours in a row, and between row centres. */
  pitchX: number
  pitch: number
  height: number
}

function fit(count: number, width: number, height: number, compact: boolean): Grid {
  const room = height - BOTTOM
  let cell = 0
  let cols = 1
  for (let c = 1; c <= 80; c++) {
    const rows = Math.ceil(count / c)
    // Odd rows are shifted by half a cell.
    const size = Math.min(width / (c + 0.5), room / rows, MAX_CELL)
    if (size > cell) {
      cell = size
      cols = c
    }
  }
  cell = Math.max(1, Math.floor(cell))
  const rows = Math.ceil(count / cols)
  // Spare room spreads the bubbles out, up to a limit.
  const spread = compact ? 1 : 1.3
  const pitch = Math.max(cell, Math.min(cell * spread, (room - cell) / Math.max(rows - 1, 1)))
  const pitchX = Math.max(cell, Math.min(cell * spread, width / (cols + 0.5)))
  return { compact, cell, cols, pitchX, pitch, height }
}

export function boardLayout(total: number, width: number, height: number): Grid {
  if (width >= COMPACT_W) {
    const named = fit(total, width, height, false)
    if (named.cell >= MIN_NAMED) return named
  }
  return fit(total, width, height, true)
}

/** Centre of every bubble, in reading order. */
export function placeBubbles(grid: Grid, keys: string[], width: number) {
  const { cell, cols, pitchX, pitch, height } = grid
  const count = keys.length
  const rows = Math.ceil(count / cols)
  const top = Math.max(0, (height - BOTTOM - ((rows - 1) * pitch + cell)) / 2)
  return new Map(
    keys.map((key, i) => {
      const row = Math.floor(i / cols)
      const inRow = row === rows - 1 ? count - row * cols : cols
      // A short last row stays on the same columns as full rows, so it nests in the gaps above.
      const start = Math.floor((cols - inRow) / 2)
      const shift = row % 2 ? pitchX / 4 : -pitchX / 4
      const x = width / 2 + shift + (i - row * cols + start - (cols - 1) / 2) * pitchX
      return [key, { x, y: top + cell / 2 + row * pitch }]
    }),
  )
}
