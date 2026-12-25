// The gaps between everything else: how much of today is still open, and where.

import { useMemo } from 'react'
import { openTime, takesTime } from '../../../core/freetime'
import { MIN, WEEKDAYS, addDays, atTime, dayStart, diffDays, fmtDuration, fmtTime, parseHHMM, weekdayOf } from '../../../core/time'
import { defaultCalendarId, newEvent, useUi } from '../app-context'
import { t } from '../i18n'
import { useStore } from '../store'
import { cx } from '../ui'
import { Empty } from './parts'

const DAYS = 7
/** Shorter gaps are breaks, not free time. */
const SHORTEST = 30

export function FreeTime() {
  const { doc, visible, tz, today, now, dispatch, toast } = useStore()
  const ui = useUi()
  const { rules, settings } = doc
  const slots = useMemo(() => openTime({ busy: visible.filter((o) => takesTime(o) && !o.ghost), from: dayStart(today, tz), to: dayStart(addDays(today, DAYS), tz), rules, tz, minMinutes: SHORTEST, now }), [visible, today, tz, rules, now])
  if (!slots.length) return <Empty>{t('No free time this week.')}</Empty>

  // Late in the evening today has nothing left to give, so the next day with a gap takes over.
  const day = slots[0].day
  const minutes = slots.filter((s) => s.day === day).reduce((sum, s) => sum + (s.end - s.start) / MIN, 0)
  const name = (d: string) => (d === today ? t('today') : diffDays(today, d) === 1 ? t('tomorrow') : t(WEEKDAYS[weekdayOf(d)]))
  const from = atTime(day, parseHHMM(rules.earliestStart), tz)
  const to = atTime(day, parseHHMM(rules.latestEnd), tz)
  const pct = (at: number) => (Math.min(Math.max(at - from, 0), to - from) / (to - from)) * 100

  const book = (start: number, end: number) => {
    const calendarId = defaultCalendarId(doc)
    if (!calendarId) return toast(t('Add a calendar of your own first.'), { error: true })
    const event = newEvent(calendarId, { start, end: Math.min(end, start + settings.defaultEventMinutes * MIN) })
    dispatch({ type: 'event/add', event })
    ui.openEvent(`l:${event.id}`)
  }

  return (
    <div className="free">
      <p className="big">
        <strong>{fmtDuration(minutes)}</strong> {t('free {day}', { day: name(day) })}
      </p>
      <div className="free-day" aria-hidden="true">
        {slots
          .filter((s) => s.day === day)
          .map((s) => (
            <i key={s.start} style={{ left: `${pct(s.start)}%`, width: `${pct(s.end) - pct(s.start)}%` }} />
          ))}
        {day === today && now > from && now < to && <u style={{ left: `${pct(now)}%` }} />}
      </div>
      <ul className="rows">
        {slots.map((s, i) => (
          <li key={s.start} className={cx(s.day !== slots[i - 1]?.day && 'new-day')}>
            <button type="button" className="free-slot" title={t('Add an event here')} onClick={() => book(s.start, s.end)}>
              <span>{s.day === slots[i - 1]?.day ? '' : name(s.day)}</span>
              <b>
                {fmtTime(s.start, tz, settings.hour12)}–{fmtTime(s.end, tz, settings.hour12)}
              </b>
              <em>{fmtDuration((s.end - s.start) / MIN)}</em>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
