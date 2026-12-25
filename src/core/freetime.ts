// Free time under the user's planning rules.

import type { Occurrence, PlanningRules } from './types'
import { holidayOn } from './holidays'
import { MIN, addDays, atTime, dayKey, parseHHMM, weekdayOf } from './time'

export interface Interval {
  start: number
  end: number
}

export interface FreeSlot extends Interval {
  day: string
}

export interface FreeTimeInput {
  /** What `takesTime`. */
  busy: Interval[]
  from: number
  to: number
  rules: PlanningRules
  tz: string
  minMinutes: number
  /** Nothing is free before this instant. */
  now?: number
}

/** A birthday lasts all day and leaves the day free. A trip does not, once it is marked as busy. */
export const takesTime = (o: Pick<Occurrence, 'allDay' | 'busy'>): boolean => !o.allDay || !!o.busy

export function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = list.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start)
  const out: Interval[] = []
  for (const i of sorted) {
    const last = out[out.length - 1]
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end)
    else out.push({ start: i.start, end: i.end })
  }
  return out
}

export function subtract(window: Interval, busy: Interval[]): Interval[] {
  const out: Interval[] = []
  let cursor = window.start
  for (const b of busy) {
    if (b.end <= cursor) continue
    if (b.start >= window.end) break
    if (b.start > cursor) out.push({ start: cursor, end: Math.min(b.start, window.end) })
    cursor = Math.max(cursor, b.end)
    if (cursor >= window.end) break
  }
  if (cursor < window.end) out.push({ start: cursor, end: window.end })
  return out
}

export const isDayOff = (day: string, rules: PlanningRules): boolean => rules.daysOff.includes(weekdayOf(day)) || (rules.holidaysOff && holidayOn(day) !== null)

/** Free time for anything, not just studying: the same waking hours, but days off count and no buffer is kept. */
export function openTime(input: FreeTimeInput): FreeSlot[] {
  return freeSlots({ ...input, rules: { ...input.rules, daysOff: [], holidaysOff: false, bufferMinutes: 0 } })
}

export function freeSlots(input: FreeTimeInput): FreeSlot[] {
  const { rules, tz } = input
  const earliest = parseHHMM(rules.earliestStart, 8 * 60)
  const latest = parseHHMM(rules.latestEnd, 20 * 60)
  const buffer = Math.max(0, rules.bufferMinutes) * MIN
  const busy = mergeIntervals(input.busy.map((b) => ({ start: b.start - buffer, end: b.end + buffer })))
  const floor = Math.max(input.from, input.now ?? -Infinity)
  const out: FreeSlot[] = []
  if (latest <= earliest || input.to <= input.from) return out
  const lastDay = dayKey(input.to - 1, tz)
  for (let day = dayKey(input.from, tz); day <= lastDay; day = addDays(day, 1)) {
    if (isDayOff(day, rules)) continue
    const window = { start: Math.max(atTime(day, earliest, tz), floor), end: Math.min(atTime(day, latest, tz), input.to) }
    if (window.end <= window.start) continue
    for (const s of subtract(window, busy)) {
      if (s.end - s.start >= input.minMinutes * MIN) out.push({ ...s, day })
    }
  }
  return out
}
