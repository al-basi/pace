// Everything that is drawn on whole days: bars across them, exams and hand-ins,
// and in the month every event. The all-day row and the month use the same pieces.

import { canBeDone } from '../../../core/done'
import { daysOf, fitLanes, isBar, layLanes, type Lane, type Span } from '../../../core/calendar-layout'
import { shortLabel } from '../../../core/subjects'
import { diffDays, fmtDayShort, fmtTime } from '../../../core/time'
import { setDone, useUi } from '../app-context'
import { t } from '../i18n'
import { useStore, type ViewOcc } from '../store'
import { colorVar, cx } from '../ui'
import type { DayDragger } from './drag'
import { DueChip, type Due } from './due'
import { itemKeys } from './item-keys'

export interface DayItem {
  first: string
  last: string
  occ?: ViewOcc
  due?: Due
}

/** "All day", "10:15–12:00" or "until Sun 10 Jan". */
/** `day` is where it is written: what began before that says only when it ends. */
export function whenText(o: ViewOcc, tz: string, hour12: boolean, day?: string): string {
  const { first, last } = daysOf(o, tz)
  if (day && first < day && last <= day) return o.allDay ? t('All day') : t('until {day}', { day: fmtTime(o.end, tz, hour12) })
  if (day && first < day) return t('until {day}', { day: fmtDayShort(last) })
  const start = fmtTime(o.start, tz, hour12)
  if (first !== last) return [o.allDay ? '' : start, t('until {day}', { day: fmtDayShort(last) })].filter(Boolean).join(' ')
  return o.allDay ? t('All day') : `${start}–${fmtTime(o.end, tz, hour12)}`
}

/** The key of something that is held over a day it is not on yet. */
export const HELD = 'held'

/** What touches the days from `from` up to `to`, most important first: that is what stays visible when a day is full. */
export function dayItems(events: ViewOcc[], dues: Due[], drag: DayDragger, { start: from, end: to }: Span, tz: string): DayItem[] {
  // What is held in the air must be seen. Then days in a row: one full day would otherwise hide a trip on all the others.
  const long = (i: DayItem) => i.first !== i.last || i.occ?.key === drag.dragging || i.occ?.key === HELD
  const rank = (i: { occ: ViewOcc; first: string; last: string }) => (i.occ.key === drag.dragging || i.occ.key === HELD ? 0 : i.first !== i.last ? 1 : i.occ.allDay ? 2 : 3)
  const items = events.flatMap((occ) => {
    const { start, end } = drag.now(occ)
    if (start >= to || (end <= from && !(start === end && start >= from))) return []
    return [{ occ, start, ...daysOf({ allDay: occ.allDay, start, end }, tz) }]
  })
  items.sort((a, b) => rank(a) - rank(b) || (a.first < b.first ? -1 : a.first > b.first ? 1 : 0) || diffDays(b.first, b.last) - diffDays(a.first, a.last) || a.start - b.start)
  return [...items.filter(long), ...[...dues].sort((a, b) => Number(b.key === HELD) - Number(a.key === HELD) || Number(a.done) - Number(b.done)).map((due) => ({ first: drag.dayOf(due), last: drag.dayOf(due), due })), ...items.filter((i) => !long(i))]
}

export function DayLanes({ items, days, rows, drag }: { items: DayItem[]; days: string[]; rows: number; drag: DayDragger }) {
  const ui = useUi()
  const { shown, hidden } = fitLanes(layLanes(items, days), days.length, rows)
  // In the order you read them, so Tab goes day by day.
  shown.sort((a, b) => a.from - b.from || a.lane - b.lane)
  return (
    <>
      {shown.map((l) => {
        const place = { gridColumn: `${l.from + 1} / ${l.to + 2}`, gridRow: l.lane + 1 }
        return l.item.due ? <DueChip key={l.item.due.key} d={l.item.due} place={place} drag={drag} /> : <EventChip key={l.item.occ!.key} occ={l.item.occ!} lane={l} place={place} drag={drag} />
      })}
      {hidden.map(
        (n, i) =>
          n > 0 && (
            <button key={days[i]} type="button" className="lane-more" style={{ gridColumn: i + 1, gridRow: rows }} onClick={() => ui.openDay(days[i])}>
              {t('{n} more', { n })}
            </button>
          )
      )}
    </>
  )
}

function EventChip({ occ: o, lane, place, drag }: { occ: ViewOcc; lane: Lane<DayItem>; place: React.CSSProperties; drag: DayDragger }) {
  const { doc, tz, affected, subjects, dispatch } = useStore()
  const ui = useUi()
  const leaving = o.eventId && affected.get(o.eventId)
  const label = [o.label, whenText(o, tz, doc.settings.hour12), o.done && t('done'), o.ghost && t('proposed')].filter(Boolean).join(', ')
  const stretch = isBar(o) && o.source === 'local'
  return (
    <div
      data-key={o.key}
      role="button"
      tabIndex={0}
      aria-label={label}
      title={label}
      className={cx('mchip', o.category === 'exam' && 'exam', o.allDay && 'allday', o.done && 'done', o.ghost && 'ghost', o.source === 'feed' && 'readonly', drag.dragging === o.key && 'dragging', lane.before && 'before', lane.after && 'after', leaving && `leaving-${leaving}`)}
      style={{ ...colorVar(o.color), ...place }}
      onPointerDown={(e) => drag.start(e, o, 'move')}
      // Without a pointer: a screen reader or another program that presses the button.
      onClick={(e) => e.detail === 0 && e.target === e.currentTarget && ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}
      onKeyDown={itemKeys((rect) => ui.openEvent(o.key, rect), o.ghost || !canBeDone(o) ? undefined : () => setDone(dispatch, o, !o.done))}
    >
      {!o.allDay && <span className="mchip-time">{fmtTime(o.start, tz, doc.settings.hour12)}</span>}
      <span className="mchip-title">{shortLabel(o, o.subjectId ? subjects.get(o.subjectId) : undefined)}</span>
      {stretch && !lane.before && <span className="grip first" onPointerDown={(e) => drag.start(e, o, 'first')} />}
      {stretch && !lane.after && <span className="grip last" onPointerDown={(e) => drag.start(e, o, 'last')} />}
    </div>
  )
}
