// The widgets. Each one is a small component that reads from the store and a
// config object the user edits in place. To add a widget: add its type to
// WidgetType, its entries in core/defaults.ts, and a component here.
// Sizes come from the grid, so a widget fits itself to its box in home.css.

import { ClassMark } from '../ClassMark'
import { Flame, Pause, Play, Square, Wand2 } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { waitingFor } from '../../../core/moments'
import { packColumns } from '../../../core/calendar-layout'
import { WIDGET_CATALOG } from '../../../core/defaults'
import { keysOf, canBeDone } from '../../../core/done'
import { freeSlots, takesTime } from '../../../core/freetime'
import { leftToday, toHandIn } from '../../../core/headline'
import { activeDays, examPace, streak, studyMinutesByDay, weekLoad, type PaceStatus } from '../../../core/stats'
import { DAY, HOUR, MIN, addDays, dayKey, dayStart, diffDays, fmtDayShort, fmtDuration, fmtTime, isoWeek, minutesOfDay, parseDayKey, startOfWeek, weekdayOf, WEEKDAYS } from '../../../core/time'
import { type SubjectStats, shortName, fullName, shortLabel } from '../../../core/subjects'
import type { WidgetInstance } from '../../../core/types'
import { clamp } from '../../../core/util'
import { inAny } from '../../../core/views'
import { setDone, useUi } from '../app-context'
import { DateField } from '../fields'
import { plural, t } from '../i18n'
import { MiniMonth } from '../MiniMonth'
import { useMissed, usePlanner } from '../planning'
import { useStore, type ViewOcc } from '../store'
import { Check, CommitInput, Segmented, colorVar, cx } from '../ui'
import { DueTick, dueClass, dueColor, dueWhen, openDue, openToday, useDues, type Due } from '../views/due'
import { focusTimer, useFocusTimer } from './focus-timer'
import { FreeTime } from './FreeTime'
import { Habits, HabitsMeta } from './Habits'
import { Links } from './Links'
import { Empty, Meta, str, useConfig, type WidgetProps } from './parts'
import { NotesWidget } from './NotesWidget'
import { TodoList, TodoMeta } from './Todo'
import { WeekReview, WeekReviewMeta } from './WeekReview'

export const widgetName = (type: string) => WIDGET_CATALOG.find((w) => w.type === type)?.name ?? type

// ---- Today ----------------------------------------------------------------------

function useDay(offset = 0) {
  const { visible, tz, today } = useStore()
  const from = dayStart(addDays(today, offset), tz)
  const to = dayStart(addDays(today, offset + 1), tz)
  return visible.filter((o) => !o.ghost && o.end > from && o.start < to)
}

function AgendaMeta() {
  const { visible, now, tz, today } = useStore()
  const left = leftToday(visible.filter((o) => !o.ghost), now, tz).length + openToday(useDues(), today)
  return left ? <Meta>{t('{n} left', { n: left })}</Meta> : null
}

/** What is left comes first, and of that what has no hour. What has been waits below it to be ticked off, then comes tomorrow. */
function Agenda() {
  const { doc, now, today } = useStore()
  const dues = useDues()
  const due = dues.filter((d) => d.day === today)
  const dueNext = dues.filter((d) => d.day === addDays(today, 1))
  const list = useDay()
  const tomorrow = useDay(1)
  const past = (o: ViewOcc) => !o.allDay && o.end <= now
  const left = list.filter((o) => !past(o))
  if (!list.length && !tomorrow.length && !due.length && !dueNext.length) return <Empty>{t('Nothing today or tomorrow.')}</Empty>
  return (
    <ul className={cx('rows', doc.settings.hour12 && 'h12')}>
      {due.map((d) => (
        <DueRow key={d.key} d={d} />
      ))}
      {left.map((o) => (
        <AgendaRow key={o.key} o={o} day={today} />
      ))}
      {!left.length && !due.some((d) => !d.done) && <li className="rows-note">{t('Nothing left today.')}</li>}
      {[
        { label: t('Earlier today'), day: today, dues: [], rows: list.filter(past) },
        { label: t('Tomorrow'), day: addDays(today, 1), dues: dueNext, rows: tomorrow }
      ].map(({ label, day, dues, rows }) => dues.length + rows.length > 0 && [<li key={label} className="rows-head">{label}</li>, ...dues.map((d) => <DueRow key={d.key} d={d} />), ...rows.map((o) => <AgendaRow key={label + o.key} o={o} day={day} past={past(o)} />)])}
    </ul>
  )
}

/** A to-do, hand-in or exam of the day, as a row among its events. */
function DueRow({ d }: { d: Due }) {
  const { tz, doc } = useStore()
  const ui = useUi()
  const when = dueWhen(d, tz, doc.settings.hour12)
  return (
    <li className={cx(d.done && 'done')} style={dueColor(d)}>
      <time>{d.kind === 'todo' ? when : fmtTime(d.at, tz, doc.settings.hour12)}</time>
      <i className="dot" />
      <button type="button" className="row-main" onClick={() => openDue(ui, d)}>
        <b title={d.title}>{d.title}</b>
        {d.subject && <span>{d.kind === 'handin' ? t('{code}, to hand in', { code: shortName(d.subject) }) : shortName(d.subject)}</span>}
      </button>
      <DueTick d={d} />
    </li>
  )
}

