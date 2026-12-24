// The week review widget: close one week and start the next.

import { useMemo } from 'react'
import { WEEKDAYS, dayKey, diffDays, fmtDayShort, fmtTime, weekdayOf } from '../../../core/time'
import { shortTitle, shortName } from '../../../core/subjects'
import { reviewedWeek, weekReview, type ComingItem } from '../../../core/week-review'
import { useUi } from '../app-context'
import { t } from '../i18n'
import { dayText } from '../notes/tasks'
import { usePlanner } from '../planning'
import { useStore } from '../store'
import { colorVar, cx, refocus } from '../ui'
import { Empty, Meta } from './parts'

export function WeekReviewMeta() {
  const { doc, now, tz } = useStore()
  return <Meta>{reviewedWeek(now, tz, doc.settings.weekStart).next > dayKey(now, tz) ? t('This week') : t('Last week')}</Meta>
}

const hours = (minutes: number) => (minutes < 60 ? `${Math.round(minutes)} min` : `${minutes < 600 ? Math.round(minutes / 6) / 10 : Math.round(minutes / 60)} h`)

export function WeekReview() {
  const { doc, all, now, today, dispatch } = useStore()
  const plan = usePlanner()
  const { current, done, left, moveTo, coming } = useMemo(() => weekReview(doc, all, now), [doc, all, now])

  // What is zero is left out: it says nothing the student does not know.
  const numbers = [
    { n: done.lectures, value: String(done.lectures), label: done.lectures === 1 ? t('lecture') : t('lectures') },
    { n: done.todos, value: String(done.todos), label: done.todos === 1 ? t('to-do') : t('to-dos') },
    { n: Math.round(done.minutes), value: hours(done.minutes), label: t('study') }
  ].filter((x) => x.n > 0)
  const day = diffDays(today, moveTo)
  const over = [
    {
      n: left.todos.length,
      label: left.todos.length === 1 ? t('overdue to-do') : t('overdue to-dos'),
      title: left.todos.map((x) => x.title).join('\n'),
      action: day === 0 ? t('Move to today') : t('Move to {day}', { day: day < 7 ? t(WEEKDAYS[weekdayOf(moveTo)]) : fmtDayShort(moveTo) }),
      run: () => dispatch({ type: 'todo/moveMany', ids: left.todos.map((x) => x.id), dueOn: moveTo })
    },
    { n: left.sessions, label: left.sessions === 1 ? t('missed session') : t('missed sessions'), action: t('Find new times'), run: () => plan.missed() },
    { n: left.lectures, label: left.lectures === 1 ? t('lecture to review') : t('lectures to review'), action: current ? t('Plan next week') : t('Plan this week'), run: () => plan.review({ nextWeek: current }) }
  ].filter((x) => x.n > 0)

  if (!numbers.length && !over.length && !coming.length) return <Empty>{t('Nothing to go over.')}</Empty>
  return (
    <ul className="rows review">
      {numbers.length > 0 && (
        <>
          <li className="rows-head">{t('Done')}</li>
          <li className="w-load-nums">
            {numbers.map((x) => (
              <span key={x.label}>
                <strong>{x.value}</strong>
                {x.label}
              </span>
            ))}
          </li>
        </>
      )}
      {over.length > 0 && <li className="rows-head">{t('Left over')}</li>}
      {over.map((x) => (
        <li key={x.action} className="review-left">
          <span title={x.title}>
            <b>{x.n}</b> {x.label}
          </span>
          <button type="button" className="btn small" aria-label={`${x.action}: ${x.n} ${x.label}`} onClick={(e) => (refocus(e.currentTarget.closest('.widget')), x.run())}>
            {x.action}
          </button>
        </li>
      ))}
      {coming.length > 0 && <li className="rows-head">{t('Coming up')}</li>}
      {coming.map((x) => (
        <Coming key={x.kind + x.id} x={x} />
      ))}
    </ul>
  )
}

function Coming({ x }: { x: ComingItem }) {
  const { doc, tz, today } = useStore()
  const ui = useUi()
  const s = x.subject
  const title = !x.title ? t('{code} exam', { code: shortName(s!) }) : x.kind === 'exam' && !s?.alias ? shortTitle(x.title, s) : x.title
  const when = dayText(x.day, today) + (x.kind === 'exam' && x.at ? ` ${fmtTime(x.at, tz, doc.settings.hour12)}` : '')
  const open = (e: React.MouseEvent) => (x.key ? ui.openEvent(x.key, e.currentTarget.getBoundingClientRect()) : x.kind === 'todo' ? ui.openNotes(x.id) : ui.openSubject(s!.id))
  return (
    <li style={colorVar(s?.color ?? 'var(--muted)')}>
      <i className={cx('dot', x.kind === 'exam' && 'diamond')} />
      <button type="button" className="row-main" title={title} onClick={open}>
        <b>{title}</b>
        <span className="if-narrow">{when}</span>
      </button>
      <em>{when}</em>
    </li>
  )
}
