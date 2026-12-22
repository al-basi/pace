// Where widgets land on the home grid. The browser places them (CSS grid, dense
// flow); this repeats its rule so a drag can ask "what if" before the page changes.

export interface Size {
  w: number
  h: number
}
export interface Cell {
  col: number
  row: number
}

/** The first free place for each widget in turn, scanning rows from the top. */
export function pack(sizes: Size[], columns: number): Cell[] {
  const taken: boolean[][] = []
  const free = (col: number, row: number, w: number, h: number) => {
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) if (taken[r]?.[c]) return false
    return true
  }
  return sizes.map(({ w: wide, h }) => {
    const w = Math.min(wide, columns)
    for (let row = 0; ; row++) {
      for (let col = 0; col + w <= columns; col++) {
        if (!free(col, row, w, h)) continue
        for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) (taken[r] ??= [])[c] = true
        return { col, row }
      }
    }
  })
}

const cellAt = (others: Size[], held: Size, index: number, columns: number) => pack([...others.slice(0, index), held], columns)[index]

/** The place in the order that puts `held` closest to `target`. Equal places keep the order as it is. */
export function indexNear(others: Size[], held: Size, target: Cell, columns: number, current: number): number {
  let best = current
  let bestScore = Infinity
  for (let i = 0; i <= others.length; i++) {
    const at = cellAt(others, held, i, columns)
    const score = Math.hypot(at.col - target.col, at.row - target.row) + Math.abs(i - current) / 1000
    if (score < bestScore) {
      best = i
      bestScore = score
    }
  }
  return best
}

/** The place in the order that moves widget `index` one step in a direction, or `index` when there is none. */
export function indexToward(sizes: Size[], index: number, dir: Cell, columns: number): number {
  const others = sizes.filter((_, i) => i !== index)
  const from = cellAt(others, sizes[index], index, columns)
  let best = index
  let bestScore = Infinity
  for (let i = 0; i <= others.length; i++) {
    const at = cellAt(others, sizes[index], i, columns)
    const along = (at.col - from.col) * dir.col + (at.row - from.row) * dir.row
    if (along <= 0) continue
    const across = Math.abs((at.col - from.col) * dir.row) + Math.abs((at.row - from.row) * dir.col)
    const score = along + across * 3 + Math.abs(i - index) / 1000
    if (score < bestScore) {
      best = i
      bestScore = score
    }
  }
  return best
}
