import { useEffect, useMemo, useRef, useState } from 'react'
import { MIN, addDays, atTime, dayKey, dayStart, diffDays, fmtTime, isoWeek, minutesOfDay, parseDayKey, startOfMonth, startOfWeek, weekdayOf, WEEKDAYS } from '../../../core/time'
import { defaultCalendarId, newEvent, setDone, useUi } from '../app-context'
import { t } from '../i18n'
import { useStore, type ViewOcc } from '../store'
import { Check, colorVar, cx } from '../ui'
import { DueChip, useDueByDay } from './due'

export function MonthView() {
  const { doc, visible, affected, tz, today, dispatch, toast } = useStore()
  const ui = useUi()
  const due = useDueByDay()
  const { settings } = doc
  const [dropDay, setDropDay] = useState<string | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const [maxRows, setMaxRows] = useState(4)
  const monthStart = startOfMonth(doc.ui.date)
  const gridStart = startOfWeek(monthStart, settings.weekStart)
  const month = parseDayKey(monthStart).m

  const weeks = useMemo(() => {
    const out: string[][] = []
    for (let w = 0; w < 6; w++) {
      const row: string[] = []
      for (let d = 0; d < 7; d++) row.push(addDays(gridStart, w * 7 + d))
      // Drop a trailing week that belongs entirely to the next month.
      if (w >= 4 && parseDayKey(row[0]).m !== month) break
      out.push(row)
    }
    return out
  }, [gridStart, month])

  // Show as many events per day as the cell has room for.
  useEffect(() => {
    const el = gridRef.current
    if (!el) return
    const measure = () => setMaxRows(Math.max(1, Math.floor((el.clientHeight / weeks.length - 34) / 21)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [weeks.length])

  const byDay = useMemo(() => {
    const from = dayStart(gridStart, tz)
    const to = dayStart(addDays(gridStart, 42), tz)
    const map = new Map<string, ViewOcc[]>()
    for (const o of visible) {
      if (o.end <= from || o.start >= to) if (!(o.start === o.end && o.start >= from && o.start < to)) continue
      // An event shows on every day it touches.
      const first = dayKey(Math.max(o.start, from), tz)
      const last = dayKey(Math.max(o.start, Math.min(o.end - 1, to - 1)), tz)
      for (let d = first; d <= last; d = addDays(d, 1)) {
        if (!map.has(d)) map.set(d, [])
        map.get(d)!.push(o)
      }
    }
    for (const list of map.values()) list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start)
    return map
  }, [visible, gridStart, tz])

  const showDays = settings.showWeekends ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5, 6].filter((i) => ![0, 6].includes(weekdayOf(addDays(gridStart, i))))

  const createOn = (day: string) => {
    const calendarId = defaultCalendarId(doc)
    if (!calendarId) return toast('Add a calendar of your own first. Subscribed calendars are read-only.', { error: true })
    const start = atTime(day, 12 * 60, tz)
    const ev = newEvent(calendarId, { start, end: start + settings.defaultEventMinutes * MIN })
    dispatch({ type: 'event/add', event: ev })
    ui.openEvent(`l:${ev.id}`)
  }

  const drop = (day: string, key: string) => {
    setDropDay(null)
    const o = visible.find((x) => x.key === key)
    if (!o || o.source !== 'local') return
    const delta = diffDays(dayKey(o.start, tz), day)
    if (!delta) return
    if (o.allDay && o.eventId) {
      const ev = doc.events.find((e) => e.id === o.eventId)
      if (ev?.date && ev.endDate) dispatch({ type: 'event/update', id: ev.id, patch: { date: addDays(ev.date, delta), endDate: addDays(ev.endDate, delta) } })
      return
    }
    // Keep the wall-clock time, also across a daylight-saving change.
    const start = atTime(day, minutesOfDay(o.start, tz), tz)
    const end = start + (o.end - o.start)
    if (o.ghost) dispatch({ type: 'proposal/editChange', proposalId: o.ghost.proposalId, changeId: o.ghost.changeId, start, end })
    else if (o.eventId) dispatch({ type: 'event/update', id: o.eventId, patch: { start, end } })
  }

  return (
    <div className="month" style={{ '--days': showDays.length, '--weeks': weeks.length } as React.CSSProperties}>
      <div className="month-head">
        {settings.showWeekNumbers && <div className="month-wk" />}
        {showDays.map((i) => (
          <div key={i}>{t(WEEKDAYS[weekdayOf(addDays(gridStart, i))]).slice(0, 3)}</div>
        ))}
      </div>
      <div className="month-grid" ref={gridRef}>
        {weeks.map((row) => (
          <div key={row[0]} className="month-row">
            {settings.showWeekNumbers && (
              <button type="button" className="month-wk" onClick={() => ui.goTo(row[0], 'week')} title={t('Open week {n}', { n: isoWeek(row[0]) })}>
                {isoWeek(row[0])}
              </button>
            )}
            {showDays.map((i) => {
              const day = row[i]
              const list = byDay.get(day) ?? []
              const dues = due.get(day) ?? []
              const rows = Math.max(1, maxRows - dues.length)
              const shown = list.length > rows ? list.slice(0, Math.max(dues.length ? 0 : 1, rows - 1)) : list
              return (
                <div
                  key={day}
                  className={cx('month-cell', parseDayKey(day).m !== month && 'other', day === today && 'today', day < today && settings.dimPast && 'past', dropDay === day && 'drop')}
                  onClick={(e) => (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('month-cell-head')) && ui.openDay(day)}
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (dropDay !== day) setDropDay(day)
                  }}
                  onDragLeave={(e) => e.currentTarget === e.target && setDropDay(null)}
                  onDrop={(e) => drop(day, e.dataTransfer.getData('text/chroniq-key'))}
                >
                  <div className="month-cell-head">
                    <button type="button" className="daynum" onClick={() => ui.openDay(day)} title={t('Open this day')}>
                      {parseDayKey(day).d}
                    </button>
                    <button type="button" className="month-add" aria-label={t('New event on this day')} title={t('New event on this day')} onClick={() => createOn(day)}>
                      +
                    </button>
                  </div>
                  {dues.map((d) => (
                    <DueChip key={d.id} d={d} />
                  ))}
                  {shown.map((o) => (
                    <div
                      key={o.key}
                      data-key={o.key}
                      role="button"
                      tabIndex={0}
                      draggable={o.source === 'local'}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/chroniq-key', o.key)
                        e.dataTransfer.effectAllowed = 'move'
                      }}
                      className={cx('mchip', o.allDay && 'allday', o.done && 'done', o.ghost && 'ghost', o.eventId && affected.get(o.eventId) && `leaving-${affected.get(o.eventId)}`)}
                      style={colorVar(o.color)}
                      onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}
                      onKeyDown={(e) => e.key === 'Enter' && ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}
                    >
                      {!o.allDay && !o.ghost && <Check small checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />}
                      {!o.allDay && <span className="mchip-time">{fmtTime(o.start, tz, settings.hour12)}</span>}
                      <span className="mchip-title">{o.title}</span>
                    </div>
                  ))}
                  {list.length > shown.length && (
                    <button type="button" className="month-more" onClick={() => ui.openDay(day)}>
                      {t('{n} more', { n: list.length - shown.length })}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
