// Week and day view: a time grid with drag to create, move and resize.

import { ClassMark } from '../ClassMark'
import { Check as CheckIcon, MapPin, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MIN, addDays, atTime, dayKey, dayStart, fmtTime, isoWeek, minutesOfDay, parseDayKey, weekdayOf, WEEKDAYS } from '../../../core/time'
import { clamp } from '../../../core/util'
import { defaultCalendarId, newEvent, setDone, useUi } from '../app-context'
import { t } from '../i18n'
import { useStore, type ViewOcc } from '../store'
import { Check, colorVar, cx } from '../ui'
import { DueChip, useDueByDay } from './due'

const SNAP = 15
const MIN_HOUR_HEIGHT = 34

interface Segment {
  occ: ViewOcc
  /** Minutes from the top of the day column. */
  top: number
  bottom: number
  col: number
  cols: number
  startsHere: boolean
  endsHere: boolean
}

/** Side-by-side columns for overlapping events, like every calendar does it. */
export function pack(segments: Omit<Segment, 'col' | 'cols'>[]): Segment[] {
  const sorted = [...segments].sort((a, b) => a.top - b.top || b.bottom - a.bottom)
  const out: Segment[] = []
  let cluster: Segment[] = []
  let clusterEnd = -1
  const flush = () => {
    const cols = Math.max(0, ...cluster.map((s) => s.col)) + 1
    for (const s of cluster) s.cols = cols
    out.push(...cluster)
    cluster = []
  }
  for (const s of sorted) {
    if (cluster.length && s.top >= clusterEnd) flush()
    const taken = new Set(cluster.filter((c) => c.bottom > s.top).map((c) => c.col))
    let col = 0
    while (taken.has(col)) col++
    cluster.push({ ...s, col, cols: 1 })
    clusterEnd = Math.max(clusterEnd, Math.max(s.bottom, s.top + 20))
  }
  if (cluster.length) flush()
  return out
}

interface Drag {
  mode: 'move' | 'resize' | 'create'
  occ?: ViewOcc
  x: number
  y: number
  origStart: number
  origEnd: number
  start: number
  end: number
  moved: boolean
  day: string
  rect?: DOMRect
  /** Read-only events can be clicked but never start moving. */
  locked?: boolean
}

