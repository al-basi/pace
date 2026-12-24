// What a saved view shows, and the lectures there are to choose from.

import { fmtTime, dayKey, weekdayOf } from './time'
import { isTopicOf } from './timetable'
import type { Doc, LectureSlot, Occurrence, SavedView } from './types'

type Shown = Pick<Occurrence, 'calendarId' | 'category' | 'subjectId' | 'title' | 'start'>

/** The hour of the week something is in. */
export const slotOf = (o: Pick<Occurrence, 'subjectId' | 'title' | 'start'>, tz: string): LectureSlot => ({ subjectId: o.subjectId ?? '', title: o.title, weekday: weekdayOf(dayKey(o.start, tz)), time: fmtTime(o.start, tz) })

/** The same hour, also in a week when the topic of the day is written after the title. */
export const covers = (hidden: LectureSlot, s: LectureSlot) =>
  hidden.subjectId === s.subjectId && hidden.weekday === s.weekday && hidden.time === s.time && (hidden.title === s.title || isTopicOf(s.title, hidden.title))

/** Whether the view itself leaves something out. */
export function leavesOut(view: Omit<SavedView, 'id' | 'name'>, tz: string): (o: Shown) => boolean {
  const [calendars, types, classes] = [view.calendarIds && new Set(view.calendarIds), view.categories && new Set(view.categories), new Set(view.hideClasses)]
  const lectures = view.hideLectures ?? []
  const some = new Set(lectures.map((l) => l.subjectId))
  return (o) => {
    if ((calendars && !calendars.has(o.calendarId)) || (types && !types.has(o.category))) return true
    if (!o.subjectId) return false
    if (classes.has(o.subjectId)) return true
    if (!some.has(o.subjectId)) return false
    const slot = slotOf(o, tz)
    return lectures.some((l) => covers(l, slot))
  }
}

/** What is on the calendar in a view. Without one, each calendar's own switch decides. */
export function shownIn(view: Omit<SavedView, 'id' | 'name'> | null, doc: Pick<Doc, 'calendars' | 'subjects' | 'settings'>): (o: Shown) => boolean {
  const out = view && leavesOut(view, doc.settings.timezone)
  const on = view?.calendarIds ? null : new Set(doc.calendars.filter((c) => c.visible).map((c) => c.id))
  // Types a class keeps out of the calendar, e.g. exercise classes you never go to.
  const never = new Map(doc.subjects.map((s) => [s.id, s.hide]))
  return (o) => !out?.(o) && (!on || on.has(o.calendarId)) && !(o.subjectId && never.get(o.subjectId)?.includes(o.category))
}

/** One line in the list of lectures: an hour of the week in one class. */
export interface LectureRow {
  /** More than one when its title changes from week to week. */
  slots: LectureSlot[]
  first: Occurrence
  last: Occurrence
  times: number
}

const LOOK_BACK = 180 * 86_400_000

/**
 * The lectures and groups of each class, by the hour of the week. What is still to come, or how it
 * was when the class is over. Two groups in the same hour are two lines.
 */
export function lectureRows(list: Occurrence[], now: number, tz: string): Map<string, LectureRow[]> {
  const byClass = new Map<string, Occurrence[]>()
  for (const o of list) if (o.subjectId && !o.allDay && o.category !== 'study' && o.end > now - LOOK_BACK) byClass.set(o.subjectId, [...(byClass.get(o.subjectId) ?? []), o])
  const out = new Map<string, LectureRow[]>()
  for (const [id, all] of byClass) {
    const ahead = all.filter((o) => o.end > now)
    const hours = new Map<string, Map<string, Occurrence[]>>()
    for (const o of (ahead.length ? ahead : all).sort((a, b) => a.start - b.start)) {
      const s = slotOf(o, tz)
      const titles = hours.get(`${s.weekday} ${s.time} ${o.category}`) ?? new Map<string, Occurrence[]>()
      titles.set(o.title, [...(titles.get(o.title) ?? []), o])
      hours.set(`${s.weekday} ${s.time} ${o.category}`, titles)
    }
    const rows: Occurrence[][] = []
    for (const titles of hours.values()) {
      const here: Occurrence[][] = []
      for (const own of [...titles.values()].sort((a, b) => b.length - a.length)) {
        const same = here.find((row) => !row.some((o) => own.some((x) => x.start === o.start)))
        if (same) same.push(...own)
        else here.push([...own])
      }
      rows.push(...here)
    }
    out.set(
      id,
      rows.map((row) => {
        const inOrder = [...row].sort((a, b) => a.start - b.start)
        return { slots: [...new Set(row.map((o) => o.title))].map((title) => ({ ...slotOf(row[0], tz), title })), first: inOrder[0], last: inOrder[inOrder.length - 1], times: row.length }
      })
    )
  }
  return out
}
