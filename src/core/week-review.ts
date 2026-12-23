// Closing one week and starting the next: what got done, what is left over and what is coming.

import { isDayOff } from './freetime'
import { backlogQueue, missedSessions } from './planner'
import { studyMinutesByDay } from './stats'
import { addDays, dayKey, minutesOfDay, startOfWeek, weekdayOf } from './time'
import type { Doc, Occurrence, Subject, Todo } from './types'

const FRIDAY = 5
const NOON = 12 * 60
/** To-dos only fill up to here. Exams and hand-ins are always all there. */
const FEW = 4

/** The week to look back on is the one with the latest Friday afternoon in it. `next` is the first day after it. */
export function reviewedWeek(now: number, tz: string, weekStart: number): { from: string; next: string } {
  const today = dayKey(now, tz)
  const back = (weekdayOf(today) - FRIDAY + 7) % 7
  const friday = addDays(today, back || minutesOfDay(now, tz) >= NOON ? -back : -7)
  const from = startOfWeek(friday, weekStart)
  return { from, next: addDays(from, 7) }
}

export interface ComingItem {
  kind: 'exam' | 'handIn' | 'todo'
  id: string
  title: string
  day: string
  at?: number
  subject?: Subject
  /** An exam that is an event in a calendar. */
  key?: string
}

export interface WeekReview {
  /** Whether the week looked at is still going on. */
  current: boolean
  done: { lectures: number; todos: number; minutes: number }
  left: { todos: Todo[]; sessions: number; lectures: number }
  /** Where overdue to-dos go: the first day of the new week that is still ahead and not a day off. */
  moveTo: string
  coming: ComingItem[]
}

export function weekReview(doc: Doc, all: Occurrence[], now: number): WeekReview {
  const tz = doc.settings.timezone
  const today = dayKey(now, tz)
  const { from, next } = reviewedWeek(now, tz, doc.settings.weekStart)
  const inWeek = (at: number | undefined) => at !== undefined && dayKey(at, tz) >= from && dayKey(at, tz) < next

  // Where being there is enough, nobody ticks a lecture: it is done when it is over.
  const attended = new Set(doc.subjects.filter((s) => s.autoAttend).map((s) => s.id))
  const doneAt = (o: Occurrence) => (o.done && o.doneAt !== undefined ? o.doneAt : attended.has(o.subjectId!) && o.end <= now ? o.end : undefined)

  // Hand-ins only say that they are done, not when, so they are not counted.
  const done = {
    lectures: all.filter((o) => o.category === 'lecture' && o.subjectId && inWeek(doneAt(o))).length,
    todos: doc.todos.filter((x) => inWeek(x.doneAt)).length,
    minutes: [...studyMinutesByDay(doc, all)].reduce((sum, [day, minutes]) => sum + (day >= from && day < next ? minutes : 0), 0)
  }

  // What a suggestion already covers is not offered again while it waits for an answer.
  const waiting = new Set(
    doc.proposals
      .flatMap((p) => (p.status === 'pending' ? p.changes.filter((c) => c.status === 'pending') : []))
      .flatMap((c) => (c.op === 'create_event' ? (c.linkedLectureKeys ?? []) : c.op === 'update_event' ? (doc.events.find((e) => e.id === c.eventId)?.linkedLectureKeys ?? []) : []))
  )
  const missed = missedSessions(doc, all, now)
  const lectures = backlogQueue(doc, all, now)
  const ahead = new Set(doc.events.filter((e) => (e.endDate ? e.endDate > today : e.end > now)).map((e) => e.id))
  const left = {
    todos: doc.todos.filter((x) => !x.doneAt && x.dueOn && x.dueOn < today && !(x.eventId && ahead.has(x.eventId))),
    sessions: missed.some((e) => e.linkedLectureKeys?.some((k) => waiting.has(k))) ? 0 : missed.length,
    lectures: lectures.some((x) => waiting.has(x.lecture.key)) ? 0 : lectures.length
  }

  const first = next > today ? next : today
  const moveTo = Array.from({ length: 7 }, (_, i) => addDays(first, i)).find((d) => !isDayOff(d, doc.rules)) ?? first

  return { current: next > today, done, left, moveTo, coming: comingUp(doc, all, now, addDays(next, 7)) }
}

/** From now to the end of the new week. What is due on the weekend in between would otherwise be in neither week. */
function comingUp(doc: Doc, all: Occurrence[], now: number, end: string): ComingItem[] {
  const tz = doc.settings.timezone
  const today = dayKey(now, tz)
  const active = doc.subjects.filter((s) => !s.archived)
  const byDay = (list: ComingItem[]) => list.filter((x) => x.day >= today && x.day < end && (x.at === undefined || x.at >= now)).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : (a.at ?? 0) - (b.at ?? 0)))

  const own = active.flatMap((s): ComingItem[] => (s.examAt ? [{ kind: 'exam', id: s.id, title: '', day: dayKey(s.examAt, tz), at: s.examAt, subject: s }] : []))
  const visible = new Set(doc.calendars.filter((c) => c.visible).map((c) => c.id))
  const known = new Set(own.map((x) => x.id + x.day))
  const listed = all
    .filter((o) => o.category === 'exam' && !o.done && visible.has(o.calendarId))
    .map((o): ComingItem => ({ kind: 'exam', id: o.key, title: o.title, day: dayKey(o.start, tz), at: o.allDay ? undefined : o.start, subject: active.find((s) => s.id === o.subjectId), key: o.key }))
    .filter((x) => !x.subject || !known.has(x.subject.id + x.day))
  const handIns = active.flatMap((s) => s.deadlines.filter((d) => !d.done).map((d): ComingItem => ({ kind: 'handIn', id: d.id, title: d.title, day: dayKey(d.dueAt, tz), at: d.dueAt, subject: s })))
  const todos = doc.todos.flatMap((x): ComingItem[] => (x.dueOn && !x.doneAt ? [{ kind: 'todo', id: x.id, title: x.title, day: x.dueOn, subject: active.find((s) => s.id === x.subjectId) }] : []))

  const first = [...byDay([...own, ...listed]), ...byDay(handIns)]
  return [...first, ...byDay(todos).slice(0, Math.max(0, FEW - first.length))]
}