export function TimeGrid({ days }: { days: string[] }) {
  const { doc, visible, affected, now, tz, today, dispatch, toast } = useStore()
  const ui = useUi()
  const due = useDueByDay()
  const { settings } = doc
  const scrollRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  dragRef.current = drag

  const from = dayStart(days[0], tz)
  const to = dayStart(addDays(days[days.length - 1], 1), tz)

  const { allDay, timed, firstHour, lastHour } = useMemo(() => {
    const inView = visible.filter((o) => o.end > from && o.start < to || (o.start === o.end && o.start >= from && o.start < to))
    const allDay = inView.filter((o) => o.allDay)
    const timed = inView.filter((o) => !o.allDay)
    // Show the configured hours, stretched to include anything that falls outside them.
    let first = settings.dayStartHour
    let last = settings.dayEndHour
    for (const o of timed) {
      const sameDay = dayKey(o.start, tz) === dayKey(o.end - 1, tz)
      if (!sameDay) {
        first = 0
        last = 24
        break
      }
      first = Math.min(first, Math.floor(minutesOfDay(o.start, tz) / 60))
      last = Math.max(last, Math.ceil((minutesOfDay(o.end - 1, tz) + 1) / 60))
    }
    return { allDay, timed, firstHour: clamp(first, 0, 23), lastHour: clamp(last, first + 1, 24) }
  }, [visible, from, to, tz, settings.dayStartHour, settings.dayEndHour])

  // The whole day fits the window; below a readable height it scrolls instead.
  const [room, setRoom] = useState(0)
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measure = () => setRoom(el.clientHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const hourH = Math.max(MIN_HOUR_HEIGHT, (room - 1) / (lastHour - firstHour))
  const px = hourH / 60
  const offset = firstHour * 60

  const preview = (o: ViewOcc): { start: number; end: number } => (drag && drag.occ?.key === o.key && drag.moved ? { start: drag.start, end: drag.end } : o)

  const columns = useMemo(() => {
    return days.map((day) => {
      const d0 = dayStart(day, tz)
      const d1 = dayStart(addDays(day, 1), tz)
      const segs = timed
        .map((occ) => ({ occ, ...preview(occ) }))
        .filter((x) => (x.end > d0 && x.start < d1) || (x.start === x.end && x.start >= d0 && x.start < d1))
        .map(({ occ, start, end }) => {
          const startsHere = start >= d0
          const endsHere = end <= d1
          const top = startsHere ? minutesOfDay(start, tz) : 0
          const bottom = endsHere ? (end === d1 ? 24 * 60 : minutesOfDay(end, tz)) : 24 * 60
          return { occ, top, bottom: Math.max(bottom, top), startsHere, endsHere }
        })
      return pack(segs)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.join(), timed, tz, drag?.start, drag?.end, drag?.moved])

  // Start the day around now (or the first event) rather than at the top.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const target = days.includes(today) ? minutesOfDay(now, tz) - 120 : 8 * 60 - 30
    el.scrollTop = Math.max(0, (target - offset) * px)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days[0], days.length, room > 0])

  // ---- Dragging -------------------------------------------------------------

  const colWidth = () => bodyRef.current?.querySelector('.tg-col')?.getBoundingClientRect().width ?? 120

  useEffect(() => {
    if (!drag) return
    // Where the drag stands for a pointer position. Used on every move and once
    // more on release, so a fast flick is not cut short by a pending render.
    const at = (d: Drag, e: PointerEvent): Drag => {
      if (d.locked) return d
      const dy = e.clientY - d.y
      const dx = e.clientX - d.x
      if (!d.moved && Math.abs(dy) < 4 && Math.abs(dx) < 4) return d
      const dMin = Math.round(dy / px / SNAP) * SNAP
      let start = d.origStart
      let end = d.origEnd
      if (d.mode === 'move') {
        const dDays = Math.round(dx / colWidth())
        const baseDay = dayKey(d.origStart, tz)
        const idx = days.indexOf(baseDay)
        // Step through the visible columns, so hidden weekends are skipped.
        const day = idx < 0 ? addDays(baseDay, dDays) : days[clamp(idx + dDays, 0, days.length - 1)]
        const duration = d.origEnd - d.origStart
        const minutes = clamp(minutesOfDay(d.origStart, tz) + dMin, 0, 24 * 60 - SNAP)
        start = atTime(day, minutes, tz)
        end = start + duration
      } else if (d.mode === 'resize') {
        end = Math.max(d.origStart + SNAP * MIN, d.origEnd + dMin * MIN)
      } else {
        const anchor = d.origStart
        const other = anchor + dMin * MIN
        start = Math.min(anchor, other)
        end = Math.max(anchor, other)
        if (end - start < SNAP * MIN) end = start + SNAP * MIN
      }
      return { ...d, start, end, moved: true }
    }
    const move = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const next = at(d, e)
      if (next !== d) {
        dragRef.current = next
        setDrag(next)
      }
    }
    const up = (e: PointerEvent) => {
      const d = dragRef.current && at(dragRef.current, e)
      setDrag(null)
      if (!d) return
      if (d.mode === 'create') {
        const calendarId = defaultCalendarId(doc)
        if (!calendarId) return toast('Add a calendar of your own first. Subscribed calendars are read-only.', { error: true })
        const start = d.moved ? d.start : d.origStart
        const end = d.moved ? d.end : d.origStart + settings.defaultEventMinutes * MIN
        const ev = newEvent(calendarId, { start, end })
        dispatch({ type: 'event/add', event: ev })
        ui.openEvent(`l:${ev.id}`)
        return
      }
      if (!d.occ) return
      if (!d.moved) return ui.openEvent(d.occ.key, d.rect)
      if (d.start === d.occ.start && d.end === d.occ.end) return
      if (d.occ.ghost) dispatch({ type: 'proposal/editChange', proposalId: d.occ.ghost.proposalId, changeId: d.occ.ghost.changeId, start: d.start, end: d.end })
      else if (d.occ.eventId) dispatch({ type: 'event/update', id: d.occ.eventId, patch: { start: d.start, end: d.end } })
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setDrag(null)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', esc)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drag])

  const startBlockDrag = (e: React.PointerEvent, occ: ViewOcc, mode: 'move' | 'resize') => {
    if (e.button !== 0) return
    e.stopPropagation()
    const rect = (e.currentTarget.closest('.ev') as HTMLElement).getBoundingClientRect()
    setDrag({ mode, occ, x: e.clientX, y: e.clientY, origStart: occ.start, origEnd: occ.end, start: occ.start, end: occ.end, moved: false, day: dayKey(occ.start, tz), rect, locked: occ.source !== 'local' })
  }

  const startCreate = (e: React.PointerEvent, day: string) => {
    if (e.button !== 0 || e.target !== e.currentTarget) return
    const rect = e.currentTarget.getBoundingClientRect()
    const minutes = clamp(Math.floor((e.clientY - rect.top) / px / SNAP) * SNAP + offset, 0, 24 * 60 - SNAP)
    const start = atTime(day, minutes, tz)
    setDrag({ mode: 'create', x: e.clientX, y: e.clientY, origStart: start, origEnd: start, start, end: start + settings.defaultEventMinutes * MIN, moved: false, day })
  }

  const hours: number[] = []
  for (let h = firstHour; h < lastHour; h++) hours.push(h)
  const nowMin = minutesOfDay(now, tz)
  const week = isoWeek(days[0])

  return (
    <div className={cx('tg', days.length === 1 && 'single')} style={{ '--days': days.length, '--hour-h': `${hourH}px` } as React.CSSProperties}>
      <div className="tg-head">
        <div className="tg-gutter">{settings.showWeekNumbers && <span title={t('Week {n}', { n: week })}>{t('wk {n}', { n: week })}</span>}</div>
        {days.map((day) => {
          const { d } = parseDayKey(day)
          return (
            <div key={day} className={cx('tg-dayhead', day === today && 'today', day < today && settings.dimPast && 'past')}>
              <span className="dow">{t(WEEKDAYS[weekdayOf(day)]).slice(0, 3)}</span>
              <button type="button" className="daynum" onClick={() => ui.goTo(day, 'day')} title={t('Open this day')}>
                {d}
              </button>
            </div>
          )
        })}
      </div>

      {(allDay.length > 0 || days.some((d) => due.has(d))) && (
        <div className="tg-allday">
          <div className="tg-gutter" />
          {days.map((day) => {
            const d0 = dayStart(day, tz)
            const d1 = dayStart(addDays(day, 1), tz)
            return (
              <div key={day} className="tg-allday-cell">
                {due.get(day)?.map((d) => <DueChip key={d.id} d={d} />)}
                {allDay
                  .filter((o) => o.end > d0 && o.start < d1)
                  .map((o) => (
                    <button key={o.key} type="button" data-key={o.key} className={cx('chip', o.done && 'done')} style={colorVar(o.color)} onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}>
                      {o.title}
                    </button>
                  ))}
              </div>
            )
          })}
        </div>
      )}

      <div className="tg-scroll" ref={scrollRef}>
        <div className="tg-body" ref={bodyRef} style={{ height: (lastHour - firstHour) * hourH }}>
          <div className="tg-hours" aria-hidden="true">
            {hours.map((h) => (
              <div key={h} style={{ height: hourH }}>
                <span>{h === firstHour ? '' : fmtTime(Date.UTC(2020, 0, 1, h), 'UTC', settings.hour12)}</span>
              </div>
            ))}
          </div>
          {days.map((day, i) => (
            <div key={day} className={cx('tg-col', day === today && 'today', day < today && settings.dimPast && 'past')} onPointerDown={(e) => startCreate(e, day)}>
              {columns[i].map((s) => (
                <EventBlock key={s.occ.key + (s.startsHere ? '' : ':cont')} seg={s} offset={offset} px={px} dragging={!!drag?.moved && drag.occ?.key === s.occ.key} leaving={s.occ.eventId ? affected.get(s.occ.eventId) : undefined} onDrag={startBlockDrag} />
              ))}
              {drag?.mode === 'create' && drag.moved && drag.day === day && (
                <div className="tg-draft" style={{ top: (minutesOfDay(drag.start, tz) - offset) * px, height: ((drag.end - drag.start) / MIN) * px }}>
                  {fmtTime(drag.start, tz, settings.hour12)} to {fmtTime(drag.end, tz, settings.hour12)}
                </div>
              )}
              {day === today && nowMin >= offset && nowMin <= lastHour * 60 && <div className="tg-now" style={{ top: (nowMin - offset) * px }} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function EventBlock({ seg, offset, px, dragging, leaving, onDrag }: { seg: Segment; offset: number; px: number; dragging: boolean; leaving?: 'move' | 'delete'; onDrag(e: React.PointerEvent, occ: ViewOcc, mode: 'move' | 'resize'): void }) {
  const { doc, now, tz, subjects, dispatch } = useStore()
  const ui = useUi()
  const o = seg.occ
  const height = Math.max((seg.bottom - seg.top) * px - 2, 19)
  const subject = o.subjectId ? subjects.get(o.subjectId) : undefined
  const past = o.end < now && doc.settings.dimPast && !o.ghost
  const compact = height < 38
  const style = {
    ...colorVar(o.color),
    top: (seg.top - offset) * px,
    height,
    left: `calc(${(seg.col / seg.cols) * 100}% + 1px)`,
    width: `calc(${100 / seg.cols}% - 3px)`
  }
  const time = `${fmtTime(o.start, tz, doc.settings.hour12)}–${fmtTime(o.end, tz, doc.settings.hour12)}`
  const resolve = (accept: boolean) => o.ghost && dispatch({ type: 'proposal/resolve', proposalId: o.ghost.proposalId, accept: accept ? [o.ghost.changeId] : [], reject: accept ? [] : [o.ghost.changeId], at: Date.now() })
  return (
    <div
      data-key={o.key}
      role="button"
      tabIndex={0}
      aria-label={`${o.title}, ${time}${o.done ? ', ' + t('done') : ''}${o.ghost ? ', ' + t('proposed') : ''}`}
      className={cx('ev', o.done && 'done', past && 'past', compact && 'compact', o.ghost && 'ghost', dragging && 'dragging', leaving && `leaving-${leaving}`, o.source === 'feed' && 'readonly', !seg.startsHere && 'cont-top', !seg.endsHere && 'cont-bottom')}
      style={style}
      onPointerDown={(e) => onDrag(e, o, 'move')}
      onKeyDown={(e) => {
        if (e.key === 'Enter') ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())
        if (e.key === ' ' && !o.ghost) {
          e.preventDefault()
          setDone(dispatch, o, !o.done)
        }
      }}
    >
      <div className="ev-main">
        <span className="ev-title">
          {subject && <ClassMark s={subject} plain />}
          {o.title}
        </span>
        {!compact && <span className="ev-time">{time}</span>}
        {height > 82 && o.location && (
          <span className="ev-loc">
            <MapPin size={11} />
            {o.location}
          </span>
        )}
      </div>
      {o.ghost ? (
        <div className="ghost-actions">
          <button type="button" aria-label={t('Accept this change')} title={t('Accept this change')} onPointerDown={(e) => e.stopPropagation()} onClick={() => resolve(true)}>
            <CheckIcon size={13} />
          </button>
          <button type="button" aria-label={t('Reject this change')} title={t('Reject this change')} onPointerDown={(e) => e.stopPropagation()} onClick={() => resolve(false)}>
            <X size={13} />
          </button>
        </div>
      ) : (
        <Check small checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />
      )}
      {o.source === 'local' && seg.endsHere && <div className="ev-resize" onPointerDown={(e) => onDrag(e, o, 'resize')} />}
    </div>
  )
}
