// Motion on the home grid. The page is laid out first; whatever then sits
// somewhere else than it did is moved back to where it was on screen and slides
// home from there. So adding, moving, resizing, resetting and undoing all move
// the same way, whoever caused it. Only transform and opacity change, which the
// browser animates without laying the page out again.

import { useLayoutEffect, useMemo, type RefObject } from 'react'

/** How far a tile is from its place in the grid. */
interface Shift {
  x: number
  y: number
  scale: number
  opacity: number
}
const HOME: Shift = { x: 0, y: 0, scale: 1, opacity: 1 }
const GONE: Shift = { x: 0, y: 0, scale: 0.86, opacity: 0 }
const HELD_SCALE = 1.03

interface Tile {
  el: HTMLElement
  /** Its place in the grid, without any motion. */
  x: number
  y: number
  w: number
  h: number
  from: Shift
  to: Shift
  run: Animation | null
}

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const frame = (s: Shift): Keyframe => ({ transform: `translate(${s.x}px, ${s.y}px) scale(${s.scale})`, opacity: s.opacity })

/** Where a tile is right now, part of the way through its animation or not. */
function shiftOf({ from, to, run }: Tile): Shift {
  const p = run?.effect?.getComputedTiming().progress ?? 1
  const mix = (k: keyof Shift) => from[k] + (to[k] - from[k]) * p
  return { x: mix('x'), y: mix('y'), scale: mix('scale'), opacity: mix('opacity') }
}

function animate(tile: Tile, from: Shift, to: Shift, duration: string, done?: () => void): void {
  tile.run?.cancel()
  tile.from = from
  tile.to = to
  tile.run = null
  if (still()) return done?.()
  const run = tile.el.animate([frame(from), frame(to)], { duration: parseFloat(token(duration)), easing: token('--ease') })
  tile.run = run
  run.onfinish = () => {
    tile.run = null
    done?.()
  }
}

class GridMotion {
  private tiles = new Map<string, Tile>()
  private held: { id: string; x: number; y: number } | null = null
  private size = ''
  private scrolled = 0

  constructor(private grid: RefObject<HTMLElement>) {}

  /** Keeps a tile under the pointer, at x and y in the grid, until it is let go. */
  hold(id: string, x: number, y: number): void {
    const tile = this.tiles.get(id)
    if (tile && this.held?.id !== id) {
      tile.run?.cancel()
      tile.run = null
    }
    this.held = { id, x, y }
    if (tile) this.follow(tile, this.held)
  }

  letGo(): void {
    const tile = this.held && this.tiles.get(this.held.id)
    const from = tile && this.where(this.held!.id, tile)
    this.held = null
    if (!tile || !from) return
    tile.el.style.transform = ''
    animate(tile, from, HOME, '--slow', () => (tile.el.style.zIndex = ''))
  }

  private follow(tile: Tile, at: { x: number; y: number }): void {
    tile.el.style.zIndex = '3'
    tile.el.style.transform = `translate(${at.x - tile.x}px, ${at.y - tile.y}px) scale(${HELD_SCALE})`
  }

  private where(id: string, tile: Tile): Shift {
    return this.held?.id === id ? { x: this.held.x - tile.x, y: this.held.y - tile.y, scale: HELD_SCALE, opacity: 1 } : shiftOf(tile)
  }

  /** Call while rendering, when the page is still as it was. */
  look(): void {
    this.scrolled = this.grid.current?.parentElement?.scrollTop ?? 0
  }

  /** Call after every render, before the browser paints. */
  settle(): void {
    const grid = this.grid.current
    const scroller = grid?.parentElement
    if (!grid || !scroller) return
    const size = `${scroller.clientWidth} ${scroller.clientHeight}`
    const first = !this.size
    // A new window size moves everything at once. Sliding there would only look like lag.
    const jump = size !== this.size
    this.size = size

    const now = [...grid.querySelectorAll<HTMLElement>('[data-widget]')].map((el) => ({ id: el.dataset.widget!, el, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }))
    // A page that got shorter may have been scrolled back, and took everything on it along.
    const slipped = scroller.scrollTop - this.scrolled
    const added: Tile[] = []
    const next = new Map<string, Tile>()
    for (const { id, ...at } of now) {
      const old = this.tiles.get(id)
      const was = old && shiftOf(old)
      // What is on screen stays where it is: the same spot, seen from the new place.
      const from = old && was && (old.x !== at.x || old.y !== at.y || slipped) ? { ...was, x: old.x + was.x - at.x, y: old.y + was.y - at.y + slipped } : null
      const tile: Tile = Object.assign(old ?? { from: HOME, to: HOME, run: null }, at)
      next.set(id, tile)
      if (this.held?.id === id) this.follow(tile, this.held)
      else if (!old) {
        if (!first) animate(tile, GONE, HOME, '--slow')
        added.push(tile)
      } else if (from && jump) {
        tile.run?.cancel()
        tile.run = null
      } else if (from) {
        animate(tile, from, HOME, '--slow')
        if (tile.el === document.activeElement) this.reveal(tile, scroller)
      }
    }
    for (const [id, tile] of this.tiles) if (!next.has(id)) this.remove(grid, id, tile, slipped)
    this.tiles = next
    if (!first && added.length === 1) this.reveal(added[0], scroller)
  }

  /** The page has already dropped it. It is put back for as long as it takes to shrink away. */
  private remove(grid: HTMLElement, id: string, tile: Tile, slipped: number): void {
    const from = this.where(id, tile)
    from.y += slipped
    if (this.held?.id === id) this.held = null
    const { el } = tile
    if (still()) return
    el.removeAttribute('data-widget')
    el.setAttribute('inert', '')
    el.setAttribute('aria-hidden', 'true')
    Object.assign(el.style, { position: 'absolute', left: `${tile.x}px`, top: `${tile.y}px`, width: `${tile.w}px`, height: `${tile.h}px`, transform: '', zIndex: '' })
    grid.append(el)
    animate(tile, from, { ...from, scale: GONE.scale, opacity: 0 }, '--med', () => el.remove())
  }

  private reveal(tile: Tile, scroller: HTMLElement): void {
    const covered = parseFloat(getComputedStyle(scroller).scrollPaddingBottom) || 0
    const bottom = tile.y + tile.h + covered - scroller.clientHeight
    const top = Math.min(Math.max(scroller.scrollTop, bottom), tile.y)
    if (top !== scroller.scrollTop) scroller.scrollTo({ top, behavior: still() ? 'instant' : 'smooth' })
  }
}

export function useGridMotion(grid: RefObject<HTMLElement>): Pick<GridMotion, 'hold' | 'letGo'> {
  const motion = useMemo(() => new GridMotion(grid), [grid])
  motion.look()
  useLayoutEffect(() => motion.settle())
  return motion
}
