// Details and editing for one event, shown next to it.

import { moveSpan } from '../../core/calendar-layout'
import { canBeDone, keysOf, overlayOf } from '../../core/done'
import { shortName } from '../../core/subjects'
import { ArrowUpRight, EyeOff, Link2, ListTodo, Lock, MapPin, Repeat2, Sparkles, Trash2, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { activitiesOf } from '../../core/timetable'
import { DAY, MIN, addDays, atTime, dayKey, diffDays, fmtDayLong, fmtDuration, fmtDayShort, fmtTime, isDayKey, minutesOfDay, parseHHMM, fmtHHMM } from '../../core/time'
import type { Category, LocalEvent, Overlay } from '../../core/types'
import { waitingFor } from '../../core/moments'
import { readThought, thoughtAction } from '../../core/notes'
import { newId } from '../../core/util'
import { madeTodo, rememberCalendar, setDone, useUi } from './app-context'
import { t } from './i18n'
import { useStore, type ViewOcc } from './store'
import { CommitInput, CommitTextarea, DateField, NumberField, TimeField } from './fields'
import { Check, IconButton, Menu, Segmented, Switch, colorVar, cx, useEscape } from './ui'

const CATEGORY_LABELS: Record<Category, string> = { lecture: 'Lecture', exercise: 'Exercise', lab: 'Lab', seminar: 'Seminar', exam: 'Exam', study: 'Study session', other: 'Other' }
const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[]

/** Messages sit at the bottom of the window. The panel's buttons stay clear of them. */
const MESSAGE_ROOM = 72

export function EventPanel({ occKey, anchor, onClose }: { occKey: string; anchor?: DOMRect; onClose(): void }) {
  const { visible, all, freshId } = useStore()
  const occ: ViewOcc | undefined = visible.find((o) => o.key === occKey) ?? all.find((o) => keysOf(o).includes(occKey))
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const seen = useRef(false)

  // Close when the event goes away (deleted, or its proposal was resolved).
  useEffect(() => {
    if (occ) seen.current = true
    else if (seen.current) onClose()
  }, [occ, onClose])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const a = anchor ?? document.querySelector(`[data-key="${CSS.escape(occKey)}"]`)?.getBoundingClientRect()
    const w = el.offsetWidth
    const h = el.offsetHeight
    const vw = window.innerWidth
    const vh = window.innerHeight
    if (!a) return setPos({ left: (vw - w) / 2, top: Math.max(70, (vh - h) / 2) })
    let left = a.right + 10
    if (left + w > vw - 12) left = a.left - w - 10
    if (left < 12) left = Math.min(vw - w - 12, Math.max(12, a.left))
    setPos({ left, top: Math.max(58, Math.min(a.top - 8, vh - h - MESSAGE_ROOM)) })
    // Re-measure once the content exists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [occKey, !!occ])

  useEffect(() => {
    const down = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (ref.current?.contains(target) || target.closest('.date-pop, .ev, .mchip, .agenda-row, .peek-row, .sp-row, .tl-ev, .rows, .modal, .toasts, .menu')) return
      onClose()
    }
    document.addEventListener('mousedown', down)
    return () => document.removeEventListener('mousedown', down)
  }, [onClose])
  useEscape(onClose, !!occ)

  if (!occ) return null
  return (
    <div ref={ref} className="panel" role="dialog" aria-label={t('Event details')} style={{ ...colorVar(occ.color), left: pos?.left ?? -9999, top: pos?.top ?? 0 }}>
      {occ.ghost ? <GhostBody occ={occ} onClose={onClose} /> : occ.allDay && occ.eventId === freshId ? <NewBody occ={occ} onClose={onClose} /> : occ.source === 'local' ? <LocalBody occ={occ} onClose={onClose} /> : <FeedBody occ={occ} onClose={onClose} />}
    </div>
  )
}

