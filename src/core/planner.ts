// Built-in planner: puts study time into free time without any AI. It follows the
// same planning rules the assistant reads, and what it makes is a suggestion like
// any other, so nothing is saved until the user accepts.

import type { Change, Deadline, Doc, LocalEvent, Occurrence, Subject } from './types'
import { keysOf } from './done'
import { freeSlots, takesTime } from './freetime'
import { STUDY_PLAN, findCalendar } from './proposals'
import { subjectStats, shortName } from './subjects'
import { termStartOf } from './occurrences'
import { DAY, MIN, WEEKDAYS, dayKey, fmtDayShort, fmtDuration, fmtTime, weekdayOf } from './time'
import { newId } from './util'
import { inAny } from './views'

interface Window {
  doc: Doc
  /** All occurrences (hidden calendars included) covering the term and the planning window. */
  occurrences: Occurrence[]
  from: number
  to: number
  now: number
}

export interface PlanInput extends Window {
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

/**
 * Free time that is used up as sessions are placed, on the least busy day first.
 * `shortest` is the shortest session that will be asked for, in minutes.
 */
function openPlan({ doc, occurrences, from, to, now }: Window, shortest: number) {
  const { rules } = doc
  const tz = doc.settings.timezone
  const visible = new Set(doc.calendars.filter((c) => c.visible).map((c) => c.id))
  const inWindow = occurrences.filter((o) => inAny(visible, o) && takesTime(o) && o.end > from && o.start < to)
  let slots = freeSlots({ busy: inWindow, from, to, rules, tz, minMinutes: shortest, now })
  const load = new Map<string, number>() // busy minutes per day, to keep full days lighter
  const study = new Map<string, number>() // study minutes per day, capped by the rules
  const count = (map: Map<string, number>, day: string, minutes: number) => map.set(day, (map.get(day) ?? 0) + minutes)
  for (const o of inWindow) {
    if (o.allDay) continue
    const minutes = (o.end - o.start) / MIN
    count(load, dayKey(o.start, tz), minutes)
    if (o.category === 'study') count(study, dayKey(o.start, tz), minutes)
  }
  const placed: { start: number; label: string }[] = []

  return {
    /** Takes `minutes` of free time, or gives null when the rules leave no room. */
    place(minutes: number, label: string): { start: number; end: number } | null {
      const fits = slots.filter((s) => s.end - s.start >= minutes * MIN && (study.get(s.day) ?? 0) + minutes <= rules.maxStudyHoursPerDay * 60)
      const slot = fits.sort((a, b) => (load.get(a.day) ?? 0) - (load.get(b.day) ?? 0) || a.start - b.start)[0]
      if (!slot) return null
      const start = slot.start
      const end = start + minutes * MIN
      // Take the session and the break after it out of the free time.
      const rest = { ...slot, start: end + rules.breakMinutes * MIN }
      slots = slots.flatMap((s) => (s !== slot ? [s] : rest.end - rest.start >= shortest * MIN ? [rest] : []))
      count(load, slot.day, minutes)
      count(study, slot.day, minutes)
      placed.push({ start, label })
      return { start, end }
    },
    /** "Monday: MATH2100 10:15, COMP2200 14:00. Tuesday: …" */
    summary(): string {
      const days = new Map<string, string[]>()
      for (const p of [...placed].sort((a, b) => a.start - b.start)) {
        const day = dayKey(p.start, tz)
        days.set(day, [...(days.get(day) ?? []), `${p.label} ${fmtTime(p.start, tz, doc.settings.hour12)}`])
      }
      const near = to - from <= 7 * DAY
      return [...days].map(([day, items]) => `${near ? WEEKDAYS[weekdayOf(day)] : fmtDayShort(day)}: ${items.join(', ')}.`).join(' ')
    }
  }
}

const session = (doc: Doc, sessions: Omit<Extract<Change, { op: 'create_event' }>, 'id' | 'status' | 'op' | 'calendar' | 'category'>[]): Change[] => [
  ...(findCalendar(doc.calendars, STUDY_PLAN) || !sessions.length ? [] : [{ id: newId(), status: 'pending' as const, op: 'create_calendar' as const, name: STUDY_PLAN }]),
  ...sessions.map((s) => ({ id: newId(), status: 'pending' as const, op: 'create_event' as const, calendar: STUDY_PLAN, category: 'study' as const, ...s }))
]
const sessions = (n: number) => `${n} ${n === 1 ? 'session' : 'sessions'}`

// ---- Lectures to catch up on ----

interface Todo {
  subject: Subject
  lecture: Occurrence
}

/** Lectures with a session ahead, or in a suggestion that waits for an answer. They are not planned twice. */
function plannedLectures(doc: Doc, now: number): Set<string> {
  const waiting = doc.proposals
    .flatMap((p) => (p.status === 'pending' ? p.changes.filter((c) => c.status === 'pending') : []))
    .flatMap((c) => (c.op === 'create_event' ? (c.linkedLectureKeys ?? []) : c.op === 'update_event' && c.patch.start ? (doc.events.find((e) => e.id === c.eventId)?.linkedLectureKeys ?? []) : []))
  return new Set([...doc.events.filter((e) => !e.done && e.end > now).flatMap((e) => e.linkedLectureKeys ?? []), ...waiting])
}

/** Lectures to catch up on, alternating between subjects, nearest exam first. */
export function backlogQueue(doc: Doc, occurrences: Occurrence[], now: number, subjectIds?: string[]): Todo[] {
  const termStart = termStartOf(doc)
  const covered = plannedLectures(doc, now)
  const subjects = doc.subjects
    .filter((s) => !s.archived && (!subjectIds || subjectIds.includes(s.id)))
    .sort((a, b) => (a.examAt ?? Infinity) - (b.examAt ?? Infinity))
  const lists = subjects.map((s) => subjectStats(s, occurrences, now, termStart).backlog.filter((o) => !keysOf(o).some((k) => covered.has(k))).map((lecture) => ({ subject: s, lecture })))
  const out: Todo[] = []
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i])
  return out
}

