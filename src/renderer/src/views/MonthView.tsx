import { useEffect, useMemo, useRef, useState } from 'react'
import { MIN, addDays, atTime, dayStart, parseDayKey, startOfMonth, startOfWeek, weekNumber, weekdayOf, WEEKDAYS } from '../../../core/time'
import { useUi } from '../app-context'
import { t } from '../i18n'
import { useStore } from '../store'
import { cx } from '../ui'
import { panelIsOpen, useCreate, useDayDrag } from './drag'
import { useDues } from './due'
import { DayLanes, dayItems } from './lanes'
import { useSlide } from './use-slide'

/** Height of the day number, and of one lane with the space under it. Matches calendar.css. */
const HEAD = 31
const LANE = 22

export function MonthView() {
  const { doc, visible, tz, today } = useStore()
  const ui = useUi()
  const dues = useDues()
  const drag = useDayDrag()
  const create = useCreate()
  const { settings } = doc
  const gridRef = useRef<HTMLDivElement>(null)
  const [rows, setRows] = useState(4)
  const monthStart = startOfMonth(doc.ui.date)
  const gridStart = startOfWeek(monthStart, settings.weekStart)
  const month = parseDayKey(monthStart).m
  useSlide(gridRef, monthStart)

  const weeks = useMemo(() => {
    const out: string[][] = []
    for (let w = 0; w < 6; w++) {
      const row = Array.from({ length: 7 }, (_, d) => addDays(gridStart, w * 7 + d))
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
    const measure = () => setRows(Math.max(1, Math.floor((el.clientHeight / weeks.length - HEAD) / LANE)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [weeks.length])

  const items = dayItems(visible, dues, drag, { start: dayStart(gridStart, tz), end: dayStart(addDays(gridStart, weeks.length * 7), tz) }, tz)
  const shownDays = (week: string[]) => (settings.showWeekends ? week : week.filter((d) => ![0, 6].includes(weekdayOf(d))))
  const createOn = (day: string) => {
    const start = atTime(day, 12 * 60, tz)
    create({ start, end: start + settings.defaultEventMinutes * MIN })
  }
  const closesPanel = useRef(false)

  return (
    <div className="month" style={{ '--days': shownDays(weeks[0]).length, '--weeks': weeks.length } as React.CSSProperties}>
      <div className="month-head">
        {settings.showWeekNumbers && <div className="month-wk" />}
        {shownDays(weeks[0]).map((day, i) => (
          <div key={weekdayOf(day)} style={{ gridColumn: i + 2 }}>{t(WEEKDAYS[weekdayOf(day)]).slice(0, 3)}</div>
        ))}
      </div>
      <div className="month-grid" ref={gridRef} onPointerDownCapture={() => (closesPanel.current = panelIsOpen())}>
        {weeks.map((week) => {
          const n = weekNumber(week[0], settings.weekStart)
          return (
            <div key={week[0]} className="month-row">
              {settings.showWeekNumbers && (
                <button type="button" className="month-wk" onClick={() => ui.goTo(week[0], 'week')} title={t('Open week {n}', { n })}>
                  {n}
                </button>
              )}
              {shownDays(week).map((day, i) => (
                <div
                  key={day}
                  data-day={day}
                  style={{ gridColumn: i + 2 }}
                  className={cx('month-cell', parseDayKey(day).m !== month && 'other', day === today && 'today')}
                  onClick={(e) => (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('month-cell-head')) && !closesPanel.current && ui.openDay(day)}
                >
                  <div className="month-cell-head">
                    <button type="button" className="daynum" onClick={() => ui.openDay(day)} title={t('Open this day')}>
                      {parseDayKey(day).d}
                    </button>
                    <button type="button" className="month-add" aria-label={t('New event on this day')} title={t('New event on this day')} onClick={() => createOn(day)}>
                      +
                    </button>
                  </div>
                </div>
              ))}
              <div className="month-items enters">
                <DayLanes items={items} days={shownDays(week)} rows={rows} drag={drag} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
