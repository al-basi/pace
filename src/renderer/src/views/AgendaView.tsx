import { canBeDone } from '../../../core/done'
import { shortName } from '../../../core/subjects'
import { MapPin } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { addDays, dayKey, dayStart, diffDays, fmtDayLong } from '../../../core/time'
import { setDone, useUi } from '../app-context'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore, type ViewOcc } from '../store'
import { Check, colorVar, cx } from '../ui'
import { DueTick, dueClass, dueColor, dueWhen, openDue, tickDue, useDues, type Due } from './due'
import { itemKeys } from './item-keys'
import { whenText } from './lanes'
import { useSlide } from './use-slide'

const DAYS = 28

export function AgendaView() {
  const { doc, visible, tz, today, subjects, calendars, dispatch } = useStore()
  const ui = useUi()
  const dues = useDues()
  const root = useRef<HTMLDivElement>(null)
  const first = doc.ui.date
  const { hour12, dimPast } = doc.settings
  useSlide(root, first)

  const groups = useMemo(() => {
    const from = dayStart(first, tz)
    const to = dayStart(addDays(first, DAYS), tz)
    const map = new Map<string, { dues: Due[]; events: ViewOcc[] }>()
    const on = (day: string) => map.get(day) ?? map.set(day, { dues: [], events: [] }).get(day)!
    for (const d of dues) if (d.at >= from && d.at < to) on(d.day).dues.push(d)
    for (const o of visible) {
      if (o.start >= to || (o.end <= from && !(o.start === o.end && o.start >= from))) continue
      on(dayKey(Math.max(o.start, from), tz)).events.push(o)
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  }, [visible, dues, first, tz])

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
    <div className="agenda" ref={root}>
      <div className="enters">
        {groups.map(([day, list]) => (
          <section key={day} className={cx('agenda-day', day === today && 'today', day < today && dimPast && 'past')}>
            <header>
              <button type="button" onClick={() => ui.goTo(day, 'day')}>
                <h3>{fmtDayLong(day)}</h3>
              </button>
              <span>{relative(day)}</span>
            </header>
            <ul>
              {list.dues.map((d) => (
                <li key={d.key} data-key={d.key} className={cx('agenda-row due-row', dueClass(d))} style={dueColor(d)}>
                  <DueTick d={d} />
                  <button type="button" className="agenda-main" onClick={() => openDue(ui, d)} onKeyDown={itemKeys(() => openDue(ui, d), d.kind !== 'exam' ? () => tickDue(dispatch, d) : undefined)}>
                    <span className="agenda-time">{dueWhen(d, tz, hour12)}</span>
                    <span className="agenda-bar" />
                    <span className="agenda-title">
                      {d.subject && <ClassMark s={d.subject} plain />}
                      {d.title}
                    </span>
                    {d.subject && <span className="agenda-cal">{shortName(d.subject)}</span>}
                  </button>
                </li>
              ))}
              {list.events.map((o) => {
                const subject = o.subjectId ? subjects.get(o.subjectId) : undefined
                return (
                  <li key={o.key} data-key={o.key} className={cx('agenda-row', o.done && 'done', o.ghost && 'ghost')} style={colorVar(o.color)}>
                    {o.ghost ? <span className="agenda-ghost">AI</span> : !canBeDone(o) ? <span className="no-check" /> : <Check checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />}
                    <button
                      type="button"
                      className="agenda-main"
                      onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}
                      onKeyDown={itemKeys((rect) => ui.openEvent(o.key, rect), o.ghost || !canBeDone(o) ? undefined : () => setDone(dispatch, o, !o.done))}
                    >
                      <span className="agenda-time">{whenText(o, tz, hour12, day)}</span>
                      <span className="agenda-bar" />
                      <span className="agenda-title">
                        {subject && <ClassMark s={subject} plain />}
                        {o.label}
                      </span>
                      {o.location && (
                        <span className="agenda-loc">
                          <MapPin size={12} />
                          {o.location}
                        </span>
                      )}
                      <span className="agenda-cal">{shortName(subject) ?? calendars.get(o.calendarId)?.name ?? o.calendarName}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
