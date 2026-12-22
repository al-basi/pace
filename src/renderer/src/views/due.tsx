// Exams and hand-ins, shown on their day in every view. They are moments and not
// blocks of time, so they sit on top of the day instead of among the hours.

import { useMemo } from 'react'
import { GraduationCap } from 'lucide-react'
import type { Action } from '../../../core/reducer'
import { dayKey, fmtTime } from '../../../core/time'
import type { Subject } from '../../../core/types'
import { useUi } from '../app-context'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { Check, colorVar, cx } from '../ui'
import { itemKeys } from './item-keys'

export interface Due {
  key: string
  kind: 'exam' | 'handin'
  /** The hand-in this is. Exams have none. */
  deadlineId?: string
  title: string
  at: number
  day: string
  done: boolean
  subject: Subject
}

/** Exams first, then by time. */
export function useDues(): Due[] {
  const { doc, visible, activeView, tz } = useStore()
  return useMemo(() => {
    // The timetable may already have the exam as an event. Then that is the one to show.
    const booked = new Set(visible.filter((o) => o.category === 'exam' && o.subjectId).map((o) => `${o.subjectId} ${dayKey(o.start, tz)}`))
    const showExams = !activeView?.categories || activeView.categories.includes('exam')
    const out: Due[] = []
    for (const s of doc.subjects) {
      if (s.archived) continue
      if (s.examAt !== undefined && showExams && !s.hide?.includes('exam')) {
        const day = dayKey(s.examAt, tz)
        if (!booked.has(`${s.id} ${day}`)) out.push({ key: `x:${s.id}`, kind: 'exam', title: t('{code} exam', { code: s.code }), at: s.examAt, day, done: false, subject: s })
      }
      for (const d of s.deadlines) out.push({ key: `d:${d.id}`, kind: 'handin', deadlineId: d.id, title: d.title, at: d.dueAt, day: dayKey(d.dueAt, tz), done: !!d.done, subject: s })
    }
    return out.sort((a, b) => Number(b.kind === 'exam') - Number(a.kind === 'exam') || a.at - b.at)
  }, [doc.subjects, visible, activeView, tz])
}

export function tickDue(dispatch: (a: Action) => void, d: Due): void {
  dispatch({ type: 'subject/update', id: d.subject.id, patch: { deadlines: d.subject.deadlines.map((x) => (x.id === d.deadlineId ? { ...x, done: d.done ? undefined : true } : x)) } })
}

export function dueWhen(d: Due, tz: string, hour12: boolean): string {
  const time = fmtTime(d.at, tz, hour12)
  return d.kind === 'exam' ? time : t('due {time}', { time })
}

/** The circle of a hand-in, or the mark of an exam in its place. */
export function DueTick({ d, small }: { d: Due; small?: boolean }) {
  const { dispatch } = useStore()
  if (d.kind === 'exam') return <GraduationCap className="due-exam-icon" size={small ? 14 : 20} aria-hidden="true" />
  return <Check small={small} checked={d.done} label={d.done ? t('Mark {title} as not handed in', { title: d.title }) : t('Mark {title} as handed in', { title: d.title })} onChange={() => tickDue(dispatch, d)} />
}

export function DueChip({ d, place }: { d: Due; place?: React.CSSProperties }) {
  const { doc, tz, dispatch } = useStore()
  const ui = useUi()
  const time = fmtTime(d.at, tz, doc.settings.hour12)
  const label = d.kind === 'exam' ? t('{title}, {time}', { title: d.title, time }) : t('{code}: {title}, due {time}', { code: d.subject.code, title: d.title, time })
  const open = () => ui.openSubject(d.subject.id)
  return (
    <div data-key={d.key} role="button" tabIndex={0} aria-label={d.done ? `${label}, ${t('done')}` : label} title={label} className={cx('due', d.kind, d.done && 'done')} style={{ ...colorVar(d.subject.color), ...place }} onClick={open} onKeyDown={itemKeys(open, d.kind === 'handin' ? () => tickDue(dispatch, d) : undefined)}>
      <DueTick d={d} small />
      <span className="due-title">
        <ClassMark s={d.subject} plain />
        {d.kind === 'exam' ? (
          <>
            <span className="due-code">{d.subject.code} </span>
            {t('exam')}
          </>
        ) : (
          d.title
        )}
      </span>
      {d.kind === 'exam' && <span className="due-time">{time}</span>}
    </div>
  )
}