/** `day` is the day it is listed under: what began before that says when it ends. */
function AgendaRow({ o, past, day }: { o: ViewOcc; past?: boolean; day: string }) {
  const { tz, doc, subjects, dispatch, nextOf } = useStore()
  const kept = waitingFor(o, doc.todos, nextOf)
  const ui = useUi()
  const subject = o.subjectId ? subjects.get(o.subjectId) : undefined
  const code = shortName(subject)
  const sub = [code && !o.label.includes(code) ? code : '', o.location].filter(Boolean).join(', ')
  const time = o.allDay ? t('All day') : dayKey(o.start, tz) < day ? `–${fmtTime(o.end, tz, doc.settings.hour12)}` : fmtTime(o.start, tz, doc.settings.hour12)
  return (
    <li className={cx(o.done && 'done', past && 'past')} style={colorVar(o.color)}>
      <time>{time}</time>
      <i className="dot" />
      <button type="button" className="row-main" onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}>
        <b title={o.label}>{shortLabel(o, subject)}</b>
        <span>
          <i className="if-narrow">{time} </i>
          {sub || (o.allDay ? '' : fmtDuration((o.end - o.start) / MIN))}
        </span>
        {/* What was kept for it. It is ticked in the event itself, one press away. */}
        {kept.length > 0 && <span className="row-kept">{kept.length > 1 ? t('{title} and {n} more', { title: kept[0].title, n: kept.length - 1 }) : kept[0].title}</span>}
      </button>
      {canBeDone(o) && <Check checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />}
    </li>
  )
}

// ---- Now -----------------------------------------------------------------------------

function Now() {
  const { now, tz, doc, today } = useStore()
  const ui = useUi()
  const list = useDay().filter((o) => !o.allDay)
  const current = list.find((o) => o.start <= now && o.end > now)
  const next = list.find((o) => o.start > now)
  const minutes = (ms: number) => fmtDuration(Math.max(1, Math.round(ms / MIN)))
  return (
    <button type="button" className="now" style={colorVar((current ?? next)?.color ?? 'var(--spark)')} onClick={() => ui.goTo(today, 'day')}>
      <span className="big">
        <strong>{current ? minutes(current.end - now) : next ? minutes(next.start - now) : t('Free')}</strong>{' '}
        {current ? t('left of {title}', { title: current.label }) : next ? t('until {title}', { title: next.label }) : t('for the rest of the day')}
      </span>
      {current && (
        <span className="meter">
          <span className="meter-done" style={{ width: `${((now - current.start) / (current.end - current.start)) * 100}%` }} />
        </span>
      )}
      {(current || next) && <span className="now-next">{current ? (next ? t('Then {title}, {time}', { title: next.label, time: fmtTime(next.start, tz, doc.settings.hour12) }) : t('Nothing more today')) : [fmtTime(next!.start, tz, doc.settings.hour12), next!.location].filter(Boolean).join(', ')}</span>}
    </button>
  )
}

// ---- Countdown ------------------------------------------------------------------------

function Countdown({ w, configuring, onConfigure }: WidgetProps) {
  const { doc, now, tz, today } = useStore()
  const setConfig = useConfig(w)
  const exams = doc.subjects.filter((s) => !s.archived && s.examAt && s.examAt > now).sort((a, b) => a.examAt! - b.examAt!)
  const mode = str(w.config, 'mode', 'exam')
  const subject = exams.find((s) => s.id === w.config.subjectId) ?? exams[0]
  const customDate = str(w.config, 'date')
  const target = mode === 'date' && customDate ? { title: str(w.config, 'title', t('My date')), day: customDate, color: 'var(--accent)' } : subject ? { title: t('{code} exam', { code: shortName(subject) }), day: dayKey(subject.examAt!, tz), color: subject.color, at: subject.examAt } : null
  const days = target ? diffDays(today, target.day) : 0
  if (configuring)
    return (
      <div className="w-config">
        <select value={mode === 'date' ? 'date' : (subject?.id ?? '')} onChange={(e) => (e.target.value === 'date' ? setConfig({ mode: 'date' }) : setConfig({ mode: 'exam', subjectId: e.target.value }))} aria-label={t('Count down to')}>
          {exams.map((s) => (
            <option key={s.id} value={s.id}>
              {t('{code} exam', { code: shortName(s) })}
            </option>
          ))}
          <option value="date">{t('A date I choose')}</option>
        </select>
        {mode === 'date' && (
          <>
            <CommitInput value={str(w.config, 'title')} placeholder={t('What is it?')} onCommit={(v) => setConfig({ title: v })} aria-label={t('Title')} />
            <DateField value={customDate} onCommit={(date) => setConfig({ date })} aria-label={t('Date')} />
          </>
        )}
      </div>
    )
  if (!target) return <Empty action={{ label: t('Choose a date'), onSelect: () => (setConfig({ mode: 'date' }), onConfigure()) }}>{t('Nothing to count down to.')}</Empty>
  const unit = Math.abs(days) === 1 ? t('day') : t('days')
  return (
    <div className="big spread" style={colorVar(target.color)}>
      <strong>{Math.abs(days)}</strong>
      <span>
        <b>
          <i className="dot" /> {days === 0 ? t('Today: {title}', { title: target.title }) : days > 0 ? t('{unit} to {title}', { unit, title: target.title }) : t('{unit} since {title}', { unit, title: target.title })}
        </b>
        <small>
          {fmtDayShort(target.day)}
          {'at' in target && target.at ? `, ${fmtTime(target.at, tz, doc.settings.hour12)}` : ''}
        </small>
      </span>
    </div>
  )
}