export function planStudySessions(input: PlanInput): PlanResult {
  const { doc, occurrences, now } = input
  const minutes = Math.max(15, doc.rules.lectureMinutes)
  const plan = openPlan(input, minutes)
  const queue = backlogQueue(doc, occurrences, now, input.subjectIds).slice(0, input.limit === undefined ? undefined : Math.max(0, input.limit))
  const made = queue.flatMap(({ subject, lecture }) => {
    const time = plan.place(minutes, shortName(subject))
    return time ? [{ title: `Review ${shortName(subject)} lecture from ${fmtDayShort(dayKey(lecture.start, doc.settings.timezone))}`, ...time, subjectId: subject.id, linkedLectureKeys: [lecture.key] }] : []
  })
  const placed = made.length
  const unplaced = queue.length - placed
  let rationale: string
  const behind = doc.subjects.some((s) => !s.archived && (!input.subjectIds || input.subjectIds.includes(s.id)) && subjectStats(s, occurrences, now, termStartOf(doc)).backlog.length)
  if (!queue.length && behind) rationale = 'These are planned already, or wait for your answer.'
  else if (!queue.length) rationale = 'You have no unreviewed lectures to plan. Nice.'
  else if (!placed) rationale = 'No free time fits a session under your planning rules this week. Loosen the rules or pick another week.'
  else {
    rationale = `Planned ${placed} review ${placed === 1 ? 'session' : 'sessions'}, lighter on your busiest days, classes with the nearest exam first. ${plan.summary()}`
    if (unplaced) rationale += ` ${unplaced} more did not fit under your rules.`
  }
  return { changes: session(doc, made), rationale, placed, unplaced }
}

// ---- Hand-ins ----

/** Longer work is split up: nobody writes for four hours straight. */
const LONGEST = 120
const SHORTEST = 30

/** 210 minutes becomes 105 + 105, not 120 + 90, in whole quarters. */
function split(total: number, longest = LONGEST): number[] {
  const parts = Math.max(1, Math.ceil(total / longest))
  const even = Math.floor(total / parts / 15) * 15
  return Array.from({ length: parts }, (_, i) => (i ? even : total - even * (parts - 1)))
}

