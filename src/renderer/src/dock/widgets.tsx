// The widgets. Each one is a small component that reads from the store and a
// config object the user edits in place. To add a widget: add its type to
// WidgetType, a catalog entry in core/defaults.ts, and a component here.

import { CalendarClock, Flame, MapPin, Pause, Play, Square, Wand2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { WIDGET_CATALOG } from '../../../core/defaults'
import { freeSlots } from '../../../core/freetime'
import { planStudySessions } from '../../../core/planner'
import { activeDays, examPace, streak, studyMinutesByDay, weekLoad, type PaceStatus } from '../../../core/stats'
import { DAY, HOUR, MIN, addDays, dayKey, dayStart, diffDays, fmtDayShort, fmtDuration, fmtTime, minutesOfDay, parseDayKey, startOfWeek, weekdayOf, WEEKDAYS } from '../../../core/time'
import type { Occurrence, WidgetInstance } from '../../../core/types'
import { newId } from '../../../core/util'
import { setDone, useUi } from '../app-context'
import { plural, t } from '../i18n'
import { MiniMonth } from '../MiniMonth'
import { useStore, type ViewOcc } from '../store'
import { Check, CommitInput, CommitTextarea, colorVar, cx } from '../ui'
import { focusTimer, useFocusTimer } from './focus-timer'

export const widgetName = (type: string) => WIDGET_CATALOG.find((w) => w.type === type)?.name ?? type

type Props = { w: WidgetInstance; configuring: boolean }
type Config = Record<string, unknown>
const str = (c: Config, k: string, fallback = '') => (typeof c[k] === 'string' ? (c[k] as string) : fallback)

function useConfig(w: WidgetInstance) {
  const { dispatch } = useStore()
  return (patch: Config) => dispatch({ type: 'widget/update', id: w.id, config: patch })
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="w-empty">{children}</p>
}

function relTime(ms: number): string {
  const min = Math.round(ms / MIN)
  if (min < 1) return t('now')
  if (min < 60) return t('in {n} min', { n: min })
  if (min < 24 * 60) return t('in {d}', { d: fmtDuration(min) })
  return t('in {n} days', { n: Math.round(min / 1440) })
}

/** Runs the built-in planner and files the result as a proposal. */
export function usePlanner() {
  const { doc, all, tz, today, dispatch, toast } = useStore()
  const ui = useUi()
  return (opts: { nextWeek?: boolean; limit?: number; subjectIds?: string[] } = {}) => {
    const now = Date.now()
    const weekStart = startOfWeek(today, doc.settings.weekStart)
    const first = opts.nextWeek ? addDays(weekStart, 7) : today
    const end = addDays(opts.nextWeek ? first : weekStart, 7)
    const plan = planStudySessions({ doc, occurrences: all, from: dayStart(first, tz), to: dayStart(end, tz), now, limit: opts.limit, subjectIds: opts.subjectIds })
    if (!plan.changes.length) return toast(plan.rationale, { error: plan.unplaced > 0 })
    dispatch({ type: 'proposal/add', proposal: { id: newId(), createdAt: now, source: 'autoplan', rationale: plan.rationale, changes: plan.changes, status: 'pending' } })
    ui.goTo(first, 'week')
  }
}

// ---- Today ----------------------------------------------------------------------

function Agenda() {
  const { visible, now, tz, today, doc, dispatch } = useStore()
  const ui = useUi()
  const from = dayStart(today, tz)
  const to = dayStart(addDays(today, 1), tz)
  const list = visible.filter((o) => !o.ghost && o.end > from && o.start < to)
  if (!list.length) return <Empty>{t('Nothing on the calendar today.')}</Empty>
  const left = list.filter((o) => !o.done && (o.allDay || o.end > now))
  return (
    <>
      <ul className="w-list">
        {list.map((o) => (
          <li key={o.key} className={cx('w-row', o.done && 'done', !o.allDay && o.end <= now && 'past', !o.allDay && o.start <= now && o.end > now && 'current')} style={colorVar(o.color)}>
            <Check small checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />
            <button type="button" onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}>
              <span className="w-time">{o.allDay ? t('all day') : fmtTime(o.start, tz, doc.settings.hour12)}</span>
              <span className="w-bar" />
              <span className="w-title">{o.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {left.length > 0 && <p className="w-foot">{t('{n} left today', { n: left.length })}</p>}
    </>
  )
}

// ---- Next lecture -----------------------------------------------------------------

function NextLecture() {
  const { all, now, tz, doc, subjects } = useStore()
  const ui = useUi()
  const next = all.find((o) => o.category === 'lecture' && o.start > now)
  const current = all.find((o) => o.category === 'lecture' && o.start <= now && o.end > now)
  const o = current ?? next
  if (!o) return <Empty>{t('No lectures ahead. Add your timetable to see the next one here.')}</Empty>
  const subject = o.subjectId ? subjects.get(o.subjectId) : undefined
  return (
    <button type="button" className="w-next" style={colorVar(o.color)} onClick={() => ui.goTo(dayKey(o.start, tz), 'day')}>
      <span className="w-next-when">{current ? t('Happening now, ends {time}', { time: fmtTime(o.end, tz, doc.settings.hour12) }) : relTime(o.start - now)}</span>
      <strong>
        {subject?.emoji} {subject ? `${subject.code} ${subject.name}` : o.title}
      </strong>
      <span className="w-next-meta">
        <CalendarClock size={13} /> {fmtDayShort(dayKey(o.start, tz))}, {fmtTime(o.start, tz, doc.settings.hour12)}–{fmtTime(o.end, tz, doc.settings.hour12)}
      </span>
      {o.location && (
        <span className="w-next-meta">
          <MapPin size={13} /> {o.location}
        </span>
      )}
    </button>
  )
}

// ---- Countdown ------------------------------------------------------------------------

function Countdown({ w, configuring }: Props) {
  const { doc, now, tz, today } = useStore()
  const setConfig = useConfig(w)
  const exams = doc.subjects.filter((s) => !s.archived && s.examAt && s.examAt > now).sort((a, b) => a.examAt! - b.examAt!)
  const mode = str(w.config, 'mode', 'exam')
  const subject = exams.find((s) => s.id === w.config.subjectId) ?? exams[0]
  const customDate = str(w.config, 'date')
  const target = mode === 'date' && customDate ? { title: str(w.config, 'title', t('My date')), day: customDate, color: 'var(--accent)' } : subject ? { title: t('{code} exam', { code: subject.code }), day: dayKey(subject.examAt!, tz), color: subject.color, at: subject.examAt } : null
  const days = target ? diffDays(today, target.day) : 0
  return (
    <>
      {configuring && (
        <div className="w-config">
          <select value={mode === 'date' ? 'date' : (subject?.id ?? '')} onChange={(e) => (e.target.value === 'date' ? setConfig({ mode: 'date' }) : setConfig({ mode: 'exam', subjectId: e.target.value }))} aria-label={t('Count down to')}>
            {exams.map((s) => (
              <option key={s.id} value={s.id}>
                {t('{code} exam', { code: s.code })}
              </option>
            ))}
            <option value="date">{t('A date I choose')}</option>
          </select>
          {mode === 'date' && (
            <>
              <CommitInput value={str(w.config, 'title')} placeholder={t('What is it?')} onCommit={(v) => setConfig({ title: v })} aria-label={t('Title')} />
              <input type="date" value={customDate} onChange={(e) => setConfig({ date: e.target.value })} aria-label={t('Date')} />
            </>
          )}
        </div>
      )}
      {target ? (
        <div className="w-count" style={colorVar(target.color)}>
          <span className="w-count-num">{Math.abs(days)}</span>
          <span className="w-count-text">
            <strong>{days === 0 ? t('Today: {title}', { title: target.title }) : days > 0 ? t('{unit} to {title}', { unit: days === 1 ? t('day') : t('days'), title: target.title }) : t('{unit} since {title}', { unit: days === -1 ? t('day') : t('days'), title: target.title })}</strong>
            <span>
              {fmtDayShort(target.day)}
              {'at' in target && target.at ? `, ${fmtTime(target.at, tz, doc.settings.hour12)}` : ''}
            </span>
          </span>
        </div>
      ) : (
        <Empty>{t('Set an exam date on a subject, or choose a date in this widget’s settings.')}</Empty>
      )}
    </>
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

function ExamStatus() {
  const { doc, stats, now, tz } = useStore()
  const ui = useUi()
  const rows = doc.subjects
    .filter((s) => !s.archived && s.examAt && s.examAt > now - DAY)
    .sort((a, b) => a.examAt! - b.examAt!)
    .map((s) => ({ s, pace: examPace(s, stats.get(s.id)!, now, tz, doc.rules)! }))
  if (!rows.length) return <Empty>{t('Add exam dates to your subjects to see how your pace holds up.')}</Empty>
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
                {s.emoji} {s.code}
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

function LectureProgress() {
  const { doc, stats } = useStore()
  const ui = useUi()
  const subjects = doc.subjects.filter((s) => !s.archived)
  if (!subjects.length) return <Empty>{t('Add a subject to follow your lectures.')}</Empty>
  return (
    <>
      <ul className="w-progress">
        {subjects.map((s) => {
          const st = stats.get(s.id)!
          const total = Math.max(st.total, 1)
          return (
            <li key={s.id} style={colorVar(s.color)}>
              <button type="button" onClick={() => ui.openSubject(s.id)}>
                <span className="w-progress-head">
                  <strong>{s.code}</strong>
                  <span>
                    {t('{reviewed} of {held} held', { reviewed: st.reviewed, held: st.held })}
                    <em>{t('{total} in all', { total: st.total })}</em>
                  </span>
                </span>
                <span className="meter" role="img" aria-label={t('{reviewed} reviewed, {held} held, {total} in total', { reviewed: st.reviewed, held: st.held, total: st.total })}>
                  <span className="meter-held" style={{ width: `${(st.held / total) * 100}%` }} />
                  <span className="meter-done" style={{ width: `${(st.reviewed / total) * 100}%` }} />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="w-legend">
        <span className="key done" /> {t('reviewed')} <span className="key held" /> {t('held, not reviewed')} <span className="key rest" /> {t('still to come')}
      </p>
    </>
  )
}

// ---- Catch-up list ----------------------------------------------------------------------------

function Backlog() {
  const { doc, stats, tz, dispatch } = useStore()
  const plan = usePlanner()
  const items = doc.subjects
    .filter((s) => !s.archived)
    .flatMap((s) => (stats.get(s.id)?.backlog ?? []).map((o) => ({ s, o })))
    .sort((a, b) => a.o.start - b.o.start)
  const open = new Set(doc.events.filter((e) => !e.done).flatMap((e) => e.linkedLectureKeys ?? []))
  if (!items.length) return <Empty>{t('You are up to date. Every lecture that has been held is reviewed.')}</Empty>
  return (
    <>
      <ul className="w-list">
        {items.slice(0, 7).map(({ s, o }) => (
          <li key={o.key} className="w-row" style={colorVar(s.color)}>
            <Check small checked={false} onChange={() => setDone(dispatch, o, true)} label={t('Mark as reviewed')} />
            <span className="w-row-text">
              <span className="w-time">{fmtDayShort(dayKey(o.start, tz))}</span>
              <span className="w-bar" />
              <span className="w-title">{s.code}</span>
              {open.has(o.key) && <span className="pill muted">{t('planned')}</span>}
            </span>
          </li>
        ))}
      </ul>
      <div className="w-actions">
        <span>{items.length > 7 ? t('and {n} more', { n: items.length - 7 }) : plural(items.length, 'lecture to review', 'lectures to review')}</span>
        <button type="button" className="btn small" onClick={() => plan()} title={t('Fit review sessions into the free time left this week, following your planning rules')}>
          <Wand2 size={13} /> {t('Plan them')}
        </button>
      </div>
    </>
  )
}

// ---- Generic progress bar -----------------------------------------------------------------------

function ProgressBar({ w, configuring }: Props) {
  const { doc, all, tz, today } = useStore()
  const setConfig = useConfig(w)
  const source = str(w.config, 'source', 'all')
  const range = str(w.config, 'range', 'week')
  const [kind, id] = source.split(':')
  const weekStart = startOfWeek(today, doc.settings.weekStart)
  const from = dayStart(range === 'today' ? today : range === 'month' ? today.slice(0, 8) + '01' : weekStart, tz)
  const to = range === 'today' ? dayStart(addDays(today, 1), tz) : range === 'month' ? from + 32 * DAY : dayStart(addDays(weekStart, 7), tz)
  const list = all.filter((o) => {
    if (o.start < from || o.start >= to) return false
    if (range === 'month' && dayKey(o.start, tz).slice(0, 7) !== today.slice(0, 7)) return false
    if (kind === 'calendar') return o.calendarId === id
    if (kind === 'subject') return o.subjectId === id
    if (kind === 'study') return o.category === 'study'
    return doc.calendars.find((c) => c.id === o.calendarId)?.kind === 'local'
  })
  const done = list.filter((o) => o.done).length
  const pct = list.length ? Math.round((done / list.length) * 100) : 0
  const color = kind === 'calendar' ? doc.calendars.find((c) => c.id === id)?.color : kind === 'subject' ? doc.subjects.find((s) => s.id === id)?.color : undefined
  const name = kind === 'calendar' ? doc.calendars.find((c) => c.id === id)?.name : kind === 'subject' ? doc.subjects.find((s) => s.id === id)?.code : kind === 'study' ? t('Study sessions') : t('My own events')
  const rangeText = range === 'today' ? t('today') : range === 'month' ? t('this month') : t('this week')
  return (
    <>
      {configuring && (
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
                {t('Subject: {name}', { name: s.code })}
              </option>
            ))}
          </select>
          <select value={range} onChange={(e) => setConfig({ range: e.target.value })} aria-label={t('Period')}>
            <option value="today">{t('Today')}</option>
            <option value="week">{t('This week')}</option>
            <option value="month">{t('This month')}</option>
          </select>
        </div>
      )}
      <div className="w-bigbar" style={colorVar(color ?? 'var(--accent)')}>
        <div className="w-bigbar-head">
          <strong>
            {name ?? t('Removed')}, {rangeText}
          </strong>
          <span>{list.length ? t('{done} of {total} done', { done, total: list.length }) : t('nothing planned')}</span>
        </div>
        <div className="meter tall" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <span className="meter-done" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </>
  )
}

// ---- Deadlines -----------------------------------------------------------------------------------

function Deadlines() {
  const { doc, now, tz, today, dispatch } = useStore()
  const horizon = now + 21 * DAY
  const items = doc.subjects
    .filter((s) => !s.archived)
    .flatMap((s) => [
      ...s.deadlines.filter((d) => !d.done || d.dueAt > now - DAY).map((d) => ({ s, id: d.id, title: d.title, at: d.dueAt, done: !!d.done, exam: false })),
      ...(s.examAt && s.examAt > now ? [{ s, id: 'exam', title: t('Exam'), at: s.examAt, done: false, exam: true }] : [])
    ])
    .filter((d) => d.at < horizon && (d.at > now - DAY || !d.done))
    .sort((a, b) => a.at - b.at)
  if (!items.length) return <Empty>{t('No deadlines in the next three weeks. Add them on a subject.')}</Empty>
  return (
    <ul className="w-list">
      {items.map((d) => {
        const days = diffDays(today, dayKey(d.at, tz))
        const overdue = !d.done && d.at < now
        return (
          <li key={d.s.id + d.id} className={cx('w-row', d.done && 'done')} style={colorVar(d.s.color)}>
            {d.exam ? (
              <span className="w-exam-dot" />
            ) : (
              <Check small checked={d.done} onChange={(v) => dispatch({ type: 'subject/update', id: d.s.id, patch: { deadlines: d.s.deadlines.map((x) => (x.id === d.id ? { ...x, done: v || undefined } : x)) } })} />
            )}
            <span className="w-row-text">
              <span className="w-title">
                {d.s.code}: {d.title}
              </span>
              <span className={cx('pill', overdue ? 'bad' : days <= 2 ? 'warn' : 'muted')}>{overdue ? t('overdue') : days === 0 ? t('today') : days === 1 ? t('tomorrow') : t('{n} days', { n: days })}</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// ---- Study time this week -----------------------------------------------------------------------------

function StudyLoad() {
  const { doc, visible, now, tz, today } = useStore()
  const weekStart = startOfWeek(today, doc.settings.weekStart)
  const from = dayStart(weekStart, tz)
  const to = dayStart(addDays(weekStart, 7), tz)
  const data = useMemo(() => {
    const week = visible.filter((o) => !o.ghost && !o.allDay && o.end > from && o.start < to)
    const study = week.filter((o) => o.category === 'study')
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
          {t('planned study')}
        </span>
        <span>
          <strong>{h(data.done)} h</strong>
          {t('done')}
        </span>
        <span>
          <strong>{h(data.free)} h</strong>
          {t('free time left')}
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

function Heatmap() {
  const { doc, all, today } = useStore()
  const WEEKS = 14
  const minutes = useMemo(() => studyMinutesByDay(doc, all), [doc, all])
  const start = addDays(startOfWeek(today, doc.settings.weekStart), -(WEEKS - 1) * 7)
  const level = (m: number) => (m <= 0 ? 0 : m < 45 ? 1 : m < 100 ? 2 : m < 180 ? 3 : 4)
  let total = 0
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const day = addDays(start, i)
    const m = minutes.get(day) ?? 0
    if (day <= today) total += m
    return { day, m, future: day > today }
  })
  return (
    <>
      <div className="w-heat" style={{ '--weeks': WEEKS } as React.CSSProperties} role="img" aria-label={t('Study time per day for the last {n} weeks', { n: WEEKS })}>
        {cells.map((c) => (
          <span key={c.day} className={cx('heat', `l${level(c.m)}`, c.future && 'future', c.day === today && 'today')} title={`${fmtDayShort(c.day)}: ${c.m ? fmtDuration(c.m) : t('no study logged')}`} />
        ))}
      </div>
      <p className="w-foot">{t('{d} in {n} weeks', { d: fmtDuration(total), n: WEEKS })}</p>
    </>
  )
}

// ---- Streak ------------------------------------------------------------------------------------------------------

function Streak() {
  const { doc, all, today } = useStore()
  const days = useMemo(() => activeDays(doc, all), [doc, all])
  const s = streak(days, today)
  const last = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  return (
    <div className="w-streak">
      <div className={cx('w-streak-num', s.current > 0 && 'lit')}>
        <Flame size={26} />
        <strong>{s.current}</strong>
      </div>
      <div className="w-streak-text">
        <strong>{s.current === 1 ? t('day in a row') : t('days in a row')}</strong>
        <span>{s.todayDone ? t('Best so far: {n}', { n: s.best }) : s.current > 0 ? t('Do something today to keep it going') : t('Tick something off to start')}</span>
        <div className="w-streak-dots">
          {last.map((d) => (
            <span key={d} className={cx(days.has(d) && 'on', d === today && 'today')} title={fmtDayShort(d)}>
              {t(WEEKDAYS[weekdayOf(d)]).slice(0, 1)}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

// ---- Focus timer -----------------------------------------------------------------------------------------------------

function Focus() {
  const { doc } = useStore()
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
  const [chosen, setChosen] = useState(() => localStorage.getItem('chroniq.focusSubject') ?? '')
  const subjectId = running ? (timer.subjectId ?? '') : (doc.subjects.find((s) => s.id === chosen)?.id ?? '')
  const subject = doc.subjects.find((s) => s.id === subjectId)
  return (
    <div className="w-focus" style={colorVar(subject?.color ?? 'var(--accent)')}>
      <svg viewBox="0 0 80 80" className={cx('w-focus-ring', timer.phase)} aria-hidden="true">
        <circle cx="40" cy="40" r={R} className="track" />
        <circle cx="40" cy="40" r={R} className="fill" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} transform="rotate(-90 40 40)" />
      </svg>
      <div className="w-focus-main">
        <span className="w-focus-time" aria-live="off">
          {String(mm).padStart(2, '0')}:{String(ss).padStart(2, '0')}
        </span>
        <span className="w-focus-phase">{timer.phase === 'break' ? t('Break') : timer.phase === 'focus' ? (timer.paused ? t('Paused') : t('Focus')) : t('{n} min focus, {b} min break', { n: focusMinutes, b: breakMinutes })}</span>
        <div className="w-focus-controls">
          {!running ? (
            <>
              <button type="button" className="btn small primary" onClick={() => focusTimer.start('focus', focusMinutes, subjectId || undefined)}>
                <Play size={13} /> {t('Start')}
              </button>
              <select
                value={subjectId}
                onChange={(e) => {
                  localStorage.setItem('chroniq.focusSubject', e.target.value)
                  setChosen(e.target.value)
                }}
                aria-label={t('Subject to focus on')}
              >
                <option value="">{t('No subject')}</option>
                {doc.subjects
                  .filter((s) => !s.archived)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
              </select>
            </>
          ) : (
            <>
              <button type="button" className="btn small" onClick={() => (timer.paused ? focusTimer.resume() : focusTimer.pause())}>
                {timer.paused ? <Play size={13} /> : <Pause size={13} />} {timer.paused ? t('Resume') : t('Pause')}
              </button>
              <button type="button" className="btn small ghost" onClick={() => focusTimer.stop()}>
                <Square size={12} /> {t('Stop')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ---- Notepad ----------------------------------------------------------------------------------------------------------

function Note({ w }: Props) {
  const setConfig = useConfig(w)
  return <CommitTextarea className="w-note" value={str(w.config, 'text')} placeholder={t('Write anything. It saves when you click away.')} rows={4} onCommit={(v) => setConfig({ text: v })} aria-label={t('Note')} />
}

// ---- Calendar widgets -------------------------------------------------------------------------------------------------

/** Events of one day laid out on a compact timeline. Positions are percentages, so it fits any widget size. */
function Timeline({ day, list, labels }: { day: string; list: ViewOcc[]; labels?: boolean }) {
  const { tz, now, today, doc } = useStore()
  const ui = useUi()
  const d0 = dayStart(day, tz)
  const d1 = dayStart(addDays(day, 1), tz)
  const timed = list.filter((o) => !o.allDay && !o.ghost && o.end > d0 && o.start < d1)
  const from = Math.min(doc.settings.dayStartHour + 1, ...timed.map((o) => Math.floor(minutesOfDay(Math.max(o.start, d0), tz) / 60))) * 60
  const to = Math.max(doc.settings.dayEndHour - 2, ...timed.map((o) => Math.ceil((o.end >= d1 ? 1440 : minutesOfDay(o.end, tz)) / 60))) * 60
  const pct = (min: number) => ((Math.min(Math.max(min, from), to) - from) / (to - from)) * 100
  const hours: number[] = []
  for (let h = from / 60; h <= to / 60; h += labels ? 2 : 3) hours.push(h)
  return (
    <div className={cx('tl', labels && 'labels')}>
      {hours.map((h) => (
        <span key={h} className="tl-hour" style={{ top: `${pct(h * 60)}%` }}>
          {labels && <i>{String(h).padStart(2, '0')}</i>}
        </span>
      ))}
      {timed.map((o) => {
        const top = pct(o.start <= d0 ? 0 : minutesOfDay(o.start, tz))
        const bottom = pct(o.end >= d1 ? 1440 : minutesOfDay(o.end, tz))
        return (
          <button key={o.key} type="button" className={cx('tl-ev', o.done && 'done')} style={{ ...colorVar(o.color), top: `${top}%`, height: `${Math.max(bottom - top, 3)}%` }} title={`${fmtTime(o.start, tz, doc.settings.hour12)} ${o.title}`} onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}>
            <span>{labels ? `${fmtTime(o.start, tz, doc.settings.hour12)} ${o.title}` : o.title}</span>
          </button>
        )
      })}
      {day === today && <span className="tl-now" style={{ top: `${pct(minutesOfDay(now, tz))}%` }} />}
    </div>
  )
}

function CalDay() {
  const { visible, today } = useStore()
  return (
    <div className="w-cal day">
      <Timeline day={today} list={visible} labels />
    </div>
  )
}

function CalWeek() {
  const { doc, visible, today } = useStore()
  const ui = useUi()
  const start = startOfWeek(today, doc.settings.weekStart)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  return (
    <div className="w-cal week">
      {days.map((day) => (
        <div key={day} className={cx('w-cal-col', day === today && 'today', day < today && 'past')}>
          <button type="button" className="w-cal-head" onClick={() => ui.openDay(day)}>
            <i>{t(WEEKDAYS[weekdayOf(day)]).slice(0, 2)}</i>
            <b>{parseDayKey(day).d}</b>
          </button>
          <Timeline day={day} list={visible} />
        </div>
      ))}
    </div>
  )
}

function CalMonth() {
  const ui = useUi()
  return <MiniMonth follow={false} onPick={(day) => ui.openDay(day)} />
}

export const WIDGETS: Record<string, { render(p: Props): ReactNode; configurable?: boolean }> = {
  calDay: { render: () => <CalDay /> },
  calWeek: { render: () => <CalWeek /> },
  calMonth: { render: () => <CalMonth /> },
  agenda: { render: () => <Agenda /> },
  nextLecture: { render: () => <NextLecture /> },
  countdown: { render: (p) => <Countdown {...p} />, configurable: true },
  examStatus: { render: () => <ExamStatus /> },
  lectureProgress: { render: () => <LectureProgress /> },
  backlog: { render: () => <Backlog /> },
  progress: { render: (p) => <ProgressBar {...p} />, configurable: true },
  deadlines: { render: () => <Deadlines /> },
  studyLoad: { render: () => <StudyLoad /> },
  weekLoad: { render: () => <WeekLoad /> },
  heatmap: { render: () => <Heatmap /> },
  streak: { render: () => <Streak /> },
  focus: { render: () => <Focus /> },
  note: { render: (p) => <Note {...p} /> }
}

export function occurrenceLabel(o: Occurrence, tz: string, hour12: boolean): string {
  return `${fmtDayShort(dayKey(o.start, tz))} ${fmtTime(o.start, tz, hour12)}`
}
