// Time set aside for a to-do: where in the calendar it goes, and how the calendar shows the two as one.

import { openTime } from './freetime'
import { parseQuickAdd } from './quickadd'
import { DAY, MIN, addDays, atTime, dayKey, dayStart } from './time'
import type { PlanningRules, Todo } from './types'

/** Not a day anyone types, so getting it back means the text named none. */
const NO_DAY = '1900-01-01'
/** Openings start on a quarter, a time that was written on its own minute. */
const QUARTER = 15 * MIN
/** How far ahead to look for a to-do that has no day. */
const AHEAD = 14

export interface TimeFor {
  start: number
  end: number
  /** The to-do's words without the day and time they named, now that the event says both. */
  title: string
}

interface Input {
  busy: { start: number; end: number }[]
  rules: PlanningRules
  tz: string
  now: number
  minutes: number
}

/**
 * When to do it. A time written in the to-do is that time. Else it is the first opening on the
 * day it is due, or when that day is full, the first one before it. Nothing after that day is
 * offered: too late is no answer. With no day, or one that has passed, the first opening ahead.
 */
export function timeFor(todo: Pick<Todo, 'title' | 'dueOn'>, { busy, rules, tz, now, minutes }: Input): TimeFor | null {
  const today = dayKey(now, tz)
  const due = todo.dueOn && todo.dueOn >= today ? todo.dueOn : undefined
  const read = parseQuickAdd(todo.title, today, minutes, { day: NO_DAY, calendars: [] })
  if (read?.startMin !== undefined && read.endMin !== undefined && !read.dates) {
    const on = (day: string) => {
      const start = atTime(day, read.startMin!, tz)
      const end = atTime(day, read.endMin!, tz)
      // A start inside the hour the clocks skip lands after it, which can be past the end.
      return { start, end: end > start ? end : start + (read.endMin! - read.startMin!) * MIN, title: read.title || todo.title }
    }
    // A bare "14:00" written after two is tomorrow's.
    const at = due ? on(due) : on(today).start >= now ? on(today) : on(addDays(today, 1))
    if (at.start >= now) return at
  }
  const first = (from: number, to: number) => (to > from ? openTime({ busy, from, to, rules, tz, minMinutes: minutes, now: from })[0] : undefined)
  const soon = Math.ceil(now / QUARTER) * QUARTER
  const gap = due ? (first(Math.max(soon, dayStart(due, tz)), dayStart(addDays(due, 1), tz)) ?? first(soon, dayStart(due, tz))) : first(soon, soon + AHEAD * DAY)
  return gap ? { start: gap.start, end: gap.start + minutes * MIN, title: todo.title } : null
}

/**
 * Whether the time set aside stands for the to-do in the calendar, so its day does not show it a
 * second time. Time that has gone by with nothing ticked no longer does: the to-do is still to be
 * done, and its day has to say so.
 */
export const standsFor = (todo: Pick<Todo, 'dueOn' | 'doneAt'>, event: { start: number; end: number }, now: number, tz: string): boolean =>
  !!todo.doneAt || event.end > now || dayKey(event.start, tz) === todo.dueOn