/** What was kept for this event, to be ticked off there and then. */
function Waiting({ occ }: { occ: ViewOcc }) {
  const { doc, nextOf, dispatch } = useStore()
  // Ticked ones stay until the panel is closed, so a slip can be put right.
  const [ticked, setTicked] = useState<string[]>([])
  const open = new Set(waitingFor(occ, doc.todos, nextOf).map((x) => x.id))
  const list = doc.todos.filter((x) => open.has(x.id) || ticked.includes(x.id))
  if (!list.length) return null
  return (
    <ul className="panel-waiting" aria-label={t('Kept for this')}>
      {list.map((x) => (
        <li key={x.id} className={cx(!!x.doneAt && 'done')}>
          <Check small checked={!!x.doneAt} label={x.title} onChange={(done) => (setTicked((l) => [...l, x.id]), dispatch({ type: 'todo/done', id: x.id, done, at: Date.now() }))} />
          <span>{x.title}</span>
        </li>
      ))}
    </ul>
  )
}

function whenText(o: ViewOcc, tz: string, hour12: boolean): string {
  if (o.allDay) {
    const first = dayKey(o.start, tz)
    const last = dayKey(o.end - 1, tz)
    return first === last ? fmtDayLong(first) : `${fmtDayShort(first)} to ${fmtDayShort(last)}`
  }
  return `${fmtDayLong(dayKey(o.start, tz))}, ${fmtTime(o.start, tz, hour12)}–${fmtTime(o.end, tz, hour12)} (${fmtDuration((o.end - o.start) / MIN)})`
}

function SubjectSelect({ value, onChange, auto, open }: { value: string; onChange(v: string): void; auto?: string; open?: string }) {
  const { doc } = useStore()
  const ui = useUi()
  return (
    <span className="panel-subject">
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t('Class')}>
      <option value="auto">{auto ? t('Automatic ({name})', { name: auto }) : t('Automatic (by class rules)')}</option>
      <option value="none">{t('No class')}</option>
      {doc.subjects
        .filter((s) => !s.archived)
        .map((s) => (
          <option key={s.id} value={s.id}>
            {shortName(s)} {s.alias ? s.code : s.name}
          </option>
        ))}
    </select>
      {open && (
        <IconButton label={t('Open the class page')} onClick={() => ui.openSubject(open)}>
          <ArrowUpRight size={14} />
        </IconButton>
      )}
    </span>
  )
}

function TypeSelect({ value, onChange }: { value: string; onChange(v: string): void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t('Type')}>
      <option value="auto">{t('Automatic')}</option>
      {CATEGORIES.map((c) => (
        <option key={c} value={c}>
          {t(CATEGORY_LABELS[c])}
        </option>
      ))}
    </select>
  )
}

/** Something new on a day, without an hour. A to-do and an event are both that, so it asks which. */
function NewBody({ occ, onClose }: { occ: ViewOcc; onClose(): void }) {
  const { doc, tz, dispatch } = useStore()
  const [text, setText] = useState('')
  const [kind, setKind] = useState<'todo' | 'event'>('todo')
  const input = useRef<HTMLInputElement>(null)
  const saved = useRef(false)
  const day = dayKey(occ.start, tz)
  const save = () => {
    const title = text.trim()
    if (saved.current || !title) return
    saved.current = true
    if (kind === 'event') return dispatch({ type: 'event/update', id: occ.eventId!, patch: { title } })
    dispatch({ type: 'event/remove', id: occ.eventId! })
    const read = readThought(title, 'todo', doc.subjects, day)
    // The day is the one that was clicked, so a day in the words stays in the words.
    dispatch(thoughtAction({ kind: 'todo', text: read && !read.dueOn ? read.text : title, subjectId: read?.subjectId, dueOn: day }, newId(), Date.now()))
  }
  const latest = useRef(save)
  latest.current = save
  // Closing it keeps what was written, like every other field.
  useEffect(() => () => latest.current(), [])
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save()
        if (kind === 'todo' || !text.trim()) onClose()
      }}
    >
      <header className="panel-head">
        <input ref={input} className="panel-title" value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === 'todo' ? t('What do you have to do?') : t('What is happening?')} aria-label={t('Title')} autoFocus />
        <IconButton label={t('Close')} onClick={onClose}>
          <X size={16} />
        </IconButton>
      </header>
      <div className="panel-body">
        <div className="panel-new">
          <Segmented label={t('To-do or event')} value={kind} onChange={(k) => (setKind(k), input.current!.focus())} options={[{ value: 'todo', label: t('To-do') }, { value: 'event', label: t('Event') }]} />
          <span>{fmtDayShort(day)}</span>
          <button type="submit" className="btn primary small" disabled={!text.trim()}>
            {t('Add')}
          </button>
        </div>
      </div>
    </form>
  )
}

