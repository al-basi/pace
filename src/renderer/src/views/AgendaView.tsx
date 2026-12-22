import { ClassMark } from '../ClassMark'
import { MapPin } from 'lucide-react'
import { useMemo } from 'react'
import { addDays, dayKey, dayStart, diffDays, fmtDayLong, fmtTime } from '../../../core/time'
import { setDone, useUi } from '../app-context'
import { t } from '../i18n'
import { useStore, type ViewOcc } from '../store'
import { Check, colorVar, cx } from '../ui'

const DAYS = 28

export function AgendaView() {
  const { doc, visible, tz, today, subjects, calendars, dispatch } = useStore()
  const ui = useUi()
  const first = doc.ui.date

  const groups = useMemo(() => {
    const from = dayStart(first, tz)
    const to = dayStart(addDays(first, DAYS), tz)
    const map = new Map<string, ViewOcc[]>()
    for (const o of visible) {
      if (o.start >= to || (o.end <= from && !(o.start === o.end && o.start >= from))) continue
      const day = dayKey(Math.max(o.start, from), tz)
      if (!map.has(day)) map.set(day, [])
      map.get(day)!.push(o)
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  }, [visible, first, tz])

  const relative = (day: string) => {
    const d = diffDays(today, day)
    if (d === 0) return t('Today')
    if (d === 1) return t('Tomorrow')
    if (d === -1) return t('Yesterday')
    return d > 0 ? t('in {n} days', { n: d }) : t('{n} days ago', { n: -d })
  }

  if (!groups.length) {
    return (
      <div className="empty">
        <h3>{t('Nothing planned for these four weeks')}</h3>
        <p>{t('Press N to add something, or ask the assistant to plan your week.')}</p>
      </div>
    )
  }

  return (
    <div className="agenda">
      {groups.map(([day, list]) => (
        <section key={day} className={cx('agenda-day', day === today && 'today', day < today && doc.settings.dimPast && 'past')}>
          <header>
            <button type="button" onClick={() => ui.goTo(day, 'day')}>
              <h3>{fmtDayLong(day)}</h3>
            </button>
            <span>{relative(day)}</span>
          </header>
          <ul>
            {list.map((o) => {
              const subject = o.subjectId ? subjects.get(o.subjectId) : undefined
              return (
                <li key={o.key} data-key={o.key} className={cx('agenda-row', o.done && 'done', o.ghost && 'ghost')} style={colorVar(o.color)}>
                  {o.ghost ? <span className="agenda-ghost">AI</span> : <Check checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />}
                  <button type="button" className="agenda-main" onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}>
                    <span className="agenda-time">{o.allDay ? t('All day') : `${fmtTime(o.start, tz, doc.settings.hour12)}–${fmtTime(o.end, tz, doc.settings.hour12)}`}</span>
                    <span className="agenda-bar" />
                    <span className="agenda-title">
                      {subject && <ClassMark s={subject} plain />}
                      {o.title}
                    </span>
                    {o.location && (
                      <span className="agenda-loc">
                        <MapPin size={12} />
                        {o.location}
                      </span>
                    )}
                    <span className="agenda-cal">{subject?.code ?? calendars.get(o.calendarId)?.name ?? o.calendarName}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
