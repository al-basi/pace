// The one thing about a class that matters most right now.

import type { SubjectStats } from './subjects'
import { dayKey, diffDays } from './time'
import type { Subject } from './types'

export type Attention =
  | { kind: 'overdue'; title: string; count: number }
  | { kind: 'due'; title: string; dueAt: number }
  | { kind: 'exam'; at: number }
  | { kind: 'catchUp'; count: number }
  | { kind: 'clear' }
  /** No lectures found and nothing entered. */
  | { kind: 'empty' }

/** A hand-in this close comes before lectures to catch up on. */
const DUE_DAYS = 3
const EXAM_DAYS = 7

export function attention(s: Subject, stats: SubjectStats, now: number, tz: string): Attention {
  const today = dayKey(now, tz)
  const daysTo = (at: number) => diffDays(today, dayKey(at, tz))
  const open = s.deadlines.filter((d) => !d.done).sort((a, b) => a.dueAt - b.dueAt)
  const late = open.filter((d) => d.dueAt < now)
  const next = open.find((d) => d.dueAt >= now)
  const due = next && { kind: 'due' as const, title: next.title, dueAt: next.dueAt }
  // An exam that started this morning is still the thing of the day.
  const examIn = s.examAt === undefined ? -1 : daysTo(s.examAt)
  const exam = { kind: 'exam' as const, at: s.examAt ?? 0 }

  if (examIn === 0 || examIn === 1) return exam
  if (late.length) return { kind: 'overdue', title: late[0].title, count: late.length }
  if (due && daysTo(due.dueAt) <= DUE_DAYS) return due
  if (examIn > 0 && examIn <= EXAM_DAYS) return exam
  if (stats.backlog.length) return { kind: 'catchUp', count: stats.backlog.length }
  if (due) return due
  return stats.total || s.deadlines.length ? { kind: 'clear' } : { kind: 'empty' }
}
