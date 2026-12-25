// Week and day view: a time grid with drag to create, move and resize.

import { Check as CheckIcon, MapPin, X } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { foldColumns, isBar, moveSpan, packColumns, shiftClock, type Folded, type Packed, type Span } from '../../../core/calendar-layout'
import { shortLabel } from '../../../core/subjects'
import { DAY, MIN, addDays, atTime, dayKey, dayStart, diffDays, fmtTime, minutesOfDay, parseDayKey, weekNumber, weekdayOf, WEEKDAYS } from '../../../core/time'
import { clamp } from '../../../core/util'
import { madeTodo, setDone, useUi } from '../app-context'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore, type ViewOcc } from '../store'
import { Check, colorVar, cx } from '../ui'
import { dayAt, panelIsOpen, useCreate, useDayDrag, useDrag, useDropped, type Press } from './drag'
import { useDues, type Due } from './due'
import { itemKeys } from './item-keys'
import { DayLanes, HELD, dayItems } from './lanes'
import { useSlide } from './use-slide'

const SNAP = 15
const MIN_HOUR_HEIGHT = 34
/** The lowest a block is drawn, and the narrowest one that still says something. */
const MIN_BLOCK = 19
const MIN_COLUMN = 56
/** Below this width a block shows its title only. */
const NARROW = 88
/** Below this width there is no room for the mark of the class, nor for when it ends. */
const SHORT_TIME = 116
/** Wide enough for the whole title. */
const ROOMY = 280
/** Room for "+4" beside events that are folded away. Matches .ev-more in calendar.css. */
const STRIP = 30
const LINE = 17.5
const ALL_DAY_ROWS = 5

const snap = (minutes: number) => Math.round(minutes / SNAP) * SNAP

/** The part of an event that falls on one day, in minutes from midnight. */
interface Segment {
  occ: ViewOcc
  top: number
  bottom: number
  startsHere: boolean
  endsHere: boolean
}

function segmentOn(day: string, occ: ViewOcc, { start, end }: Span, tz: string): Segment | null {
  const d0 = dayStart(day, tz)
  const d1 = dayStart(addDays(day, 1), tz)
  if (start >= d1 || (end <= d0 && !(start === end && start >= d0))) return null
  const startsHere = start >= d0
  const endsHere = end <= d1
  const top = startsHere ? minutesOfDay(start, tz) : 0
  const bottom = endsHere && end !== d1 ? minutesOfDay(end, tz) : 24 * 60
  return { occ, top, bottom: Math.max(bottom, top), startsHere, endsHere }
}

interface GridDrag extends Press, Span {
  mode: 'move' | 'resize' | 'create'
  occ?: ViewOcc
  /** Where it was grabbed. */
  day: string
  minute: number
  /** Held above the hours: the day it would lie on without any. */
  onto?: string
  rect?: DOMRect
}

