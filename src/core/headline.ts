// The one sentence at the top of each screen: a fact in bold, then what follows from it.

import { taskGroups } from './notes'
import type { Doc, Occurrence, Subject } from './types'
import { WEEKDAYS, dayKey, dayStart, diffDays, fmtDayShort, weekdayOf } from './time'

export interface NextDeadline {
  subject: Subject
  title: string
  dueAt: number
}

const notHandedIn = (subjects: Subject[]): NextDeadline[] =>
  subjects
    .filter((s) => !s.archived)
    .flatMap((s) => s.deadlines.filter((d) => !d.done).map((d) => ({ subject: s, title: d.title, dueAt: d.dueAt })))
    .sort((a, b) => a.dueAt - b.dueAt)

/** Open hand-ins that are not overdue, soonest first. */
export const openDeadlines = (subjects: Subject[], now: number): NextDeadline[] => notHandedIn(subjects).filter((d) => d.dueAt >= now)

function overdue(subjects: Subject[], now: number): string | null {
  const late = notHandedIn(subjects).filter((d) => d.dueAt < now)
  return late.length > 1 ? `${countWord(late.length)} hand-ins are overdue.` : late.length ? `${late[0].title} is overdue.` : null
}

/** An exam today or tomorrow comes before everything else. */
function examSoon(subjects: Subject[], now: number, tz: string): { code: string; when: string } | null {
  const next = subjects
    .filter((s): s is Subject & { examAt: number } => !s.archived && s.examAt !== undefined && [0, 1].includes(diffDays(dayKey(now, tz), dayKey(s.examAt, tz))))
    .sort((a, b) => a.examAt - b.examAt)[0]
  return next ? { code: next.code, when: whenDay(next.examAt, now, tz) } : null
}

/** "today", "tomorrow", "on Friday", or a date once it is a week away. */
export function whenDay(at: number, now: number, tz: string): string {
  const day = dayKey(at, tz)
  const days = diffDays(dayKey(now, tz), day)
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days > 1 && days < 7) return `on ${WEEKDAYS[weekdayOf(day)]}`
  return `on ${fmtDayShort(day)}`
}

const WORDS = ['Nothing', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']
export const countWord = (n: number): string => WORDS[n] ?? String(n)

export function leftToday(occurrences: Occurrence[], now: number, tz: string): Occurrence[] {
  const today = dayKey(now, tz)
  return occurrences.filter((o) => !o.done && !o.allDay && o.end > now && dayKey(o.start, tz) === today)
}

export function homeHeadline(occurrences: Occurrence[], subjects: Subject[], now: number, tz: string): { fact: string; next: string } {
  const left = leftToday(occurrences, now, tz)
  const due = openDeadlines(subjects, now)[0]
  const fact = `${countWord(left.length)} left today.`
  const exam = examSoon(subjects, now, tz)
  if (exam?.when === 'today') return { fact: 'Exam day.', next: `${exam.code} is today.` }
  if (exam) return { fact, next: `The ${exam.code} exam is ${exam.when}.` }
  const late = overdue(subjects, now)
  if (late) return { fact, next: late }
  if (due) return { fact, next: `${due.title} is due ${whenDay(due.dueAt, now, tz)}.` }
  const upcoming = occurrences.filter((o) => !o.allDay && o.start > now).sort((a, b) => a.start - b.start)[0]
  return { fact, next: upcoming ? `${upcoming.title} is ${whenDay(upcoming.start, now, tz)}.` : 'The calendar is clear.' }
}

export function classesHeadline(subjects: Subject[], now: number, tz: string): { fact: string; next: string } {
  const due = openDeadlines(subjects, now)
  return { fact: `${countWord(due.length)} to hand in.`, next: overdue(subjects, now) ?? (due[0] ? `${due[0].title} is first, ${whenDay(due[0].dueAt, now, tz)}.` : '') }
}

/** Overdue first, then today, then whatever comes next. */
export function notesHeadline(doc: Pick<Doc, 'todos' | 'subjects' | 'events' | 'notes'>, now: number, tz: string): { fact: string; next: string } {
  const today = dayKey(now, tz)
  const groups = taskGroups(doc, today, tz).filter((g) => g.id !== 'done')
  const count = (id: string) => groups.find((g) => g.id === id)?.tasks.length ?? 0
  const fact = `${countWord(groups.reduce((n, g) => n + g.tasks.length, 0))} to do.`
  if (count('late')) return { fact, next: `${countWord(count('late'))} overdue.` }
  if (count('today')) return { fact, next: `${countWord(count('today'))} for today.` }
  const next = groups[0]?.tasks[0]
  if (!next?.day) return { fact, next: doc.notes.length ? `${countWord(doc.notes.length)} ${doc.notes.length === 1 ? 'note' : 'notes'} kept.` : '' }
  return { fact, next: `${next.kind === 'todo' ? next.todo.title : next.deadline.title} is first, ${whenDay(dayStart(next.day, tz), now, tz)}.` }
}
