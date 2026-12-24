// Type an event in plain words. The preview shows how it was understood before anything is added.

import { shortName } from '../../core/subjects'
import { CalendarPlus, EyeOff, Repeat, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { buildOccurrences } from '../../core/occurrences'
import { eventsFrom, findCalendar, parseQuickAdd, type QuickAddResult, type QuickRepeat } from '../../core/quickadd'
import { WEEKDAYS, addDays, dayKey, diffDays, fmtDayLong, fmtDayShort, fmtTime, minutesOfDay, weekdayOf } from '../../core/time'
import type { Calendar, LocalEvent, Occurrence } from '../../core/types'
import { leavesOut } from '../../core/views'
import { defaultCalendarId, useUi } from './app-context'
import { ClassMark } from './ClassMark'
import { t } from './i18n'
import { useStore } from './store'
import { colorVar, cx } from './ui'

interface Draft {
  parsed: QuickAddResult
  events: LocalEvent[]
  /** The first event as the calendar will show it, with its class and colour. */
  first?: Occurrence
  calendar?: Calendar
  /** Why the new event would not be seen where the user ends up. */
  hidden?: string
}

/** Reads the text into the events it would make. `day` is the open day in the day panel. */
export function useQuickAdd(text: string, day?: string): { draft: Draft | null; add(): boolean } {
  const { doc, tz, today, now, activeView, subjects, dispatch, toast } = useStore()

  const draft = useMemo((): Draft | null => {
    const local = doc.calendars.filter((c) => c.kind === 'local')
    const parsed = parseQuickAdd(text, today, doc.settings.defaultEventMinutes, { day, now: minutesOfDay(now, tz), calendars: local })
    if (!parsed) return null
    const calendar = (parsed.calendarHint && findCalendar(parsed.calendarHint, local)) || local.find((c) => c.id === defaultCalendarId(doc))
    const events = eventsFrom(parsed, calendar?.id ?? '', tz)
    if (!calendar) return { parsed, events }
    const [first] = buildOccurrences({ ...doc, events: events.slice(0, 1) }, {}, { from: -Infinity, to: Infinity, includeHidden: true })
    const subject = first.subjectId ? subjects.get(first.subjectId) : undefined

    const inWeekend = (e: LocalEvent) => {
      const from = e.date ?? dayKey(e.start, tz)
      const last = e.endDate ? addDays(e.endDate, -1) : dayKey(e.end - 1, tz)
      return diffDays(from, last) < 2 && [from, last].every((d) => [0, 6].includes(weekdayOf(d)))
    }
    let hidden: string | undefined
    if (activeView && leavesOut(activeView, tz)(first)) hidden = t('Hidden by the view "{name}"', { name: activeView.name })
    else if (!activeView?.calendarIds && !calendar.visible) hidden = t('{name} is hidden', { name: calendar.name })
    else if (subject?.hide?.includes(first.category)) hidden = t('{code} hides this type of event', { code: shortName(subject) })
    // The day panel shows its own day, weekend or not. So do day view and the list.
    else if (!doc.settings.showWeekends && ['week', 'month'].includes(doc.ui.view) && events.some((e, i) => (parsed.dates?.[i] ?? parsed.date) !== day && inWeekend(e))) hidden = t('Weekends are hidden')
    return { parsed, events, first, calendar, hidden }
  }, [text, day, today, now, tz, doc, activeView, subjects])

  const add = () => {
    if (!draft) return false
    if (!draft.calendar) {
      toast(t('Add a calendar of your own first. Subscribed calendars are read-only.'), { error: true })
      return false
    }
    dispatch(draft.events.length === 1 ? { type: 'event/add', event: draft.events[0] } : { type: 'event/addMany', events: draft.events })
    return true
  }
  return { draft, add }
}

function repeatText({ unit, every, weekdays = [] }: QuickRepeat): string {
  if (unit === 'week') {
    if (weekdays.length === 5 && every === 1 && !weekdays.some((d) => d === 0 || d === 6)) return t('Every weekday')
    const days = weekdays.map((d) => t(WEEKDAYS[d])).join(', ')
    return every === 1 ? t('Every {days}', { days }) : every === 2 ? t('Every other {days}', { days }) : t('Every {n} weeks, {days}', { n: every, days })
  }
  if (every === 1) return t({ day: 'Every day', month: 'Every month', year: 'Every year' }[unit])
  return t({ day: 'Every {n} days', month: 'Every {n} months', year: 'Every {n} years' }[unit], { n: every })
}

/** When, how often, where, and whether it will be seen: the text as it was understood. */
export function QuickPreview({ draft: { parsed, events, first, calendar, hidden } }: { draft: Draft }) {
  const { doc, tz, today, subjects } = useStore()
  const { date, dates, lastDate, repeat, allDay } = parsed
  const subject = first?.subjectId ? subjects.get(first.subjectId) : undefined
  const year = (day: string) => (day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${day.slice(0, 4)}`)
  const long = (day: string) => fmtDayLong(day) + year(day)
  const short = (day: string) => fmtDayShort(day) + year(day)

  const days = lastDate ? t('{from} to {to}', { from: short(date), to: short(lastDate) }) : dates && !repeat ? dates.map(short).join(', ') : long(date)
  // The saved times, not the typed ones, so the preview cannot promise something else.
  const clock = (ms: number) => fmtTime(ms, tz, doc.settings.hour12)
  const nights = !allDay ? diffDays(date, dayKey(events[0].end - 1, tz)) : 0
  let when = `${days}, ${t('all day')}`
  if (!allDay) {
    const [from, to] = [clock(events[0].start), clock(events[0].end)]
    when = nights > 1 ? t('{from} to {to}', { from: `${short(date)} ${from}`, to: `${short(addDays(date, nights))} ${to}` }) : `${days}, ${from}–${to}${nights ? ` ${t('the next day')}` : ''}`
  }

  return (
    <span className="quick-when">
      <span>{when}</span>
      {repeat && (
        <span>
          <Repeat size={13} />
          {t('{every} until {day}, {n} times', { every: repeatText(repeat), day: short(dates!.at(-1)!).slice(4), n: dates!.length })}
        </span>
      )}
      {calendar && (
        <span>
          <i className="quick-dot" style={colorVar(calendar.color)} />
          {calendar.name}
          {subject && (
            <span className="quick-class">
              <ClassMark s={subject} plain />
              {shortName(subject)}
            </span>
          )}
        </span>
      )}
      {hidden && (
        <span className="quick-hidden">
          <EyeOff size={13} />
          {hidden}
        </span>
      )}
    </span>
  )
}

export function QuickAdd({ onClose }: { onClose(): void }) {
  const { doc } = useStore()
  const ui = useUi()
  const [text, setText] = useState('')
  const [choice, setChoice] = useState<0 | 1>(0)
  const quick = useQuickAdd(text)
  const { draft } = quick
  // An example that names a calendar has to name one that exists.
  const own = doc.calendars.find((c) => c.kind === 'local' && /^[\p{L}\p{N} ]+$/u.test(c.name))
  const examples = ['Math exercise fri 14-16', 'Dentist tomorrow 9:30 for 45min', 'Yoga every monday 18-19', 'Ski trip 27.12-30.12', ...(own ? [`Gym mon 6pm #${own.name.toLowerCase().replace(/ /g, '')}`] : [])]

  const add = () => {
    if (!quick.add()) return
    ui.goTo(draft!.parsed.date)
    onClose()
  }
  const ask = () => {
    if (!text.trim()) return
    ui.askAssistant(text.trim(), true)
    onClose()
  }

  return (
    <div className="scrim at-top" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="quick" role="dialog" aria-modal="true" aria-label={t('Add event')}>
        <input
          autoFocus
          spellCheck={false}
          value={text}
          placeholder={t('Math exercise fri 14-16')}
          aria-label={t('Describe the event')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Tab') {
              e.preventDefault()
              setChoice(choice ? 0 : 1)
            }
            if (e.key === 'Enter') (choice === 0 ? add : ask)()
          }}
        />
        {draft ? (
          <div className="quick-options" role="listbox">
            <button type="button" role="option" aria-selected={choice === 0} className={cx('quick-option', choice === 0 && 'on')} onMouseEnter={() => setChoice(0)} onClick={add} style={colorVar(draft.first?.color ?? '#888')}>
              <CalendarPlus size={16} />
              <span className="quick-main">
                <strong>{draft.parsed.title}</strong>
                <QuickPreview draft={draft} />
              </span>
              <kbd>Enter</kbd>
            </button>
            <button type="button" role="option" aria-selected={choice === 1} className={cx('quick-option', choice === 1 && 'on')} onMouseEnter={() => setChoice(1)} onClick={ask}>
              <Sparkles size={16} />
              <span className="quick-main">
                <strong>{t('Ask the assistant instead')}</strong>
                <span>{t('Send this text to the planning assistant')}</span>
              </span>
              <kbd>Tab</kbd>
            </button>
          </div>
        ) : (
          <div className="quick-help">
            <p>{t('Write what and when. Add #calendar to choose a calendar. Try:')}</p>
            <div className="quick-examples">
              {examples.map((ex) => (
                <button key={ex} type="button" onClick={() => setText(ex)}>
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