export function TimeGrid({ days }: { days: string[] }) {
  const { doc, visible, affected, now, tz, today, dispatch } = useStore()
  const ui = useUi()
  const dues = useDues()
  const create = useCreate()
  const { settings } = doc
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  useSlide(rootRef, days[0])

  const from = dayStart(days[0], tz)
  const to = dayStart(addDays(days[days.length - 1], 1), tz)

  const { bars, timed, firstHour, lastHour } = useMemo(() => {
    const inView = visible.filter((o) => (o.end > from && o.start < to) || (o.start === o.end && o.start >= from && o.start < to))
    const timed = inView.filter((o) => !isBar(o))
    // Show the configured hours, stretched to include anything that falls outside them.
    let first = settings.dayStartHour
    let last = settings.dayEndHour
    for (const o of timed) {
      const sameDay = dayKey(o.start, tz) === dayKey(Math.max(o.start, o.end - 1), tz)
      if (!sameDay) {
        first = 0
        last = 24
        break
      }
      first = Math.min(first, Math.floor(minutesOfDay(o.start, tz) / 60))
      last = Math.max(last, Math.ceil((minutesOfDay(Math.max(o.start, o.end - 1), tz) + 1) / 60))
    }
    return { bars: inView.filter(isBar), timed, firstHour: clamp(first, 0, 23), lastHour: clamp(last, first + 1, 24) }
  }, [visible, from, to, tz, settings.dayStartHour, settings.dayEndHour])

  // The whole day fits the window; below a readable height it scrolls instead.
  const [room, setRoom] = useState({ height: 0, column: 0 })
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measure = () => setRoom({ height: el.clientHeight, column: bodyRef.current?.querySelector('.tg-col')?.clientWidth ?? 0 })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [days.length])
  const hourH = Math.max(MIN_HOUR_HEIGHT, (room.height - 1) / (lastHour - firstHour))
  const px = hourH / 60
  const offset = firstHour * 60

  // Start the day around now (or the first event) rather than at the top.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const target = days.includes(today) ? minutesOfDay(now, tz) - 120 : 8 * 60 - 30
    el.scrollTop = Math.max(0, (target - offset) * px)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days[0], days.length, room.height > 0])

  // ---- Dragging -------------------------------------------------------------

  /** The day and time under the pointer. Read from the page, so scrolling during a drag is counted too. */
  const under = (e: { clientX: number; clientY: number }): { day: string; minute: number } => {
    const cols = [...bodyRef.current!.querySelectorAll<HTMLElement>('.tg-col')]
    const { top } = cols[0].getBoundingClientRect()
    // Beside the hours counts as their edge.
    const area = scrollRef.current!.getBoundingClientRect()
    const y = clamp(e.clientY, area.top, area.bottom)
    const i = cols.findIndex((c) => e.clientX < c.getBoundingClientRect().right)
    return { day: days[i < 0 ? days.length - 1 : i], minute: (y - top) / px + offset }
  }

  const scrollAtEdge = (y: number, top = 20) => {
    const scroller = scrollRef.current!
    const edge = scroller.getBoundingClientRect()
    if (y > edge.bottom - 20) scroller.scrollTop += 12
    else if (y < edge.top + top) scroller.scrollTop -= 12
  }

  const dayDrag = useDayDrag((e, minutes) => {
    const area = scrollRef.current!.getBoundingClientRect()
    if (e.clientX < area.left || e.clientX > area.right || e.clientY < area.top || e.clientY > area.bottom) return null
    // It comes from above, so only the very edge scrolls up.
    scrollAtEdge(e.clientY, 4)
    const at = under(e)
    return atTime(at.day, clamp(Math.floor(at.minute / SNAP) * SNAP, 0, 24 * 60 - minutes), tz)
  })

  /** The to-do an event is the time of. */
  const todoOf = (o: ViewOcc) => doc.todos.find((x) => x.eventId && x.eventId === o.eventId)
  const linksOf = (o: ViewOcc) => !!doc.events.find((x) => x.id === o.eventId)?.linkedLectureKeys?.length

  const [dropped, save] = useDropped()
  const [drag, begin] = useDrag<GridDrag>(
    (d, e) => {
      if (d.occ && d.occ.source !== 'local') return d
      const onto = d.mode === 'move' && d.occ!.eventId && !d.occ!.ghost && !(todoOf(d.occ!) && linksOf(d.occ!)) && d.occ!.end - d.occ!.start <= DAY && e.clientY < scrollRef.current!.getBoundingClientRect().top - 8 ? dayAt(e.clientX, e.clientY) : undefined
      if (onto) return onto === d.onto ? d : { ...d, onto }
      if (d.onto) d = { ...d, onto: undefined }
      scrollAtEdge(e.clientY)
      const at = under(e)
      const by = snap(at.minute - d.minute)
      let next: Span
      if (d.mode === 'create') {
        const anchor = Math.floor(d.minute / SNAP) * SNAP
        const other = clamp(snap(at.minute), 0, 24 * 60)
        // The quarter that was pressed is always a part of it.
        next = { start: atTime(d.day, Math.min(anchor, other), tz), end: atTime(d.day, Math.max(anchor + SNAP, other), tz) }
      } else if (d.mode === 'resize') {
        next = { start: d.occ!.start, end: Math.max(shiftClock(d.occ!.end, 0, by, tz), d.occ!.start + SNAP * MIN) }
      } else if (scrollRef.current!.scrollTop <= 0 && e.clientY < scrollRef.current!.getBoundingClientRect().top - 8) {
        // Above the hours, but not over a day.
        next = { start: d.occ!.start, end: d.occ!.end }
      } else next = moveSpan(d.occ!, diffDays(d.day, at.day), by, tz)
      return next.start === d.start && next.end === d.end ? d : { ...d, ...next }
    },
    (d) => {
      if (d.mode === 'create') return create({ start: d.start, end: d.moved ? d.end : d.start + settings.defaultEventMinutes * MIN })
      if (!d.moved || d.occ!.source !== 'local') return ui.openEvent(d.occ!.key, d.rect)
      if (!d.onto) return save(d.occ!, d)
      if (todoOf(d.occ!)) dispatch(madeTodo(d.occ!, d.onto))
      else dispatch({ type: 'event/update', id: d.occ!.eventId!, patch: { allDay: true, date: d.onto, endDate: addDays(d.onto, 1) } })
    }
  )

  const startBlockDrag = (e: React.PointerEvent, occ: ViewOcc, mode: 'move' | 'resize') => {
    if (e.button !== 0) return
    e.stopPropagation()
    const rect = (e.currentTarget.closest('.ev') as HTMLElement).getBoundingClientRect()
    // From where it is shown: the last drag may not have come back from the document yet.
    const shown = { ...occ, ...dropped(occ) }
    begin({ mode, occ: shown, x: e.clientX, y: e.clientY, ...under(e), start: shown.start, end: shown.end, moved: false, rect })
  }

  const startCreate = (e: React.PointerEvent) => {
    // With the panel open this press closes it, and that is all it should do.
    if (e.button !== 0 || e.target !== e.currentTarget || panelIsOpen()) return
    const at = under(e)
    const minute = clamp(at.minute, offset, 24 * 60 - 1)
    const start = atTime(at.day, Math.floor(minute / SNAP) * SNAP, tz)
    begin({ mode: 'create', x: e.clientX, y: e.clientY, day: at.day, minute, start, end: start, moved: false })
  }

  const moving = drag?.moved && drag.occ?.source === 'local' ? drag : null

  const columns = useMemo(() => {
    const least = MIN_BLOCK / px
    const fit = Math.max(2, Math.floor(room.column / MIN_COLUMN))
    const keep = Math.max(1, Math.floor((room.column - STRIP) / MIN_COLUMN))
    return days.map((day) => {
      // What is being dragged floats above the rest, which stays put until it is dropped.
      const blocks = timed.flatMap((occ) => (occ.key === moving?.occ?.key ? [] : segmentOn(day, occ, dropped(occ), tz) ?? []))
      return foldColumns(packColumns(blocks, least), fit, keep, least)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.join(), timed, tz, px, room.column, moving?.occ?.key, dropped])

  const hours: number[] = []
  for (let h = firstHour; h < lastHour; h++) hours.push(h)
  const nowMin = minutesOfDay(now, tz)
  const week = weekNumber(days[0], settings.weekStart)
  // Held above the hours it already looks like what it becomes there.
  const onto = moving?.onto
  const todo = onto && todoOf(moving!.occ!)
  const held: Due[] = todo ? [{ key: HELD, kind: 'todo', title: todo.title, at: dayStart(onto, tz), day: onto, done: !!todo.doneAt, subject: doc.subjects.find((s) => s.id === todo.subjectId) }] : []
  const heldBar: ViewOcc[] = onto && !todo ? [{ ...moving!.occ!, key: HELD, allDay: true, start: dayStart(onto, tz), end: dayStart(addDays(onto, 1), tz) }] : []
  const items = dayItems([...bars, ...heldBar], [...dues.filter((d) => days.includes(d.day)), ...held], dayDrag, { start: from, end: to }, tz)
  const closesPanel = useRef(false)

  const block = (s: Segment & Omit<Packed<Segment>, keyof Segment> & { folded: boolean }, dragging: boolean) => (
    <EventBlock key={s.occ.key + (s.startsHere ? '' : ':cont')} seg={s} offset={offset} px={px} column={room.column} bodyHeight={(lastHour - firstHour) * hourH} dragging={dragging} leaving={s.occ.eventId ? affected.get(s.occ.eventId) : undefined} onDrag={startBlockDrag} />
  )

  return (
    <div className={cx('tg', days.length === 1 && 'single')} ref={rootRef} style={{ '--days': days.length, '--hour-h': `${hourH}px` } as React.CSSProperties}>
      <div className="tg-head">
        <div className="tg-gutter">{settings.showWeekNumbers && <span title={t('Week {n}', { n: week })}>{t('wk {n}', { n: week })}</span>}</div>
        {days.map((day) => (
          <div key={day} data-day={day} className={cx('tg-dayhead', day === today && 'today')}>
            <span className="dow">{t(WEEKDAYS[weekdayOf(day)]).slice(0, 3)}</span>
            <button type="button" className="daynum" onClick={() => ui.goTo(day, 'day')} title={t('Open this day')}>
              {parseDayKey(day).d}
            </button>
          </div>
        ))}
      </div>

      {items.length > 0 && (
        <div className="tg-allday" onPointerDownCapture={() => (closesPanel.current = panelIsOpen())}>
          {days.map((day, i) => (
            <div key={day} data-day={day} className="tg-allday-cell" style={{ gridColumn: i + 2 }} onClick={() => !closesPanel.current && create({ title: t('New'), start: 0, end: 0, allDay: true, date: day, endDate: addDays(day, 1) })} />
          ))}
          <div className="tg-lanes enters">
            <DayLanes items={items} days={days} rows={ALL_DAY_ROWS} drag={dayDrag} />
          </div>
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
          {days.map((day, i) => {
            const floating = moving && !onto && segmentOn(day, { ...moving.occ!, start: moving.start, end: moving.end }, moving, tz)
            const made = drag?.mode === 'create' && drag.moved && drag.day === day ? drag : null
            const aside = dayDrag.aside && dayKey(dayDrag.aside.start, tz) === day ? dayDrag.aside : null
            const draft = made ?? aside
            return (
              <div key={day} data-day={day} className={cx('tg-col', day === today && 'today')} onPointerDown={startCreate}>
                <div className="tg-events enters">
                  {columns[i].shown.map((s) => block(s, false))}
                  {columns[i].strips.map((s) => (
                    <MoreStrip key={s.top} strip={s} offset={offset} px={px} onOpen={() => ui.openDay(day)} />
                  ))}
                  {floating && block({ ...floating, col: 0, cols: 1, span: 1, folded: false }, true)}
                </div>
                {draft && (
                  <div className="tg-draft" style={{ top: (minutesOfDay(draft.start, tz) - offset) * px, height: ((minutesOfDay(draft.end, tz) || 24 * 60) - minutesOfDay(draft.start, tz)) * px }}>
                    {aside && <b>{aside.title}</b>}
                    {fmtTime(draft.start, tz, settings.hour12)}–{fmtTime(draft.end, tz, settings.hour12)}
                  </div>
                )}
                {day === today && nowMin >= offset && nowMin <= lastHour * 60 && <div className="tg-now" style={{ top: (nowMin - offset) * px }} />}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Stands for events that would be too narrow to read, and opens the day. */
function MoreStrip({ strip, offset, px, onOpen }: { strip: Folded; offset: number; px: number; onOpen(): void }) {
  const label = t('{n} more', { n: strip.count })
  return (
    <button type="button" className="ev-more" aria-label={label} title={label} style={{ top: (strip.top - offset) * px, height: (strip.bottom - strip.top) * px - 2 }} onClick={onOpen}>
      +{strip.count}
    </button>
  )
}

interface BlockProps {
  seg: Packed<Segment> & { folded: boolean }
  offset: number
  px: number
  /** Width of the day, and height of all its hours. */
  column: number
  bodyHeight: number
  dragging: boolean
  leaving?: 'move' | 'delete'
  onDrag(e: React.PointerEvent, occ: ViewOcc, mode: 'move' | 'resize'): void
}

function EventBlock({ seg, offset, px, column, bodyHeight, dragging, leaving, onDrag }: BlockProps) {
  const { doc, now, tz, subjects, dispatch } = useStore()
  const ui = useUi()
  const o = seg.occ
  const height = Math.max((seg.bottom - seg.top) * px - 2, MIN_BLOCK)
  const room = seg.folded ? column - STRIP : column
  const width = (room * seg.span) / seg.cols
  const narrow = width < NARROW
  const lines = Math.max(1, Math.floor((height - 8) / LINE))
  const compact = lines === 1
  const showTime = !compact && !narrow
  const showPlace = showTime && lines > 3 && !!o.location
  const subject = o.subjectId ? subjects.get(o.subjectId) : undefined
  const titleLines = narrow ? Math.max(1, Math.floor((height - 6) / 14)) : clamp(lines - Number(showTime) - Number(showPlace), 1, 3)
  const past = o.end < now && doc.settings.dimPast && !o.ghost
  const title = width < ROOMY ? shortLabel(o, subject) : o.label
  const share = (part: number) => `calc((100% - ${seg.folded ? STRIP : 0}px) * ${part / seg.cols}`
  const style = {
    ...colorVar(o.color),
    // A short event at the end of the day still has to be seen.
    top: Math.min((seg.top - offset) * px, bodyHeight - height),
    height,
    left: `${share(seg.col)} + 1px)`,
    width: `${share(seg.span)} - 3px)`,
    '--lines': titleLines
  } as React.CSSProperties
  const time = `${fmtTime(o.start, tz, doc.settings.hour12)}–${fmtTime(o.end, tz, doc.settings.hour12)}`
  const resolve = (accept: boolean) => o.ghost && dispatch({ type: 'proposal/resolve', proposalId: o.ghost.proposalId, accept: accept ? [o.ghost.changeId] : [], reject: accept ? [] : [o.ghost.changeId], at: Date.now() })
  return (
    <div
      data-key={o.key}
      role="button"
      tabIndex={0}
      aria-label={`${o.label}, ${time}${o.done ? ', ' + t('done') : ''}${o.ghost ? ', ' + t('proposed') : ''}`}
      title={compact || width < SHORT_TIME || title !== o.label ? `${o.label}, ${time}` : undefined}
      className={cx('ev', o.category === 'exam' && 'exam', o.done && 'done', past && 'past', compact && 'compact', narrow && 'narrow', o.ghost && 'ghost', dragging && 'dragging', leaving && `leaving-${leaving}`, o.source === 'feed' && 'readonly', !seg.startsHere && 'cont-top', !seg.endsHere && 'cont-bottom')}
      style={style}
      onPointerDown={(e) => onDrag(e, o, 'move')}
      // Without a pointer: a screen reader or another program that presses the button.
      onClick={(e) => e.detail === 0 && e.target === e.currentTarget && ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}
      onKeyDown={itemKeys((rect) => ui.openEvent(o.key, rect), o.ghost ? undefined : () => setDone(dispatch, o, !o.done))}
    >
      <div className="ev-main">
        <span className={cx('ev-title', titleLines === 1 && 'one')}>
          {subject && width >= SHORT_TIME && <ClassMark s={subject} plain />}
          {title}
        </span>
        {showTime && <span className="ev-time">{width < SHORT_TIME ? fmtTime(o.start, tz, doc.settings.hour12) : time}</span>}
        {showPlace && (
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
        !narrow && <Check small checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />
      )}
      {o.source === 'local' && seg.endsHere && <div className="ev-resize" onPointerDown={(e) => onDrag(e, o, 'resize')} />}
    </div>
  )
}
