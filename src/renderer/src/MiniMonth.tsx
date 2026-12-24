import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { daysOf } from '../../core/calendar-layout'
import { addDays, addMonths, MONTHS, parseDayKey, startOfMonth, startOfWeek, weekdayOf, WEEKDAYS } from '../../core/time'
import { t } from './i18n'
import { useStore } from './store'
import { IconButton, cx } from './ui'
import { useDues } from './views/due'

/** A small month. Used beside the calendar (follows the main view), as a widget, and with `value` to pick a day in a field. */
export function MiniMonth({ onPick, follow = true, value }: { onPick(day: string): void; follow?: boolean; value?: string }) {
  const { doc, visible, tz, today } = useStore()
  const anchor = value ?? (follow ? doc.ui.date : today)
  const [cursor, setCursor] = useState(startOfMonth(anchor))
  const [followed, setFollowed] = useState(anchor)
  // Follow the main view when it moves to another month.
  if (followed !== anchor) {
    setFollowed(anchor)
    if (startOfMonth(anchor) !== cursor) setCursor(startOfMonth(anchor))
  }
  const start = startOfWeek(cursor, doc.settings.weekStart)
  const end = addDays(start, 42)
  const { y, m } = parseDayKey(cursor)
  const dues = useDues()
  const busy = useMemo(() => {
    const set = new Set(dues.map((d) => d.day))
    for (const o of visible) {
      const { first, last } = daysOf(o, tz)
      for (let d = first < start ? start : first; d <= last && d < end; d = addDays(d, 1)) set.add(d)
    }
    return set
  }, [visible, dues, tz, start, end])
  const onCalendar = value === undefined && follow && doc.ui.screen === 'calendar'
  const selectedWeek = onCalendar && (doc.ui.view === 'week' || doc.ui.view === 'agenda') ? startOfWeek(doc.ui.date, doc.settings.weekStart) : null

  return (
    <div className="mini">
      <div className="mini-head">
        <span>
          {t(MONTHS[m - 1])} {y}
        </span>
        <IconButton label={t('Previous month')} onClick={() => setCursor(addMonths(cursor, -1))}>
          <ChevronLeft size={15} />
        </IconButton>
        <IconButton label={t('Next month')} onClick={() => setCursor(addMonths(cursor, 1))}>
          <ChevronRight size={15} />
        </IconButton>
      </div>
      <div className="mini-grid">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <span key={i} className="mini-dow">
            {t(WEEKDAYS[weekdayOf(addDays(start, i))]).slice(0, 1)}
          </span>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const day = addDays(start, i)
          const inWeek = selectedWeek !== null && startOfWeek(day, doc.settings.weekStart) === selectedWeek
          const selected = day === value || (onCalendar && (doc.ui.view === 'day' || doc.ui.view === 'month') && day === doc.ui.date)
          return (
            <button key={day} type="button" className={cx('mini-day', parseDayKey(day).m !== m && 'other', day === today && 'today', selected && 'selected', inWeek && 'in-week', busy.has(day) && 'busy')} onClick={() => onPick(day)} aria-label={day}>
              {parseDayKey(day).d}
            </button>
          )
        })}
      </div>
    </div>
  )
}
