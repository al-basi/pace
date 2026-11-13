// Built-in planner: spreads unreviewed lectures over free time without any AI.
// It follows the same planning rules the assistant reads, and its output is a
// proposal like any other, so nothing is saved until the user accepts.

import type { Change, Doc, Occurrence, Subject } from './types'
import { freeSlots, type FreeSlot } from './freetime'
import { STUDY_PLAN, findCalendar } from './proposals'
import { subjectStats } from './subjects'
import { termStartOf } from './occurrences'
import { MIN, WEEKDAYS, dayKey, fmtDayShort, fmtTime, weekdayOf } from './time'
import { newId } from './util'

export interface PlanInput {
  doc: Doc
  /** All occurrences (hidden calendars included) covering the term and the planning window. */
  occurrences: Occurrence[]
  from: number
  to: number
  now: number
  /** Maximum number of lectures to schedule. Default: as many as fit. */
  limit?: number
  /** Only plan for these subjects. Default: all active subjects. */
  subjectIds?: string[]
}

export interface PlanResult {
  changes: Change[]
  rationale: string
  placed: number
  unplaced: number
}

interface Todo {
  subject: Subject
  lecture: Occurrence
}

/** Lectures to catch up on, alternating between subjects, nearest exam first. */
export function backlogQueue(doc: Doc, occurrences: Occurrence[], now: number, subjectIds?: string[]): Todo[] {
  const termStart = termStartOf(doc)
  // Lectures that already have an open study session should not be planned twice.
  const covered = new Set<string>()
  for (const e of doc.events) if (!e.done && e.end > now) for (const k of e.linkedLectureKeys ?? []) covered.add(k)
  const subjects = doc.subjects
    .filter((s) => !s.archived && (!subjectIds || subjectIds.includes(s.id)))
    .sort((a, b) => (a.examAt ?? Infinity) - (b.examAt ?? Infinity))
  const lists = subjects.map((s) => subjectStats(s, occurrences, now, termStart).backlog.filter((o) => !covered.has(o.key)).map((lecture) => ({ subject: s, lecture })))
  const out: Todo[] = []
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i])
  return out
}

export function planStudySessions(input: PlanInput): PlanResult {
  const { doc, occurrences, now } = input
  const tz = doc.settings.timezone
  const rules = doc.rules
  const length = Math.max(15, rules.lectureMinutes)
  const visible = new Set(doc.calendars.filter((c) => c.visible).map((c) => c.id))
  const inWindow = occurrences.filter((o) => visible.has(o.calendarId) && !o.allDay && o.end > input.from && o.start < input.to)

  let slots: FreeSlot[] = freeSlots({ busy: inWindow, from: input.from, to: input.to, rules, tz, minMinutes: length, now })
  const load = new Map<string, number>() // busy minutes per day, to keep full days lighter
  const study = new Map<string, number>() // study minutes per day, capped by the rules
  for (const o of inWindow) {
    const day = dayKey(o.start, tz)
    const minutes = (o.end - o.start) / MIN
    load.set(day, (load.get(day) ?? 0) + minutes)
    if (o.category === 'study') study.set(day, (study.get(day) ?? 0) + minutes)
  }
  const cap = rules.maxStudyHoursPerDay * 60

  let queue = backlogQueue(doc, occurrences, now, input.subjectIds)
  if (input.limit !== undefined) queue = queue.slice(0, Math.max(0, input.limit))

  const changes: Change[] = []
  if (!findCalendar(doc.calendars, STUDY_PLAN)) changes.push({ id: newId(), status: 'pending', op: 'create_calendar', name: STUDY_PLAN })
  const perDay = new Map<string, string[]>()
  let unplaced = 0

  for (const todo of queue) {
    const days = [...new Set(slots.map((s) => s.day))]
      .filter((d) => (study.get(d) ?? 0) + length <= cap)
      .sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0) || (a < b ? -1 : 1))
    const day = days[0]
    const slot = day && slots.find((s) => s.day === day)
    if (!day || !slot) {
      unplaced++
      continue
    }
    const start = slot.start
    const end = start + length * MIN
    changes.push({
      id: newId(),
      status: 'pending',
      op: 'create_event',
      calendar: STUDY_PLAN,
      title: `Review ${todo.subject.code} lecture from ${fmtDayShort(dayKey(todo.lecture.start, tz))}`,
      start,
      end,
      subjectId: todo.subject.id,
      category: 'study',
      linkedLectureKeys: [todo.lecture.key]
    })
    // Take the session and the break after it out of the free time.
    const used = { start, end: end + rules.breakMinutes * MIN }
    slots = slots.flatMap((s) => {
      if (s !== slot) return [s]
      const rest = { ...s, start: used.end }
      return rest.end - rest.start >= length * MIN ? [rest] : []
    })
    load.set(day, (load.get(day) ?? 0) + length)
    study.set(day, (study.get(day) ?? 0) + length)
    const line = `${todo.subject.code} ${fmtTime(start, tz, doc.settings.hour12)}`
    perDay.set(day, [...(perDay.get(day) ?? []), line])
  }

  const placed = queue.length - unplaced
  const lines = [...perDay.entries()].sort().map(([day, items]) => `${WEEKDAYS[weekdayOf(day)]}: ${items.join(', ')}.`)
  let rationale: string
  if (!queue.length) rationale = 'You have no unreviewed lectures to plan. Nice.'
  else if (!placed) rationale = 'No free time fits a session under your planning rules this week. Loosen the rules or pick another week.'
  else {
    rationale = `Planned ${placed} review ${placed === 1 ? 'session' : 'sessions'}, lighter on your busiest days, subjects with the nearest exam first. ${lines.join(' ')}`
    if (unplaced) rationale += ` ${unplaced} more did not fit under your rules.`
  }
  return { changes: placed ? changes : [], rationale, placed, unplaced }
}