// ---- Exam status ------------------------------------------------------------------------

const PACE: Record<PaceStatus, { label: string; tone: string }> = {
  done: { label: 'All reviewed', tone: 'good' },
  onTrack: { label: 'On track', tone: 'good' },
  behind: { label: 'Behind', tone: 'warn' },
  atRisk: { label: 'At risk', tone: 'bad' },
  past: { label: 'Finished', tone: 'muted' }
}

/** The way out of an empty class widget: the classes, or the first one. */
function useClassesAction() {
  const { doc, dispatch } = useStore()
  const ui = useUi()
  return doc.subjects.some((s) => !s.archived)
    ? { label: t('Open classes'), onSelect: () => dispatch({ type: 'ui/update', patch: { screen: 'classes' } }) }
    : { label: t('Add a class'), onSelect: () => ui.openSettings('subjects', 'new') }
}

function ExamStatus() {
  const { doc, stats, now, tz } = useStore()
  const ui = useUi()
  const toClasses = useClassesAction()
  const rows = doc.subjects
    .filter((s) => !s.archived && s.examAt && s.examAt > now - DAY)
    .sort((a, b) => a.examAt! - b.examAt!)
    .map((s) => ({ s, pace: examPace(s, stats.get(s.id)!, now, tz, doc.rules)! }))
  if (!rows.length) return <Empty action={toClasses}>{t('No exam dates yet.')}</Empty>
  return (
    <ul className="w-exams">
      {rows.map(({ s, pace }) => (
        <li key={s.id} style={colorVar(s.color)}>
          <button type="button" onClick={() => ui.openSubject(s.id)}>
            <span className="w-exam-days">
              <strong>{Math.max(0, pace.daysLeft)}</strong>
              {pace.daysLeft === 1 ? t('day') : t('days')}
            </span>
            <span className="w-exam-main">
              <strong>
                <ClassMark s={s} plain /> {shortName(s)}
              </strong>
              <span>
                {pace.remaining === 0
                  ? t('Nothing left to review')
                  : t('{n} left, {p} a day', { n: plural(pace.remaining, 'lecture', 'lectures'), p: pace.perDay < 1 ? pace.perDay.toFixed(1) : String(Math.ceil(pace.perDay)) })}
              </span>
            </span>
            <span className={cx('pill', PACE[pace.status].tone)}>{t(PACE[pace.status].label)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

// ---- Lecture progress ---------------------------------------------------------------------

/** One segment per lecture: reviewed, held, still to come. A plain bar once there are too many to count. */
export function LectureBar({ st }: { st: SubjectStats }) {
  const label = t('{reviewed} reviewed, {held} held, {total} in total', { reviewed: st.reviewed, held: st.held, total: st.total })
  if (st.total > 40 || !st.total)
    return (
      <span className="meter" role="img" aria-label={label}>
        <span className="meter-held" style={{ width: `${(st.held / Math.max(st.total, 1)) * 100}%` }} />
        <span className="meter-done" style={{ width: `${(st.reviewed / Math.max(st.total, 1)) * 100}%` }} />
      </span>
    )
  return (
    <span className="segs" role="img" aria-label={label}>
      {Array.from({ length: st.total }, (_, i) => (
        <i key={i} className={i < st.reviewed ? 'on' : i < st.held ? 'held' : ''} />
      ))}
    </span>
  )
}

function LectureMeta() {
  const { doc, stats } = useStore()
  const n = doc.subjects.filter((s) => !s.archived).reduce((sum, s) => sum + (stats.get(s.id)?.backlog.length ?? 0), 0)
  return n ? <Meta>{t('{n} to catch up', { n })}</Meta> : null
}

function LectureProgress() {
  const { doc, stats } = useStore()
  const ui = useUi()
  const toClasses = useClassesAction()
  const subjects = doc.subjects.filter((s) => !s.archived)
  if (!subjects.length) return <Empty action={toClasses}>{t('No classes yet.')}</Empty>
  const counted = subjects.filter((s) => stats.get(s.id)!.total > 0)
  if (!counted.length) return <Empty action={toClasses}>{t('No lectures yet.')}</Empty>
  return (
    <ul className="lectures">
      {counted.map((s) => {
        const st = stats.get(s.id)!
        return (
          <li key={s.id} style={colorVar(s.color)}>
            <button type="button" onClick={() => ui.openSubject(s.id)}>
              <span className="lectures-head">
                <b>{fullName(s)}</b>
                <span>{st.outOf ? t('{reviewed} of {held}', { reviewed: st.reviewed, held: st.outOf }) : t('{n} ahead', { n: st.total })}</span>
              </span>
              <LectureBar st={st} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

// ---- Catch-up list ----------------------------------------------------------------------------

function Backlog() {
  const { doc, stats, tz, dispatch } = useStore()
  const ui = useUi()
  const plan = usePlanner()
  const items = doc.subjects
    .filter((s) => !s.archived)
    .flatMap((s) => (stats.get(s.id)?.backlog ?? []).map((o) => ({ s, o })))
    .sort((a, b) => a.o.start - b.o.start)
  const open = new Set(doc.events.filter((e) => !e.done).flatMap((e) => e.linkedLectureKeys ?? []))
  if (!items.length) return <Empty>{t('All caught up.')}</Empty>
  return (
    <>
      <ul className="rows tight">
        {items.map(({ s, o }) => (
          <li key={o.key} style={colorVar(s.color)}>
            <Check small checked={false} onChange={() => setDone(dispatch, o, true)} label={t('Mark as reviewed')} />
            <i className="dot" />
            <button type="button" className="row-main" onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}>
              <b className="if-wide">{fullName(s)}</b>
              <b className="if-narrow">{shortName(s)}</b>
            </button>
            {keysOf(o).some((k) => open.has(k)) && <span className="pill">{t('planned')}</span>}
            <em>{fmtDayShort(dayKey(o.start, tz))}</em>
          </li>
        ))}
      </ul>
      <div className="w-actions">
        <span>{plural(items.length, 'lecture', 'lectures')}</span>
        <button type="button" className="btn small" onClick={() => plan.review()} title={t('Fit review sessions into the free time left this week, following your planning rules')}>
          <Wand2 size={13} /> {t('Plan them')}
        </button>
      </div>
    </>
  )
}

// ---- Generic progress bar -----------------------------------------------------------------------

function ProgressBar({ w, configuring }: WidgetProps) {
  const { doc, all, tz, today } = useStore()
  const setConfig = useConfig(w)
  const source = str(w.config, 'source', 'all')
  const range = str(w.config, 'range', 'week')
  const [kind, id] = source.split(':')
  const weekStart = startOfWeek(today, doc.settings.weekStart)
  const from = dayStart(range === 'today' ? today : range === 'month' ? today.slice(0, 8) + '01' : weekStart, tz)
  const to = range === 'today' ? dayStart(addDays(today, 1), tz) : range === 'month' ? from + 32 * DAY : dayStart(addDays(weekStart, 7), tz)
  const list = all.filter((o) => {
    if (!canBeDone(o)) return false
    if (o.start < from || o.start >= to) return false
    if (range === 'month' && dayKey(o.start, tz).slice(0, 7) !== today.slice(0, 7)) return false
    if (kind === 'calendar') return inAny(new Set([id]), o)
    if (kind === 'subject') return o.subjectId === id
    if (kind === 'study') return o.category === 'study'
    return doc.calendars.find((c) => c.id === o.calendarId)?.kind === 'local'
  })
  const done = list.filter((o) => o.done).length
  const pct = list.length ? Math.round((done / list.length) * 100) : 0
  const color = kind === 'calendar' ? doc.calendars.find((c) => c.id === id)?.color : kind === 'subject' ? doc.subjects.find((s) => s.id === id)?.color : undefined
  const name = kind === 'calendar' ? doc.calendars.find((c) => c.id === id)?.name : kind === 'subject' ? shortName(doc.subjects.find((s) => s.id === id)) : kind === 'study' ? t('Study sessions') : t('My own events')
  const rangeText = range === 'today' ? t('today') : range === 'month' ? t('this month') : t('this week')
  if (configuring)
    return (
      <div className="w-config">
        <select value={source} onChange={(e) => setConfig({ source: e.target.value })} aria-label={t('What to count')}>
          <option value="all">{t('Everything in my own calendars')}</option>
          <option value="study">{t('Study sessions')}</option>
          {doc.calendars.map((c) => (
            <option key={c.id} value={`calendar:${c.id}`}>
              {t('Calendar: {name}', { name: c.name })}
            </option>
          ))}
          {doc.subjects.map((s) => (
            <option key={s.id} value={`subject:${s.id}`}>
              {t('Class: {name}', { name: shortName(s) })}
            </option>
          ))}
        </select>
        <select value={range} onChange={(e) => setConfig({ range: e.target.value })} aria-label={t('Period')}>
          <option value="today">{t('Today')}</option>
          <option value="week">{t('This week')}</option>
          <option value="month">{t('This month')}</option>
        </select>
      </div>
    )
  return (
    <div className="big spread" style={colorVar(color ?? 'var(--accent)')}>
      <strong>{list.length ? `${pct}%` : '–'}</strong>
      <span>
        <b>
          {name ?? t('Removed')}, {rangeText}
        </b>
        <small>{list.length ? t('{done} of {total} done', { done, total: list.length }) : t('Nothing planned')}</small>
      </span>
      <div className="meter tall" role="progressbar" aria-label={name} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span className="meter-done" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

// ---- Deadlines -----------------------------------------------------------------------------------

function DeadlineMeta() {
  const n = toHandIn(useStore().doc.subjects)
  return n ? <Meta>{t('{n} open', { n })}</Meta> : null
}

function Deadlines() {
  const { doc, now, tz, today, dispatch } = useStore()
  const ui = useUi()
  const toClasses = useClassesAction()
  const items = doc.subjects
    .filter((s) => !s.archived)
    .flatMap((s) => [
      ...s.deadlines.filter((d) => !d.done).map((d) => ({ s, id: d.id, title: d.title, at: d.dueAt, exam: false })),
      ...(s.examAt && s.examAt > now ? [{ s, id: 'exam', title: t('Exam'), at: s.examAt, exam: true }] : [])
    ])
    .sort((a, b) => a.at - b.at)
  if (!items.length) return <Empty action={toClasses}>{t('Nothing to hand in.')}</Empty>
  return (
    <ul className="rows">
      {items.map((d) => {
        const days = diffDays(today, dayKey(d.at, tz))
        const when = d.at < now ? t('Overdue') : days === 0 ? t('Today') : days === 1 ? t('Tomorrow') : days < 7 ? t(WEEKDAYS[weekdayOf(dayKey(d.at, tz))]) : fmtDayShort(dayKey(d.at, tz)).slice(4)
        return (
          <li key={d.s.id + d.id} style={colorVar(d.s.color)}>
            <i className={cx('dot', d.exam && 'diamond')} />
            <button type="button" className="row-main" onClick={() => ui.openSubject(d.s.id)}>
              <b>{d.title}</b>
              <span>
                {/* On its own line when it is narrow, so the title keeps its room. */}
                <i className={cx('if-narrow', days < 2 && 'soon')}>{when}</i>                 {fullName(d.s)}
              </span>
            </button>
            <em className={cx(days < 2 && 'soon')}>{when}</em>
            {!d.exam && <Check small checked={false} label={t('Mark {title} as handed in', { title: d.title })} onChange={() => dispatch({ type: 'deadline/update', subjectId: d.s.id, id: d.id, patch: { done: true } })} />}
          </li>
        )
      })}
    </ul>
  )
}

// ---- Study time this week -----------------------------------------------------------------------------

function MissedMeta() {
  const plan = usePlanner()
  const missed = useMissed()
  return missed ? (
    <button type="button" className="widget-meta" title={t('Find new times for the study sessions that did not happen')} onClick={() => plan.missed()}>
      {t('Move {n} missed', { n: missed })}
    </button>
  ) : null
}

function StudyLoad() {
  const { doc, visible, now, tz, today } = useStore()
  const weekStart = startOfWeek(today, doc.settings.weekStart)
  const from = dayStart(weekStart, tz)
  const to = dayStart(addDays(weekStart, 7), tz)
  const data = useMemo(() => {
    const week = visible.filter((o) => !o.ghost && takesTime(o) && o.end > from && o.start < to)
    const study = week.filter((o) => o.category === 'study' && !o.allDay)
    const planned = study.reduce((sum, o) => sum + (o.end - o.start), 0) / HOUR
    const done = study.filter((o) => o.done).reduce((sum, o) => sum + (o.end - o.start), 0) / HOUR
    const free = freeSlots({ busy: week, from, to, rules: doc.rules, tz, minMinutes: 30, now }).reduce((sum, s) => sum + (s.end - s.start), 0) / HOUR
    return { planned, done, free }
  }, [visible, from, to, doc.rules, tz, now])
  const scale = Math.max(data.planned + data.free, 1)
  const h = (n: number) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10)
  return (
    <div className="w-load">
      <div className="w-load-nums">
        <span>
          <strong>{h(data.planned)} h</strong>
          {t('planned')}
        </span>
        <span>
          <strong>{h(data.done)} h</strong>
          {t('done')}
        </span>
        <span>
          <strong>{h(data.free)} h</strong>
          {t('free')}
        </span>
      </div>
      <div className="meter tall" role="img" aria-label={t('{planned} hours of study planned, {done} done, {free} hours free', { planned: h(data.planned), done: h(data.done), free: h(data.free) })}>
        <span className="meter-held" style={{ width: `${(data.planned / scale) * 100}%` }} />
        <span className="meter-done" style={{ width: `${(data.done / scale) * 100}%` }} />
      </div>
    </div>
  )
}

// ---- Week at a glance ---------------------------------------------------------------------------------------

function WeekMeta() {
  const { doc, today } = useStore()
  return <Meta>{t('Week {n}', { n: isoWeek(addDays(startOfWeek(today, doc.settings.weekStart), 3)) })}</Meta>
}

function WeekLoad() {
  const { doc, visible, tz, today } = useStore()
  const ui = useUi()
  const weekStart = startOfWeek(today, doc.settings.weekStart)
  const days = useMemo(() => weekLoad(visible.filter((o) => !o.ghost), weekStart, 7, tz), [visible, weekStart, tz])
  const max = Math.max(4, ...days.map((d) => d.teaching + d.study + d.other))
  return (
    <>
      <div className="w-bars">
        {days.map((d) => {
          const total = d.teaching + d.study + d.other
          return (
            <button key={d.day} type="button" className={cx('w-barcol', d.day === today && 'today')} onClick={() => ui.goTo(d.day, 'day')} title={t('{day}: {total} h ({teaching} h teaching, {study} h study, {other} h other)', { day: t(WEEKDAYS[weekdayOf(d.day)]), total: total.toFixed(1), teaching: d.teaching.toFixed(1), study: d.study.toFixed(1), other: d.other.toFixed(1) })}>
              <span className="w-barnum">{total ? Math.round(total * 10) / 10 : ''}</span>
              <span className="w-barstack" style={{ height: `${(total / max) * 100}%` }}>
                <span className="seg other" style={{ flex: d.other }} />
                <span className="seg study" style={{ flex: d.study }} />
                <span className="seg teaching" style={{ flex: d.teaching }} />
              </span>
              <span className="w-barlabel">{t(WEEKDAYS[weekdayOf(d.day)]).slice(0, 2)}</span>
            </button>
          )
        })}
      </div>
      <p className="w-legend">
        <span className="key teaching" /> {t('teaching')} <span className="key study" /> {t('study')} <span className="key other" /> {t('other')}
      </p>
    </>
  )
}

// ---- Heatmap ---------------------------------------------------------------------------------------------------

/** The size of an element, kept up to date. */
function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current!
    const read = () => setSize((was) => (was.w === el.clientWidth && was.h === el.clientHeight ? was : { w: el.clientWidth, h: el.clientHeight }))
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return [ref, size] as const
}

function Heatmap() {
  const { doc, all, today } = useStore()
  const [box, { w, h }] = useSize<HTMLDivElement>()
  const GAP = 3
  // Square cells as tall as the box allows, and as many weeks as then fit beside each other.
  const cell = clamp(Math.floor((h - 6 * GAP) / 7), 4, 26)
  const weeks = clamp(Math.floor((w + GAP) / (cell + GAP)), 1, 53)
  const minutes = useMemo(() => studyMinutesByDay(doc, all), [doc, all])
  const start = addDays(startOfWeek(today, doc.settings.weekStart), -(weeks - 1) * 7)
  const level = (m: number) => (m <= 0 ? 0 : m < 45 ? 1 : m < 100 ? 2 : m < 180 ? 3 : 4)
  let total = 0
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const day = addDays(start, i)
    const m = minutes.get(day) ?? 0
    if (day <= today) total += m
    return { day, m, future: day > today }
  })
  return (
    <div className="heatmap">
      <p className="big">
        <strong>{fmtDuration(Math.round(total / 60) * 60)}</strong> {t('in {n} weeks', { n: weeks })}
      </p>
      <div className="w-heat" ref={box} style={{ '--cell': `${cell}px` } as React.CSSProperties} role="img" aria-label={t('Study time per day for the last {n} weeks', { n: weeks })}>
        {cells.map((c) => (
          <span key={c.day} className={cx('heat', `l${level(c.m)}`, c.future && 'future', c.day === today && 'today')} title={`${fmtDayShort(c.day)}: ${c.m ? fmtDuration(c.m) : t('no study logged')}`} />
        ))}
      </div>
    </div>
  )
}

// ---- Streak ------------------------------------------------------------------------------------------------------

function Streak() {
  const { doc, all, today } = useStore()
  const days = useMemo(() => activeDays(doc, all), [doc, all])
  const s = streak(days, today)
  const last = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  return (
    <div className="big spread">
      <strong className={cx(s.current > 0 && 'lit')}>
        {s.current} <Flame aria-hidden="true" />
      </strong>
      <span>
        <b>{s.current === 1 ? t('day in a row') : t('days in a row')}</b>
        <small>{s.todayDone ? t('Best so far: {n}', { n: s.best }) : s.current > 0 ? t('Not yet today') : t('Tick something off to start')}</small>
      </span>
      <div className="w-streak-dots">
        {last.map((d) => (
          <span key={d} className={cx(days.has(d) && 'on', d === today && 'today')} title={fmtDayShort(d)}>
            {t(WEEKDAYS[weekdayOf(d)]).slice(0, 1)}
          </span>
        ))}
      </div>
    </div>
  )
}

// ---- Focus timer -----------------------------------------------------------------------------------------------------

const FOCUS_SUBJECT = 'pace.focusSubject'

function Focus() {
  const { doc, dispatch } = useStore()
  const timer = useFocusTimer()
  const { focusMinutes, breakMinutes } = doc.settings
  const running = timer.phase !== 'idle'
  const totalMs = (timer.phase === 'break' ? breakMinutes : timer.minutes) * MIN
  const remaining = running ? timer.remaining : focusMinutes * MIN
  const mm = Math.floor(remaining / 60000)
  const ss = Math.floor((remaining % 60000) / 1000)
  const progress = running ? 1 - remaining / Math.max(totalMs, 1) : 0
  const R = 34
  const C = 2 * Math.PI * R
  const subjectId = running ? (timer.subjectId ?? '') : (doc.subjects.find((s) => s.id === localStorage.getItem(FOCUS_SUBJECT))?.id ?? '')
  const subject = doc.subjects.find((s) => s.id === subjectId)
  return (
    <div className="w-focus" style={colorVar(subject?.color ?? 'var(--accent)')}>
      <div className="w-focus-ring">
        <svg viewBox="0 0 80 80" className={timer.phase} aria-hidden="true">
          <circle cx="40" cy="40" r={R} className="track" />
          <circle cx="40" cy="40" r={R} className="fill" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} transform="rotate(-90 40 40)" />
        </svg>
        <span className="w-focus-time" aria-live="off">
          {String(mm).padStart(2, '0')}:{String(ss).padStart(2, '0')}
        </span>
      </div>
      <div className="w-focus-controls">
        {!running ? (
          <>
            <Segmented label={t('Minutes')} value={String(focusMinutes)} onChange={(v) => dispatch({ type: 'settings/update', patch: { focusMinutes: Number(v) } })} options={[...new Set([25, 50, 90, focusMinutes])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: String(n) }))} />
            <button type="button" className="btn primary" onClick={() => focusTimer.start('focus', focusMinutes, subjectId || undefined)}>
              {t('Start')}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn" onClick={() => (timer.paused ? focusTimer.resume() : focusTimer.pause())}>
              {timer.paused ? <Play size={13} /> : <Pause size={13} />} {timer.paused ? t('Resume') : t('Pause')}
            </button>
            <button type="button" className="btn quiet" onClick={() => focusTimer.stop()}>
              <Square size={12} /> {t('Stop')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function FocusMeta() {
  const { doc } = useStore()
  const timer = useFocusTimer()
  const [chosen, setChosen] = useState(() => localStorage.getItem(FOCUS_SUBJECT) ?? '')
  if (timer.phase !== 'idle') return <Meta>{timer.phase === 'break' ? t('Break') : timer.paused ? t('Paused') : (shortName(doc.subjects.find((s) => s.id === timer.subjectId)) ?? t('Focus'))}</Meta>
  const subjects = doc.subjects.filter((s) => !s.archived)
  if (!subjects.length) return null
  return (
    <select
      className="widget-meta"
      value={subjects.some((s) => s.id === chosen) ? chosen : ''}
      aria-label={t('Class to focus on')}
      onChange={(e) => {
        localStorage.setItem(FOCUS_SUBJECT, e.target.value)
        setChosen(e.target.value)
      }}
    >
      <option value="">{t('No class')}</option>
      {subjects.map((s) => (
        <option key={s.id} value={s.id}>
          {shortName(s)}
        </option>
      ))}
    </select>
  )
}

// ---- Calendar widgets -------------------------------------------------------------------------------------------------

/** Events of one day laid out on a compact timeline. Positions are percentages, so it fits any widget size. */
/** The hours to show, in minutes: the same for every day, so the days can be compared. */
function useHourRange(days: string[], list: ViewOcc[]): [number, number] {
  const { tz, doc } = useStore()
  const spans = days.flatMap((day) => {
    const d0 = dayStart(day, tz)
    const d1 = dayStart(addDays(day, 1), tz)
    return list.filter((o) => !o.allDay && !o.ghost && o.end > d0 && o.start < d1).map((o) => [o.start <= d0 ? 0 : minutesOfDay(o.start, tz), o.end >= d1 ? 1440 : minutesOfDay(o.end, tz)])
  })
  return [Math.min(doc.settings.dayStartHour + 1, ...spans.map((s) => Math.floor(s[0] / 60))) * 60, Math.max(doc.settings.dayEndHour - 2, ...spans.map((s) => Math.ceil(s[1] / 60))) * 60]
}

function Timeline({ day, list, range: [from, to], labels }: { day: string; list: ViewOcc[]; range: [number, number]; labels?: boolean }) {
  const { subjects, tz, now, today, doc } = useStore()
  const ui = useUi()
  const d0 = dayStart(day, tz)
  const d1 = dayStart(addDays(day, 1), tz)
  const lanes = packColumns(
    list
      .filter((o) => !o.allDay && !o.ghost && o.end > d0 && o.start < d1)
      .map((occ) => ({ occ, top: occ.start <= d0 ? 0 : minutesOfDay(occ.start, tz), bottom: occ.end >= d1 ? 1440 : minutesOfDay(occ.end, tz) })),
    20
  )
  const nowAt = minutesOfDay(now, tz)
  const pct = (min: number) => ((Math.min(Math.max(min, from), to) - from) / (to - from)) * 100
  const hours: number[] = []
  for (let h = from / 60; h <= to / 60; h += labels && to - from <= 14 * 60 ? 2 : labels ? 4 : 3) hours.push(h)
  return (
    <div className={cx('tl', labels && 'labels', doc.settings.hour12 && 'h12')}>
      {hours.map((h) => (
        <span key={h} className="tl-hour" style={{ top: `${pct(h * 60)}%` }}>
          {labels && <i>{doc.settings.hour12 ? fmtTime(Date.UTC(2020, 0, 1, h), 'UTC', true) : String(h).padStart(2, '0')}</i>}
        </span>
      ))}
      {lanes.map(({ occ: o, col, cols, span, ...at }) => {
        const top = pct(at.top)
        const bottom = pct(at.bottom)
        const title = shortLabel(o, o.subjectId ? subjects.get(o.subjectId) : undefined)
        return (
          <button key={o.key} type="button" className={cx('tl-ev', o.done && 'done')} style={{ ...colorVar(o.color), top: `${top}%`, height: `${Math.max(bottom - top, 3)}%`, left: `calc(${(col / cols) * 100}% + 2px)`, width: `calc(${(span / cols) * 100}% - 4px)` }} title={`${fmtTime(o.start, tz, doc.settings.hour12)} ${o.label}`} onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}>
            <span>{labels ? `${fmtTime(o.start, tz, doc.settings.hour12)} ${title}` : title}</span>
          </button>
        )
      })}
      {day === today && nowAt >= from && nowAt <= to && <span className="tl-now" style={{ top: `${pct(nowAt)}%` }} />}
    </div>
  )
}

interface TopItem {
  key: string
  title: string
  className: string
  style: React.CSSProperties
  open(e: React.MouseEvent<HTMLElement>): void
}

/** What a day holds that has no hour: to-dos, hand-ins, exams and events that last all day. */
function useTops(days: string[]): TopItem[][] {
  const { visible, tz } = useStore()
  const ui = useUi()
  const dues = useDues()
  return days.map((day) => {
    const [from, to] = [dayStart(day, tz), dayStart(addDays(day, 1), tz)]
    return [
      ...visible.filter((o) => o.allDay && !o.ghost && o.end > from && o.start < to).map((o) => ({ key: o.key, title: o.label, className: cx('all-day', o.done && 'done'), style: colorVar(o.color), open: (e: React.MouseEvent<HTMLElement>) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect()) })),
      ...dues.filter((d) => d.day === day).sort((a, b) => Number(a.done) - Number(b.done)).map((d) => ({ key: d.key, title: d.title, className: dueClass(d), style: dueColor(d), open: () => openDue(ui, d) }))
    ]
  })
}

/** Above the hours of a day. `rows` is the same for days side by side, so their hours line up. */
function DayTop({ items, rows, day }: { items: TopItem[]; rows: number; day: string }) {
  const ui = useUi()
  if (!rows) return null
  const shown = items.length > rows ? items.slice(0, rows - 1) : items
  return (
    <div className="w-cal-top" style={{ '--rows': rows } as React.CSSProperties}>
      {shown.map((x) => (
        <button key={x.key} type="button" className={x.className} style={x.style} title={x.title} aria-label={x.title} onClick={x.open}>
          <span>{x.title}</span>
        </button>
      ))}
      {items.length > shown.length && (
        <button type="button" className="more" aria-label={t('{n} more on {day}', { n: items.length - shown.length, day: fmtDayShort(day) })} onClick={() => ui.openDay(day)}>
          <span>{t('{n} more', { n: items.length - shown.length })}</span>
        </button>
      )}
    </div>
  )
}

const TOP_WEEK = 3
/** By how many rows of the home screen the widget is high: the hours need the most of it. */
const topDay = (h: number) => (h <= 2 ? 1 : h === 3 ? 3 : 5)

function CalDay({ h = 4 }: { h?: number }) {
  const { visible, today } = useStore()
  const [items] = useTops([today])
  const range = useHourRange([today], visible)
  return (
    <div className="w-cal day">
      <DayTop items={items} rows={Math.min(topDay(h), items.length)} day={today} />
      <Timeline day={today} list={visible} range={range} labels />
    </div>
  )
}

function CalWeek() {
  const { doc, visible, today } = useStore()
  const ui = useUi()
  const start = startOfWeek(today, doc.settings.weekStart)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const range = useHourRange(days, visible)
  const tops = useTops(days)
  const rows = Math.min(TOP_WEEK, Math.max(...tops.map((x) => x.length)))
  return (
    <div className="w-cal week">
      {days.map((day, i) => (
        <div key={day} className={cx('w-cal-col', day === today && 'today', day < today && 'past')}>
          <button type="button" className="w-cal-head" onClick={() => ui.openDay(day)}>
            <i>{t(WEEKDAYS[weekdayOf(day)]).slice(0, 2)}</i>
            <b>{parseDayKey(day).d}</b>
          </button>
          <DayTop items={tops[i]} rows={rows} day={day} />
          <Timeline day={day} list={visible} range={range} />
        </div>
      ))}
    </div>
  )
}

function CalMonth() {
  const ui = useUi()
  return <MiniMonth follow={false} onPick={(day) => ui.openDay(day)} />
}

export const WIDGETS: Record<WidgetInstance['type'], { render(p: WidgetProps): ReactNode; Meta?: ComponentType; configurable?: boolean }> = {
  calDay: { render: ({ w }) => <CalDay h={w.h} /> },
  calWeek: { render: () => <CalWeek />, Meta: WeekMeta },
  calMonth: { render: () => <CalMonth /> },
  agenda: { render: () => <Agenda />, Meta: AgendaMeta },
  nextLecture: { render: () => <Now /> },
  countdown: { render: (p) => <Countdown {...p} />, configurable: true },
  examStatus: { render: () => <ExamStatus /> },
  lectureProgress: { render: () => <LectureProgress />, Meta: LectureMeta },
  backlog: { render: () => <Backlog /> },
  progress: { render: (p) => <ProgressBar {...p} />, configurable: true },
  deadlines: { render: () => <Deadlines />, Meta: DeadlineMeta },
  studyLoad: { render: () => <StudyLoad />, Meta: MissedMeta },
  weekLoad: { render: () => <WeekLoad /> },
  heatmap: { render: () => <Heatmap /> },
  streak: { render: () => <Streak /> },
  focus: { render: () => <Focus />, Meta: FocusMeta },
  note: { render: (p) => <NotesWidget {...p} />, configurable: true },
  todo: { render: () => <TodoList />, Meta: TodoMeta },
  habits: { render: () => <Habits />, Meta: HabitsMeta },
  weekReview: { render: () => <WeekReview />, Meta: WeekReviewMeta },
  freeTime: { render: () => <FreeTime /> },
  links: { render: (p) => <Links {...p} />, configurable: true }
}