function LocalBody({ occ, onClose }: { occ: ViewOcc; onClose(): void }) {
  const { doc, tz, all, stats, dispatch } = useStore()
  const ev = doc.events.find((e) => e.id === occ.eventId)
  if (!ev) return null
  const update = (patch: Partial<LocalEvent>) => dispatch({ type: 'event/update', id: ev.id, patch })
  const day = ev.allDay && ev.date ? ev.date : dayKey(ev.start, tz)
  const startMin = minutesOfDay(ev.start, tz)
  const duration = ev.end - ev.start
  const endMin = minutesOfDay(ev.end, tz)
  const lastDay = ev.allDay && ev.endDate ? addDays(ev.endDate, -1) : dayKey(ev.end, tz)
  /** The to-do this is the time of. Then there is no "All day": without hours it is that to-do. */
  const todo = doc.todos.find((x) => x.eventId === ev.id)
  const autoSubject = doc.subjects.find((s) => s.id === occ.subjectId)
  const linked = (ev.linkedLectureKeys ?? []).map((k) => ({ key: k, occ: all.find((o) => keysOf(o).includes(k)) }))
  const candidates = occ.subjectId ? (stats.get(occ.subjectId)?.backlog ?? []).filter((o) => !keysOf(o).some((k) => ev.linkedLectureKeys?.includes(k))) : []

  // Repeating makes real copies, so each one can be moved or ticked off on its own.
  const [repeating, setRepeating] = useState(false)
  const [every, setEvery] = useState(1)
  const [mode, setMode] = useState<'count' | 'until'>('count')
  const [count, setCount] = useState(4)
  const [picked, setUntil] = useState('')
  const until = picked >= day ? picked : addDays(day, 8 * 7)
  const copies: string[] = []
  // Days the series already has are left alone, so adding again never doubles it.
  const taken = new Set(ev.seriesId ? doc.events.filter((e) => e.seriesId === ev.seriesId).map((e) => (e.allDay && e.date ? e.date : dayKey(e.start, tz))) : [])
  for (let k = 1; k <= 60 && (mode === 'until' || copies.length < count); k++) {
    const d = addDays(day, 7 * every * k)
    if (mode === 'until' && d > until) break
    if (!taken.has(d)) copies.push(d)
  }
  const createCopies = () => {
    const seriesId = ev.seriesId ?? newId()
    const events = copies.map((d): LocalEvent => {
      const copy: LocalEvent = { ...ev, id: newId(), seriesId }
      delete copy.done
      delete copy.doneAt
      delete copy.linkedLectureKeys
      if (ev.allDay && ev.date && ev.endDate) Object.assign(copy, { date: d, endDate: addDays(d, Math.max(1, diffDays(ev.date, ev.endDate))) })
      else Object.assign(copy, moveSpan(ev, diffDays(day, d), 0, tz))
      return copy
    })
    dispatch({ type: 'event/addMany', events, series: { eventId: ev.id, seriesId } })
    setRepeating(false)
  }

  const setDay = (next: string) => {
    if (!isDayKey(next)) return
    if (ev.allDay && ev.date && ev.endDate) return update({ date: next, endDate: addDays(next, Math.max(1, diffDays(ev.date, ev.endDate))) })
    const { start, end } = moveSpan(ev, diffDays(day, next), 0, tz)
    update({ start, end })
  }
  const setStart = (v: string) => {
    const m = parseHHMM(v, -1)
    if (m < 0) return
    const start = atTime(day, m, tz)
    update({ start, end: start + duration })
  }
  const setEnd = (v: string) => {
    const m = parseHHMM(v, -1)
    if (m < 0) return
    let end = atTime(lastDay, m, tz)
    if (end <= ev.start) end = atTime(addDays(day, 1), m, tz)
    // An evening that ran past midnight and is cut short ends the same day again.
    else if (end - ev.start > DAY && lastDay === addDays(day, 1)) end = atTime(day, m, tz)
    update({ end })
  }
  const setLastDay = (next: string) => {
    if (ev.allDay) return update({ date: day, endDate: addDays(next < day ? day : next, 1) })
    const end = atTime(next, endMin, tz)
    if (end > ev.start) update({ end })
  }
  const toggleAllDay = (on: boolean) => {
    // The time stays in the event, so switching back finds it again.
    if (on) return update({ allDay: true, date: day, endDate: addDays(dayKey(ev.end - 1, tz), 1) })
    const timed = ev.start > 0 && duration > 0
    const start = atTime(day, timed ? startMin : 9 * 60, tz)
    update({ allDay: false, date: undefined, endDate: undefined, start, end: start + (timed ? duration : doc.settings.defaultEventMinutes * MIN) })
  }

  return (
    <>
      <header className="panel-head">
        {canBeDone(occ) && <Check checked={!!ev.done} onChange={(v) => setDone(dispatch, occ, v)} />}
        <CommitInput className="panel-title" value={ev.title} onCommit={(v) => update({ title: v.trim() || ev.title })} aria-label={t('Title')} autoFocus={ev.title === 'New event'} onFocus={(e) => ev.title === 'New event' && e.currentTarget.select()} />
        <IconButton label={t('Close')} onClick={onClose}>
          <X size={16} />
        </IconButton>
      </header>
      <div className="panel-body">
        <Waiting occ={occ} />
        <div className="panel-when">
          <DateField value={day} onCommit={setDay} aria-label={t('Date')} />
          {!ev.allDay && (
            <>
              <TimeField value={fmtHHMM(startMin)} onCommit={setStart} aria-label={t('Start')} />
              <span>{t('to')}</span>
              <TimeField value={fmtHHMM(endMin)} onCommit={setEnd} aria-label={t('End')} />
            </>
          )}
          {(ev.allDay || ev.end - ev.start > DAY) && (
            <>
              <span>{t('to')}</span>
              <DateField value={lastDay} min={day} onCommit={setLastDay} aria-label={t('Last day')} />
            </>
          )}
        </div>
        {(!todo || ev.allDay) && <Switch checked={!!ev.allDay} onChange={toggleAllDay} label={t('All day')} />}
        {ev.allDay && <Switch checked={!!ev.busy} onChange={(busy) => update({ busy: busy || undefined })} label={t('Busy')} hint={t('No study time is planned then')} />}
        <div className="panel-grid">
          <span>{t('Calendar')}</span>
          <select
            value={ev.calendarId}
            onChange={(e) => {
              rememberCalendar(e.target.value)
              update({ calendarId: e.target.value })
            }}
            aria-label={t('Calendar')}
          >
            {doc.calendars
              .filter((c) => c.kind === 'local')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
          <span>{t('Class')}</span>
          <SubjectSelect open={occ.subjectId} value={ev.subjectId === null ? 'none' : (ev.subjectId ?? 'auto')} auto={ev.subjectId === undefined ? shortName(autoSubject) : undefined} onChange={(v) => update({ subjectId: v === 'auto' ? undefined : v === 'none' ? null : v })} />
          <span>{t('Type')}</span>
          <TypeSelect value={ev.category ?? 'auto'} onChange={(v) => update({ category: v === 'auto' ? undefined : (v as Category) })} />
          <span>{t('Where')}</span>
          <CommitInput value={ev.location ?? ''} placeholder={t('Add a place')} onCommit={(v) => update({ location: v.trim() || undefined })} aria-label={t('Location')} />
        </div>
        <CommitTextarea value={ev.notes ?? ''} placeholder={t('Notes')} rows={3} onCommit={(v) => update({ notes: v.trim() || undefined })} aria-label={t('Notes')} />

        {(linked.length > 0 || candidates.length > 0) && (
          <div className="panel-links">
            <div className="panel-sub">
              <Link2 size={13} /> {t('Lectures this session covers')}
            </div>
            {linked.map(({ key, occ: l }) => (
              <div key={key} className="panel-link">
                <span>{l ? `${l.label}, ${fmtDayShort(dayKey(l.start, tz))}` : t('A lecture that is no longer in the calendar')}</span>
                <IconButton label={t('Unlink')} onClick={() => update({ linkedLectureKeys: ev.linkedLectureKeys!.filter((k) => k !== key) })}>
                  <X size={13} />
                </IconButton>
              </div>
            ))}
            {candidates.length > 0 && (
              <select
                value=""
                onChange={(e) => e.target.value && update({ linkedLectureKeys: [...(ev.linkedLectureKeys ?? []), e.target.value], category: ev.category ?? 'study' })}
                aria-label={t('Link an unreviewed lecture')}
              >
                <option value="">{t('Link an unreviewed lecture…')}</option>
                {candidates.map((o) => (
                  <option key={o.key} value={o.key}>
                    {fmtDayShort(dayKey(o.start, tz))}: {o.label}
                  </option>
                ))}
              </select>
            )}
            <p className="hint">{t('Ticking off the session marks these lectures as reviewed.')}</p>
          </div>
        )}
      </div>
      {repeating && (
        <div className="panel-repeat">
          <span>{t('Every')}</span>
          <NumberField min={1} max={8} value={every} onChange={setEvery} aria-label={t('Weeks between')} />
          <span>{every === 1 ? t('week') : t('weeks')}</span>
          <select value={mode} onChange={(e) => setMode(e.target.value as 'count' | 'until')} aria-label={t('Ends')}>
            <option value="count">{t('this many times')}</option>
            <option value="until">{t('until')}</option>
          </select>
          {mode === 'count' ? <NumberField min={1} max={52} value={count} onChange={setCount} aria-label={t('How many more')} /> : <DateField value={until} onCommit={(d) => setUntil(d < day ? day : d)} aria-label={t('Last date')} />}
          <button type="button" className="btn primary small" disabled={!copies.length} onClick={createCopies}>
            {t('Add {n}', { n: copies.length })}
          </button>
        </div>
      )}
      <footer className="panel-foot">
        <button type="button" className={cx('btn ghost', repeating && 'on')} onClick={() => setRepeating(!repeating)}>
          <Repeat2 size={14} /> {ev.seriesId ? t('Repeat more') : t('Repeat')}
        </button>
        {!linked.length && (
          <button type="button" className="btn ghost" title={todo ? t('Give up the time and keep the to-do') : undefined} onClick={() => (dispatch(madeTodo(occ, todo?.dueOn ?? day)), onClose())}>
            <ListTodo size={14} /> {todo ? t('Back to to-do') : t('Make it a to-do')}
          </button>
        )}
        {ev.seriesId ? (
          <Menu
            label={t('Delete')}
            items={[
              { label: t('Delete this one'), onSelect: () => (dispatch({ type: 'event/remove', id: ev.id }), onClose()), danger: true },
              { label: t('Delete this and later ones'), onSelect: () => (dispatch({ type: 'event/removeSeries', seriesId: ev.seriesId!, from: ev.id }), onClose()), danger: true },
              { label: t('Delete the whole series'), onSelect: () => (dispatch({ type: 'event/removeSeries', seriesId: ev.seriesId! }), onClose()), danger: true }
            ]}
          >
            <Trash2 size={15} />
          </Menu>
        ) : (
          <button
            type="button"
            className="btn ghost danger"
            title={todo && !ev.done ? t('Delete the to-do and its time') : undefined}
            onClick={() => {
              // Deleting a to-do from its time deletes the to-do. "Back to to-do" is there to keep it.
              dispatch(todo && !ev.done ? { type: 'todo/remove', id: todo.id } : { type: 'event/remove', id: ev.id })
              onClose()
            }}
          >
            <Trash2 size={14} /> {t('Delete')}
          </button>
        )}
      </footer>
    </>
  )
}

function FeedBody({ occ, onClose }: { occ: ViewOcc; onClose(): void }) {
  const { doc, feeds, tz, calendars, subjects, dispatch } = useStore()
  const overlay = overlayOf(doc.overlays, keysOf(occ))
  const set = (patch: Partial<Overlay>) => dispatch({ type: 'overlay/set', key: occ.key.slice(2), also: occ.copies?.map((c) => c.key.slice(2)), patch })
  const subjectValue = overlay?.subjectId === null ? 'none' : (overlay?.subjectId ?? 'auto')
  const auto = overlay?.subjectId === undefined && occ.subjectId ? shortName(subjects.get(occ.subjectId)) : undefined
  const cal = calendars.get(occ.calendarId)
  return (
    <>
      <header className="panel-head">
        {canBeDone(occ) && <Check checked={occ.done} onChange={(v) => setDone(dispatch, occ, v)} label={occ.category !== 'lecture' ? undefined : occ.done ? t('Reviewed') : t('Mark as reviewed')} />}
        <h3 className="panel-title">{occ.label}</h3>
        <IconButton label={t('Close')} onClick={onClose}>
          <X size={16} />
        </IconButton>
      </header>
      <div className="panel-body">
        <p className="panel-whentext">{whenText(occ, tz, doc.settings.hour12)}</p>
        <Waiting occ={occ} />
        {occ.location && (
          <p className="panel-meta">
            <MapPin size={13} /> {occ.location}
          </p>
        )}
        <p className="panel-meta" title={t('From a calendar you subscribe to, so it is edited there')}>
          <Lock size={13} aria-label={t('Read only')} /> {calendars.get(occ.calendarId)?.name}
        </p>
        {occ.description && <p className="panel-desc">{occ.description}</p>}
        <div className="panel-grid">
          <span>{t('Class')}</span>
          <SubjectSelect open={occ.subjectId} value={subjectValue} auto={auto} onChange={(v) => set({ subjectId: v === 'auto' ? undefined : v === 'none' ? null : v })} />
          <span>{t('Type')}</span>
          <TypeSelect value={overlay?.category ?? 'auto'} onChange={(v) => set({ category: v === 'auto' ? undefined : (v as Category) })} />
        </div>
        <CommitTextarea value={overlay?.note ?? ''} placeholder={t('Your notes')} rows={3} onCommit={(v) => set({ note: v.trim() || undefined })} aria-label={t('Notes')} />
      </div>
      {cal?.school && (
        <footer className="panel-foot">
          <button
            type="button"
            className="btn ghost"
            title={t('Hides every “{title}”. Settings, Calendars has them all.', { title: occ.label })}
            onClick={() => {
              const { title } = activitiesOf(cal, feeds[cal.id]).find((a) => a.titles.includes(occ.title))!
              dispatch({ type: 'calendar/update', id: cal.id, patch: { shown: { ...cal.shown, [title]: false } } })
              onClose()
            }}
          >
            <EyeOff size={14} /> {t('Not mine')}
          </button>
        </footer>
      )}
    </>
  )
}

function GhostBody({ occ, onClose }: { occ: ViewOcc; onClose(): void }) {
  const { doc, tz, all, calendars, dispatch } = useStore()
  const g = occ.ghost!
  const proposal = doc.proposals.find((p) => p.id === g.proposalId)
  const resolve = (accept: boolean) => {
    dispatch({ type: 'proposal/resolve', proposalId: g.proposalId, accept: accept ? [g.changeId] : [], reject: accept ? [] : [g.changeId], at: Date.now() })
    onClose()
  }
  const linked = (occ.linkedLectureKeys ?? []).map((k) => all.find((o) => keysOf(o).includes(k))).filter(Boolean)
  return (
    <>
      <header className="panel-head">
        <span className="panel-spark">
          <Sparkles size={16} />
        </span>
        <h3 className="panel-title">{occ.label}</h3>
        <IconButton label={t('Close')} onClick={onClose}>
          <X size={16} />
        </IconButton>
      </header>
      <div className="panel-body">
        <p className="panel-whentext">{whenText(occ, tz, doc.settings.hour12)}</p>
        <p className="panel-meta">{g.kind === 'create' ? t('Proposed new event in {name}.', { name: calendars.get(occ.calendarId)?.name ?? occ.calendarName ?? '' }) : t('Proposed new time for an existing event.')}</p>
        {linked.length > 0 && (
          <p className="panel-meta">
            <Link2 size={13} /> {t('Covers')}: {linked.map((l) => `${l!.label}, ${fmtDayShort(dayKey(l!.start, tz))}`).join('; ')}
          </p>
        )}
        {proposal?.rationale && <p className="panel-desc">{proposal.rationale}</p>}
        <p className="hint">{t('Drag the block to another time before you accept it, if you like.')}</p>
      </div>
      <footer className="panel-foot">
        <button type="button" className={cx('btn', 'primary')} onClick={() => resolve(true)}>
          {t('Accept')}
        </button>
        <button type="button" className="btn ghost" onClick={() => resolve(false)}>
          {t('Reject')}
        </button>
      </footer>
    </>
  )
}
