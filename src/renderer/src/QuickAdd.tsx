// Type an event in plain words. The preview shows how it was understood before anything is added.

import { CalendarPlus, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { parseQuickAdd } from '../../core/quickadd'
import { addDays, atTime, fmtDayLong, fmtHHMM } from '../../core/time'
import type { LocalEvent } from '../../core/types'
import { newId } from '../../core/util'
import { defaultCalendarId, useUi } from './app-context'
import { t } from './i18n'
import { useStore } from './store'
import { colorVar, cx } from './ui'

const EXAMPLES = ['Math exercise fri 14-16', 'Dentist tomorrow 9:30 for 45min', 'Hand in report 25.11', 'Gym mon 6pm #personal']

export function QuickAdd({ onClose }: { onClose(): void }) {
  const { doc, tz, today, dispatch, toast } = useStore()
  const ui = useUi()
  const [text, setText] = useState('')
  const [choice, setChoice] = useState<0 | 1>(0)
  const parsed = useMemo(() => parseQuickAdd(text, today, doc.settings.defaultEventMinutes), [text, today, doc.settings.defaultEventMinutes])
  const local = doc.calendars.filter((c) => c.kind === 'local')
  const hinted = parsed?.calendarHint ? local.find((c) => c.name.toLowerCase().replace(/\s+/g, '').startsWith(parsed.calendarHint!.toLowerCase())) : undefined
  const calendar = hinted ?? local.find((c) => c.id === defaultCalendarId(doc))

  const add = () => {
    if (!parsed) return
    if (!calendar) return toast('Add a calendar of your own first. Subscribed calendars are read-only.', { error: true })
    const ev: LocalEvent = parsed.allDay
      ? { id: newId(), calendarId: calendar.id, title: parsed.title, start: 0, end: 0, allDay: true, date: parsed.date, endDate: addDays(parsed.date, 1) }
      : { id: newId(), calendarId: calendar.id, title: parsed.title, start: atTime(parsed.date, parsed.startMin!, tz), end: atTime(parsed.date, parsed.endMin!, tz) }
    dispatch({ type: 'event/add', event: ev })
    ui.goTo(parsed.date)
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
        {parsed ? (
          <div className="quick-options" role="listbox">
            <button type="button" role="option" aria-selected={choice === 0} className={cx('quick-option', choice === 0 && 'on')} onMouseEnter={() => setChoice(0)} onClick={add} style={colorVar(calendar?.color ?? '#888')}>
              <CalendarPlus size={16} />
              <span className="quick-main">
                <strong>{parsed.title}</strong>
                <span>
                  {fmtDayLong(parsed.date)}
                  {parsed.allDay ? `, ${t('all day')}` : `, ${fmtHHMM(parsed.startMin!)}–${fmtHHMM(parsed.endMin!)}`}
                  {calendar ? ` ${t('in')} ${calendar.name}` : ''}
                </span>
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
              {EXAMPLES.map((ex) => (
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
