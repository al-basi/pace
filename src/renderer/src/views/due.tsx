// Exams, hand-ins and to-dos with a day, shown on that day in every view. They are
// not blocks of time, so they sit on top of the day instead of among the hours.

import { shortName } from '../../../core/subjects'
import { useMemo } from 'react'
import { GraduationCap } from 'lucide-react'
import type { Action } from '../../../core/reducer'
import { dayKey, dayStart, fmtTime } from '../../../core/time'
import { standsFor } from '../../../core/todo-time'
import type { Subject } from '../../../core/types'
import { useUi, type Ui } from '../app-context'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { Check, colorVar, cx } from '../ui'
import type { DayDragger } from './drag'
import { itemKeys } from './item-keys'

export interface Due {
  key: string
  kind: 'exam' | 'handin' | 'todo'
  /** The hand-in or to-do this is. Exams have none. */
  id?: string
  title: string
  at: number
  day: string
  done: boolean
  /** Only a to-do can be without. */
  subject?: Subject
}

const RANK = { exam: 0, handin: 1, todo: 2 }

/** Exams first, then hand-ins by time, then to-dos. */
export function useDues(): Due[] {
  const { doc, visible, activeView, tz, now } = useStore()
  return useMemo(() => {
    // The timetable may already have the exam as an event. Then that is the one to show.
    const booked = new Set(visible.filter((o) => o.category === 'exam' && o.subjectId).map((o) => `${o.subjectId} ${dayKey(o.start, tz)}`))
    const showExams = !activeView?.categories || activeView.categories.includes('exam')
    const left = new Set(activeView?.hideClasses)
    const out: Due[] = []
    for (const s of doc.subjects) {
      if (s.archived || left.has(s.id)) continue
      if (s.examAt !== undefined && showExams && !s.hide?.includes('exam')) {
        const day = dayKey(s.examAt, tz)
        if (!booked.has(`${s.id} ${day}`)) out.push({ key: `x:${s.id}`, kind: 'exam', title: t('{code} exam', { code: shortName(s) }), at: s.examAt, day, done: false, subject: s })
      }
      for (const d of s.deadlines) out.push({ key: `d:${d.id}`, kind: 'handin', id: d.id, title: d.title, at: d.dueAt, day: dayKey(d.dueAt, tz), done: !!d.done, subject: s })
    }
    for (const x of doc.todos) {
      if (!x.dueOn || (x.subjectId && left.has(x.subjectId))) continue
      // With time set aside for it, the event is there already, on whichever day.
      if (visible.some((o) => o.eventId && o.eventId === x.eventId && standsFor(x, o, now, tz))) continue
      out.push({ key: `t:${x.id}`, kind: 'todo', id: x.id, title: x.title, at: dayStart(x.dueOn, tz), day: x.dueOn, done: !!x.doneAt, subject: doc.subjects.find((s) => s.id === x.subjectId) })
    }
    return out.sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.at - b.at)
  }, [doc.subjects, doc.todos, visible, activeView, tz, now])
}

/** To-dos and hand-ins of today still to do. An exam is not something to tick off. */
export const openToday = (dues: Due[], today: string): number => dues.filter((d) => d.day === today && !d.done && d.kind !== 'exam').length

export function tickDue(dispatch: (a: Action) => void, d: Due): void {
  if (d.kind === 'todo') dispatch({ type: 'todo/done', id: d.id!, done: !d.done, at: Date.now() })
  if (d.kind === 'handin') dispatch({ type: 'deadline/update', subjectId: d.subject!.id, id: d.id!, patch: { done: d.done ? undefined : true } })
}

/** A to-do opens among the to-dos, the rest on the page of its class. */
export function openDue(ui: Ui, d: Due): void {
  if (d.kind === 'todo') ui.openNotes(d.id!)
  else ui.openSubject(d.subject!.id)
}

/** `.todo` is the widget on the home screen. */
export const dueClass = (d: Due) => cx(d.kind === 'todo' ? 'to-do' : d.kind, !d.subject && 'no-class', d.done && 'done')
export const dueColor = (d: Due) => colorVar(d.subject?.color ?? 'var(--muted)')

export function dueWhen(d: Due, tz: string, hour12: boolean): string {
  if (d.kind === 'todo') return t('To-do')
  const time = fmtTime(d.at, tz, hour12)
  return d.kind === 'exam' ? time : t('due {time}', { time })
}

/** The circle of a hand-in, or the mark of an exam in its place. */
export function DueTick({ d, small }: { d: Due; small?: boolean }) {
  const { dispatch } = useStore()
  if (d.kind === 'exam') return <GraduationCap className="due-exam-icon" size={small ? 14 : 20} aria-hidden="true" />
  return <Check small={small} checked={d.done} label={d.kind === 'todo' ? undefined : d.done ? t('Mark {title} as not handed in', { title: d.title }) : t('Mark {title} as handed in', { title: d.title })} onChange={() => tickDue(dispatch, d)} />
}

export function DueChip({ d, place, drag }: { d: Due; place: React.CSSProperties; drag: DayDragger }) {
  const { doc, tz, dispatch } = useStore()
  const ui = useUi()
  const time = fmtTime(d.at, tz, doc.settings.hour12)
  const label = d.kind === 'exam' ? t('{title}, {time}', { title: d.title, time }) : d.kind === 'todo' ? t('To-do: {title}', { title: d.title }) : t('{code}: {title}, due {time}', { code: shortName(d.subject!), title: d.title, time })
  const open = () => openDue(ui, d)
  return (
    <div data-key={d.key} role="button" tabIndex={0} aria-label={d.done ? `${label}, ${t('done')}` : label} title={label} className={cx('due', dueClass(d), drag.dragging === d.key && 'dragging')} style={{ ...dueColor(d), ...place }} onPointerDown={(e) => drag.startDue(e, d)} onClick={(e) => e.detail === 0 && e.target === e.currentTarget && open()} onKeyDown={itemKeys(open, d.kind !== 'exam' ? () => tickDue(dispatch, d) : undefined)}>
      <DueTick d={d} small />
      <span className="due-title">
        {d.subject && <ClassMark s={d.subject} plain />}
        {d.kind === 'exam' ? (
          <>
            {shortName(d.subject!)}
            <span className="due-word"> {t('exam')}</span>
          </>
        ) : (
          d.title
        )}
      </span>
      {d.kind === 'exam' && <span className="due-time">{time}</span>}
    </div>
  )
}