/** Work on one hand-in, spread over the free time before it is due. */
export function planHandIn(input: Omit<Window, 'from' | 'to'> & { subject: Subject; deadline: Deadline; minutes: number }): PlanResult {
  const { doc, now, subject, deadline } = input
  const total = Math.max(SHORTEST, Math.round(input.minutes / 15) * 15)
  const parts = split(total, Math.min(LONGEST, Math.max(SHORTEST, doc.rules.maxStudyHoursPerDay * 60)))
  if (deadline.dueAt <= now) return { changes: [], rationale: `${deadline.title} is already past its deadline.`, placed: 0, unplaced: parts.length }
  const plan = openPlan({ ...input, from: now, to: deadline.dueAt }, SHORTEST)
  const made = parts.flatMap((minutes) => {
    const time = plan.place(minutes, fmtDuration(minutes))
    return time ? [{ title: `Work on ${shortName(subject)} ${deadline.title}`, ...time, subjectId: subject.id }] : []
  })
  const placed = made.length
  const unplaced = parts.length - placed
  const missing = total - made.reduce((sum, s) => sum + (s.end - s.start) / MIN, 0)
  const rationale = !placed
    ? `There is no free time for ${deadline.title} before it is due under your planning rules.`
    : `Planned ${fmtDuration(total - missing)} for ${shortName(subject)} ${deadline.title} in ${sessions(placed)} before it is due. ${plan.summary()}${missing ? ` ${fmtDuration(missing)} did not fit.` : ''}`
  return { changes: session(doc, made), rationale, placed, unplaced }
}

// ---- Sessions that did not happen ----

/** Study sessions of the last week that are over, not ticked off and without a new time waiting for a yes, oldest first. */
export function missedSessions(doc: Doc, occurrences: Occurrence[], now: number): LocalEvent[] {
  const study = new Map(occurrences.filter((o) => o.source === 'local' && o.category === 'study').map((o) => [o.eventId, o]))
  const reviewed = new Set(occurrences.filter((o) => o.done).flatMap(keysOf))
  const planned = plannedLectures(doc, now)
  const moving = new Set(doc.proposals.flatMap((p) => (p.status === 'pending' ? p.changes : [])).flatMap((c) => (c.op === 'update_event' && c.status === 'pending' && c.patch.start ? [c.eventId] : [])))
  return doc.events
    .filter((e) => {
      if (!study.has(e.id) || moving.has(e.id) || e.done || e.allDay || e.end > now || e.end < now - 7 * DAY) return false
      // Its lectures were gone through some other way, or already have a new session.
      const lectures = e.linkedLectureKeys ?? []
      return !lectures.length || lectures.some((k) => !reviewed.has(k) && !planned.has(k))
    })
    .sort((a, b) => a.start - b.start)
}

/** Moves what did not get done into the free time of the coming week. */
export function planMissed(input: Omit<Window, 'from' | 'to'>): PlanResult {
  const { doc, now } = input
  const missed = missedSessions(doc, input.occurrences, now)
  const lengths = missed.map((e) => Math.max(15, Math.round((e.end - e.start) / MIN)))
  const plan = openPlan({ ...input, from: now, to: now + 7 * DAY }, Math.min(...lengths, LONGEST))
  const changes = missed.flatMap((e, i): Change[] => {
    const time = plan.place(lengths[i], e.title)
    return time ? [{ id: newId(), status: 'pending', op: 'update_event', eventId: e.id, patch: time }] : []
  })
  const placed = changes.length
  const unplaced = missed.length - placed
  const rationale = !missed.length
    ? 'Nothing to move. Every study session of the last week is ticked off.'
    : !placed
      ? 'No free time fits the sessions you missed in the next seven days under your planning rules.'
      : `Moved ${sessions(placed)} you did not get to. ${plan.summary()}${unplaced ? ` ${unplaced} more did not fit.` : ''}`
  return { changes, rationale, placed, unplaced }
}
