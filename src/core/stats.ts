// Numbers behind the widgets.

import { isDayOff } from './freetime'
import type { Doc, Occurrence, PlanningRules, Subject } from './types'
import type { SubjectStats } from './subjects'
import { DAY, MIN, addDays, dayKey, diffDays } from './time'

/** Minutes of finished study per day: completed study sessions plus focus-timer rounds. */
export function studyMinutesByDay(doc: Doc, occurrences: Occurrence[]): Map<string, number> {
  const tz = doc.settings.timezone
  const out = new Map<string, number>()
  const add = (day: string, min: number) => out.set(day, (out.get(day) ?? 0) + min)
  for (const o of occurrences) {
    if (o.category === 'study' && o.done && !o.allDay) add(dayKey(o.start, tz), (o.end - o.start) / MIN)
  }
  for (const f of doc.focusLog) add(dayKey(f.at, tz), f.minutes)
  return out
}

/** Days on which the student finished anything study-related. */
export function activeDays(doc: Doc, occurrences: Occurrence[]): Set<string> {
  const tz = doc.settings.timezone
  const days = new Set<string>(studyMinutesByDay(doc, occurrences).keys())
  for (const o of occurrences) {
    if (o.done && o.doneAt && (o.category === 'lecture' || o.category === 'study' || o.category === 'exercise')) days.add(dayKey(o.doneAt, tz))
  }
  return days
}

export function streak(days: Set<string>, today: string): { current: number; best: number; todayDone: boolean } {
  const todayDone = days.has(today)
  let current = 0
  for (let d = todayDone ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) current++
  let best = 0
  for (const d of days) {
    if (days.has(addDays(d, -1))) continue
    let run = 0
    for (let x = d; days.has(x); x = addDays(x, 1)) run++
    best = Math.max(best, run)
  }
  return { current, best: Math.max(best, current), todayDone }
}

export type PaceStatus = 'done' | 'onTrack' | 'behind' | 'atRisk' | 'past'

export interface ExamPace {
  daysLeft: number
  /** Lectures still to review before the exam, including ones not held yet. */
  remaining: number
  debt: number
  perDay: number
  status: PaceStatus
}

export function examPace(subject: Subject, stats: SubjectStats, now: number, tz: string, rules: PlanningRules): ExamPace | null {
  if (!subject.examAt) return null
  const today = dayKey(now, tz)
  const daysLeft = diffDays(today, dayKey(subject.examAt, tz))
  const remaining = Math.max(0, stats.total - stats.reviewed)
  const debt = stats.backlog.length
  if (subject.examAt < now) return { daysLeft, remaining, debt, perDay: 0, status: 'past' }
  // Days the rules allow studying on, from today up to the day before the exam.
  let studyDays = 0
  for (let i = 0; i < Math.max(daysLeft, 1); i++) if (!isDayOff(addDays(today, i), rules)) studyDays++
  const perDay = remaining / Math.max(1, studyDays)
  const capacity = Math.max(1, Math.floor((rules.maxStudyHoursPerDay * 60) / Math.max(15, rules.lectureMinutes)))
  let status: PaceStatus
  if (remaining === 0) status = 'done'
  else if (perDay > capacity) status = 'atRisk'
  else if (debt > 0) status = 'behind'
  else status = 'onTrack'
  return { daysLeft, remaining, debt, perDay, status }
}

export interface DayLoad {
  day: string
  teaching: number
  study: number
  other: number
}

/** Hours per day split by kind, for the days in [fromDay, fromDay + days). */
export function weekLoad(occurrences: Occurrence[], fromDay: string, days: number, tz: string): DayLoad[] {
  const out: DayLoad[] = []
  const index = new Map<string, DayLoad>()
  for (let i = 0; i < days; i++) {
    const d: DayLoad = { day: addDays(fromDay, i), teaching: 0, study: 0, other: 0 }
    out.push(d)
    index.set(d.day, d)
  }
  for (const o of occurrences) {
    if (o.allDay) continue
    const d = index.get(dayKey(o.start, tz))
    if (!d) continue
    const hours = Math.min(o.end - o.start, DAY) / 3_600_000
    if (o.category === 'study') d.study += hours
    else if (o.category === 'other') d.other += hours
    else d.teaching += hours
  }
  return out
}

export function doneRatio(list: Occurrence[]): { done: number; total: number } {
  return { done: list.filter((o) => o.done).length, total: list.length }
}
