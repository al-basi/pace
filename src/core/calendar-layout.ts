// Where things go in the calendar: columns for events that overlap, lanes for
// bars that span days, and what a drag does to a start and an end.

import { DAY, addDays, atTime, dayKey, minutesOfDay } from './time'

export interface Span {
  start: number
  end: number
}

/** Moves what the clock shows, so 10:00 stays 10:00 across a daylight-saving change. */
export function shiftClock(ms: number, days: number, minutes: number, tz: string): number {
  if (!days && !minutes) return ms
  const total = minutesOfDay(ms, tz) + minutes
  const over = Math.floor(total / 1440)
  return atTime(addDays(dayKey(ms, tz), days + over), total - over * 1440, tz)
}

/** An event keeps its length, one of a day or more keeps the clock time it ends at. */
export function moveSpan(s: Span, days: number, minutes: number, tz: string): Span {
  const start = shiftClock(s.start, days, minutes, tz)
  const length = s.end - s.start
  return { start, end: length < DAY ? start + length : shiftClock(s.end, days, minutes, tz) }
}

/** Belongs in the row of bars on top, not among the hours. */
export const isBar = (o: Span & { allDay: boolean }): boolean => o.allDay || o.end - o.start >= DAY

/** The first and last day an event is drawn on when a day is one cell. A late night counts as the day it began. */
export function daysOf(o: Span & { allDay: boolean }, tz: string): { first: string; last: string } {
  const first = dayKey(o.start, tz)
  return { first, last: isBar(o) ? dayKey(Math.max(o.start, o.end - 1), tz) : first }
}

export type Packed<T> = T & { col: number; cols: number; span: number }

/** Side-by-side columns for overlapping events. `least` is the length the smallest block is drawn at, in minutes. */
export function packColumns<T extends { top: number; bottom: number }>(blocks: T[], least: number): Packed<T>[] {
  const endOf = (b: T) => Math.max(b.bottom, b.top + least)
  const out: Packed<T>[] = []
  let cluster: Packed<T>[] = []
  let clusterEnd = -1
  const overlaps = (a: T, b: T) => a.top < endOf(b) && b.top < endOf(a)
  const flush = () => {
    const cols = Math.max(0, ...cluster.map((b) => b.col)) + 1
    for (const b of cluster) {
      b.cols = cols
      // Grow into columns that are free next to it.
      const next = cluster.filter((o) => o.col > b.col && overlaps(o, b)).map((o) => o.col)
      b.span = Math.min(cols, ...next) - b.col
    }
    out.push(...cluster)
    cluster = []
  }
  for (const b of [...blocks].sort((a, z) => a.top - z.top || z.bottom - a.bottom)) {
    if (cluster.length && b.top >= clusterEnd) flush()
    const taken = new Set(cluster.filter((o) => overlaps(o, b)).map((o) => o.col))
    let col = 0
    while (taken.has(col)) col++
    cluster.push({ ...b, col, cols: 1, span: 1 })
    clusterEnd = Math.max(clusterEnd, endOf(b))
  }
  if (cluster.length) flush()
  return out
}

export interface Lane<T> {
  item: T
  /** Indexes into the days on screen, both included. */
  from: number
  to: number
  lane: number
  /** It began before, or goes on after, what is on screen. */
  before: boolean
  after: boolean
}

/** Gives each item the first free lane over all of its days. Items given first get the top lanes. */
export function layLanes<T extends { first: string; last: string }>(items: T[], days: string[]): Lane<T>[] {
  const taken: Set<number>[] = days.map(() => new Set())
  const out: Lane<T>[] = []
  for (const item of items) {
    const from = days.findIndex((d) => d >= item.first)
    let to = days.length - 1
    while (to >= 0 && days[to] > item.last) to--
    if (from < 0 || to < from) continue
    const mine = taken.slice(from, to + 1)
    let lane = 0
    while (mine.some((t) => t.has(lane))) lane++
    for (const t of mine) t.add(lane)
    out.push({ item, from, to, lane, before: item.first < days[from], after: item.last > days[to] })
  }
  return out
}

/** What fits in `rows` lanes. A day with too much gives its last lane to "n more". */
export function fitLanes<T>(lanes: Lane<T>[], dayCount: number, rows: number): { shown: Lane<T>[]; hidden: number[] } {
  const depth = Array<number>(dayCount).fill(0)
  const each = (l: Lane<T>, visit: (day: number) => void) => {
    for (let d = l.from; d <= l.to; d++) visit(d)
  }
  for (const l of lanes) each(l, (d) => (depth[d] = Math.max(depth[d], l.lane + 1)))
  const limit = depth.map((n) => (n > rows ? rows - 1 : rows))
  const fits = (l: Lane<T>) => l.lane < Math.min(...limit.slice(l.from, l.to + 1))
  const hidden = Array<number>(dayCount).fill(0)
  for (const l of lanes) if (!fits(l)) each(l, (d) => hidden[d]++)
  return { shown: lanes.filter(fits), hidden }
}

export interface Folded {
  top: number
  bottom: number
  count: number
}

/** Too many side by side to read: `keep` columns stay, and what overlaps beyond them is counted in strips. */
export function foldColumns<T extends { top: number; bottom: number }>(packed: Packed<T>[], fit: number, keep: number, least: number): { shown: (Packed<T> & { folded: boolean })[]; strips: Folded[] } {
  const shown: (Packed<T> & { folded: boolean })[] = []
  const strips: Folded[] = []
  for (const b of packed) {
    const folded = b.cols > fit
    if (!folded) shown.push({ ...b, folded })
    else if (b.col < keep) shown.push({ ...b, folded, cols: keep, span: Math.min(b.span, keep - b.col) })
    else {
      const last = strips[strips.length - 1]
      const bottom = Math.max(b.bottom, b.top + least)
      if (last && b.top < last.bottom) {
        last.bottom = Math.max(last.bottom, bottom)
        last.count++
      } else strips.push({ top: b.top, bottom, count: 1 })
    }
  }
  return { shown, strips }
}

export type DayDragMode = 'move' | 'first' | 'last'

/** What a drag over whole days does: moves an event, or its first or last day. It never gets shorter than nothing. */
export function dragDays(o: Span & { allDay: boolean }, mode: DayDragMode, days: number, tz: string): Span {
  if (mode === 'move' && !o.allDay) return moveSpan(o, days, 0, tz)
  let start = mode === 'last' ? o.start : shiftClock(o.start, days, 0, tz)
  let end = mode === 'first' ? o.end : shiftClock(o.end, days, 0, tz)
  while (end <= start) {
    if (mode === 'first') start = shiftClock(start, -1, 0, tz)
    else end = shiftClock(end, 1, 0, tz)
  }
  return { start, end }
}
