// What a saved view shows, and the lectures there are to choose from.

import { zonedParts } from './time'
import { isTopicOf } from './timetable'
import type { Doc, LectureSlot, Occurrence, SavedView } from './types'

type Shown = Pick<Occurrence, 'calendarId' | 'copies' | 'category' | 'subjectId' | 'title' | 'start'>

type Hour = Omit<LectureSlot, 'title' | 'kept'>

const pad = (n: number) => String(n).padStart(2, '0')

/** The hour of the week something is in. */
function hourOf(o: Pick<Occurrence, 'subjectId' | 'category' | 'start'>, tz: string): Hour {
  const p = zonedParts(o.start, tz)
  return { subjectId: o.subjectId ?? '', category: o.category, weekday: new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(), time: `${pad(p.h)}:${pad(p.mi)}` }
}

const sameHour = (a: Hour, b: Hour) => a.subjectId === b.subjectId && a.category === b.category && a.weekday === b.weekday && a.time === b.time

/** Whether what is in an hour is hidden. A topic the school adds later goes with its group, "Lab 1 Heat" with "Lab 1". */
function isOff(title: string, hour: Hour, slots: LectureSlot[]): boolean {
  const here = slots.filter((l) => sameHour(l, hour))
  if (here.some((l) => l.title === undefined)) return true
  const mine = here.filter((l) => l.title === title || isTopicOf(title, l.title!)).sort((a, b) => b.title!.length - a.title!.length)[0]
  return !!mine && !mine.kept
}

/** Whether one of these calendars has it. */
export const inAny = (calendars: Set<string>, o: Pick<Occurrence, 'calendarId' | 'copies'>): boolean => calendars.has(o.calendarId) || !!o.copies?.some((c) => calendars.has(c.calendarId))

/** Whether the view itself leaves something out. */
export function leavesOut(view: Omit<SavedView, 'id' | 'name'>, tz: string): (o: Shown) => boolean {
  const [calendars, types, classes] = [view.calendarIds && new Set(view.calendarIds), view.categories && new Set(view.categories), new Set(view.hideClasses)]
  const lectures = view.hideLectures ?? []
  const some = new Set(lectures.map((l) => l.subjectId))
  return (o) => {
    if ((calendars && !inAny(calendars, o)) || (types && !types.has(o.category))) return true
    if (!o.subjectId) return false
    if (classes.has(o.subjectId)) return true
    return some.has(o.subjectId) && isOff(o.title, hourOf(o, tz), lectures)
  }
}

/** What is on the calendar in a view. Without one, each calendar's own switch decides. */
export function shownIn(view: Omit<SavedView, 'id' | 'name'> | null, doc: Pick<Doc, 'calendars' | 'subjects' | 'settings'>): (o: Shown) => boolean {
  const out = view && leavesOut(view, doc.settings.timezone)
  const on = view?.calendarIds ? null : new Set(doc.calendars.filter((c) => c.visible).map((c) => c.id))
  // Types a class keeps out of the calendar, e.g. exercise classes you never go to.
  const never = new Map(doc.subjects.map((s) => [s.id, s.hide]))
  return (o) => !out?.(o) && (!on || inAny(on, o)) && !(o.subjectId && never.get(o.subjectId)?.includes(o.category))
}

/** One line in the list of lectures: an hour of the week in one class. */
export interface LectureRow extends Hour {
  /** More than one when its title changes from week to week. */
  titles: string[]
  first: Occurrence
  last: Occurrence
  times: number
}

const DAYS = 86_400_000

/** When the term that is on, or else the next one, began: after a month without teaching. */
function termOf(all: Occurrence[], now: number): number {
  const taught = all.filter((o) => o.category !== 'exam')
  const next = taught.findIndex((o) => o.end > now)
  let i = next < 0 ? taught.length - 1 : next
  while (i > 0 && taught[i].start - taught[i - 1].start < 30 * DAYS) i--
  return taught[i]?.start ?? 0
}

/** The lectures and groups of each class this term, by the hour of the week. Two groups in the same hour are two lines. */
export function lectureRows(list: Occurrence[], now: number, tz: string): Map<string, LectureRow[]> {
  const byClass = new Map<string, Occurrence[]>()
  for (const o of list) if (o.subjectId && !o.allDay && o.category !== 'study') byClass.set(o.subjectId, [...(byClass.get(o.subjectId) ?? []), o])
  const out = new Map<string, LectureRow[]>()
  for (const [id, all] of byClass) {
    all.sort((a, b) => a.start - b.start)
    const from = termOf(all, now)
    const hours = new Map<string, { hour: Hour; titles: Map<string, Occurrence[]> }>()
    for (const o of all) {
      if (o.start < from && o.end <= now) continue
      const hour = hourOf(o, tz)
      const key = `${hour.category} ${hour.weekday} ${hour.time}`
      const at = hours.get(key) ?? { hour, titles: new Map<string, Occurrence[]>() }
      at.titles.set(o.title, [...(at.titles.get(o.title) ?? []), o])
      hours.set(key, at)
    }
    const rows: LectureRow[] = []
    for (const { hour, titles } of hours.values()) {
      const here: Occurrence[][] = []
      for (const own of [...titles.values()].sort((a, b) => b.length - a.length)) {
        const free = here.filter((row) => !row.some((o) => own.some((x) => x.start === o.start)))
        const same = free.find((row) => row.some((o) => isTopicOf(own[0].title, o.title))) ?? free[0]
        if (same) same.push(...own)
        else here.push([...own])
      }
      for (const row of here) {
        const times = [...row].sort((a, b) => a.start - b.start)
        rows.push({ ...hour, titles: [...new Set(row.map((o) => o.title))], first: times[0], last: times[times.length - 1], times: times.length })
      }
    }
    out.set(id, rows)
  }
  return out
}

/** Whether a line is left out, all of it. */
export const rowHidden = (row: LectureRow, hidden: LectureSlot[]): boolean => row.titles.every((title) => isOff(title, row, hidden))

/** Hides a line or shows it again, and keeps the others in its hour as they were. */
export function flipRow(row: LectureRow, rows: LectureRow[], hidden: LectureSlot[]): LectureSlot[] {
  const { subjectId, category, weekday, time } = row
  const hour = { subjectId, category, weekday, time }
  const together = rows.filter((r) => sameHour(r, hour))
  const off = together.filter((r) => (r === row) !== rowHidden(r, hidden))
  const named = () => together.flatMap((r) => r.titles.map((title) => ({ ...hour, title, ...(off.includes(r) ? {} : { kept: true as const }) })))
  const now: LectureSlot[] = !off.length ? [] : together.length === 1 ? [hour] : named()
  return [...hidden.filter((h) => !sameHour(h, hour)), ...now]
}
