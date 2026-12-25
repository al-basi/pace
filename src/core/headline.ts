// The one sentence at the top of each screen: a fact in bold, then what follows from it.

import { shortName } from './subjects'
import type { NextOf } from './moments'
import { taskGroups } from './notes'
import type { Doc, Occurrence, Subject } from './types'
import { WEEKDAYS, dayKey, dayStart, diffDays, fmtDayShort, fmtTime, weekdayOf } from './time'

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

/** Every hand-in still to do, overdue or not. */
export const toHandIn = (subjects: Subject[]): number => notHandedIn(subjects).length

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
  return next ? { code: shortName(next), when: whenDay(next.examAt, now, tz) } : null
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

/** `also` is what is left today without an hour of its own: to-dos and hand-ins. */
export function homeHeadline(occurrences: Occurrence[], subjects: Subject[], now: number, tz: string, also = 0): { fact: string; next: string } {
  const due = openDeadlines(subjects, now)[0]
  const fact = `${countWord(leftToday(occurrences, now, tz).length + also)} left today.`
  const exam = examSoon(subjects, now, tz)
  if (exam?.when === 'today') return { fact: 'Exam day.', next: `${exam.code} is today.` }
  if (exam) return { fact, next: `The ${exam.code} exam is ${exam.when}.` }
  const late = overdue(subjects, now)
  if (late) return { fact, next: late }
  if (due) return { fact, next: `${due.title} is due ${whenDay(due.dueAt, now, tz)}.` }
  const upcoming = occurrences.filter((o) => !o.allDay && o.start > now).sort((a, b) => a.start - b.start)[0]
  return { fact, next: upcoming ? `${upcoming.label} is ${whenDay(upcoming.start, now, tz)}.` : 'The calendar is clear.' }
}

export function classesHeadline(subjects: Subject[], now: number, tz: string): { fact: string; next: string } {
  const due = openDeadlines(subjects, now)
  return { fact: `${countWord(due.length)} to hand in.`, next: overdue(subjects, now) ?? (due[0] ? `${due[0].title} is first, ${whenDay(due[0].dueAt, now, tz)}.` : '') }
}

/** With one pile open, the headline is that class and the thing that matters about it. */
export function pileHeadline(name: string, notes: number, examAt: number | undefined, now: number, tz: string): { fact: string; next: string } {
  const left = examAt === undefined ? -1 : diffDays(dayKey(now, tz), dayKey(examAt, tz))
  if (left === 0) return { fact: `${name}.`, next: 'Exam today.' }
  if (left > 0) return { fact: `${name}.`, next: `Exam in ${left} ${left === 1 ? 'day' : 'days'}.` }
  return { fact: `${name}.`, next: notes ? `${countWord(notes)} ${notes === 1 ? 'note' : 'notes'}.` : 'Nothing here yet.' }
}

/** While a note is being looked for, the headline says what came back. */
export function findHeadline(found: number): { fact: string; next: string } {
  if (!found) return { fact: 'No notes.', next: 'Try one other word from the same thought.' }
  return { fact: `${countWord(found)} ${found === 1 ? 'note' : 'notes'}.`, next: found > 1 ? 'The best match comes first.' : '' }
}

/** Overdue first, then today, then whatever comes next. */
export function notesHeadline(doc: Pick<Doc, 'todos' | 'subjects' | 'events' | 'notes'>, now: number, tz: string, nextOf?: NextOf, hour12 = false): { fact: string; next: string } {
  const today = dayKey(now, tz)
  if (!doc.notes.length && !doc.todos.length) return { fact: 'A clear desk.', next: 'Put the first thing on it.' }
  const groups = taskGroups(doc, today, tz, undefined, nextOf).filter((g) => g.id !== 'done')
  const tasks = (id: string) => groups.find((g) => g.id === id)?.tasks ?? []
  const soon = [...tasks('late'), ...tasks('today')]
  const fact = soon.length ? `${countWord(soon.length)} for today.` : 'Nothing for today.'
  // An hour on it is what makes one of them the one that decides the day.
  const handIn = soon.find((x) => x.kind === 'handIn')
  if (handIn?.kind === 'handIn') {
    const name = handIn.deadline.title.split(':')[0]
    return { fact, next: handIn.deadline.dueAt < now ? `${name} is overdue.` : `${name} is due at ${fmtTime(handIn.deadline.dueAt, tz, hour12)}.` }
  }
  // Whatever today holds, a day is decided by the next thing with a deadline, or failing that a to-do.
  const ahead = groups.flatMap((g) => g.tasks).filter((x) => x.day && !soon.includes(x))
  const next = ahead.find((x) => x.kind === 'handIn') ?? ahead[0]
  if (!next?.day) return { fact, next: doc.notes.length ? `${countWord(doc.notes.length)} ${doc.notes.length === 1 ? 'note' : 'notes'} kept.` : '' }
  const name = next.kind === 'todo' ? next.todo.title : next.deadline.title
  const when = whenDay(dayStart(next.day, tz), now, tz)
  return { fact, next: next.kind === 'handIn' ? `${name.split(':')[0]} is due ${when}.` : `${name} is next, ${when}.` }
}
