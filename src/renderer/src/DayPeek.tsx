// One day in a side panel: tick things off, open an event, add something
// quickly. The rest of the screen steps back while it is open.

import { ClassMark } from './ClassMark'
import { ArrowUpRight, MapPin, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { addDays, dayStart, diffDays, fmtDayLong, fmtTime } from '../../core/time'
import { setDone, useUi } from './app-context'
import { t } from './i18n'
import { QuickPreview, useQuickAdd } from './QuickAdd'
import { useStore } from './store'
import { Check, IconButton, colorVar, cx } from './ui'

export function DayPeek({ day, onClose }: { day: string; onClose(): void }) {
  const { doc, visible, tz, today, now, subjects, calendars, dispatch } = useStore()
  const ui = useUi()
  const [text, setText] = useState('')
  const d0 = dayStart(day, tz)
  const d1 = dayStart(addDays(day, 1), tz)
  const list = visible.filter((o) => (o.end > d0 && o.start < d1) || (o.start === o.end && o.start >= d0 && o.start < d1))
  const done = list.filter((o) => o.done).length
  const delta = diffDays(today, day)
  const relative = delta === 0 ? t('Today') : delta === 1 ? t('Tomorrow') : delta === -1 ? t('Yesterday') : delta > 0 ? t('in {n} days', { n: delta }) : t('{n} days ago', { n: -delta })

  // Text typed here belongs to this day unless it names another one.
  const { draft, add } = useQuickAdd(text, day)

  return (
    <div className="scrim at-side" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="peek" role="dialog" aria-modal="true" aria-label={fmtDayLong(day)} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header>
          <div>
            <h2>{fmtDayLong(day)}</h2>
            <p>
              {relative}
              {list.length > 0 && `, ${t('{done} of {n} done', { done, n: list.length })}`}
            </p>
          </div>
          <IconButton
            label={t('Open in day view')}
            onClick={() => {
              ui.goTo(day, 'day')
              onClose()
            }}
          >
            <ArrowUpRight size={16} />
          </IconButton>
          <IconButton label={t('Close')} onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        <ul className="peek-list">
          {list.map((o) => {
            const subject = o.subjectId ? subjects.get(o.subjectId) : undefined
            return (
              <li key={o.key} data-key={o.key} className={cx('peek-row', o.done && 'done', o.ghost && 'ghost', !o.allDay && o.end <= now && 'past')} style={colorVar(o.color)}>
                {o.ghost ? <span className="ai-tag">AI</span> : <Check checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />}
                <button type="button" onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}>
                  <span className="peek-title">
                    {subject && <ClassMark s={subject} plain />}
                    {o.title}
                  </span>
                  <span className="peek-meta">
                    {o.allDay ? t('All day') : `${fmtTime(o.start, tz, doc.settings.hour12)}–${fmtTime(o.end, tz, doc.settings.hour12)}`}
                    {o.location && (
                      <>
                        <MapPin size={11} /> {o.location}
                      </>
                    )}
                    <em>{subject?.code ?? calendars.get(o.calendarId)?.name ?? o.calendarName}</em>
                  </span>
                </button>
              </li>
            )
          })}
          {!list.length && <li className="peek-empty">{t('Nothing planned.')}</li>}
        </ul>
        <form
          className="peek-add"
          onSubmit={(e) => {
            e.preventDefault()
            if (add()) setText('')
          }}
        >
          <Plus size={15} />
          <input value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} placeholder={t('Add: Review physics 14-16')} aria-label={t('Add an event to this day')} />
          {draft && <QuickPreview draft={draft} />}
        </form>
      </aside>
    </div>
  )
}
