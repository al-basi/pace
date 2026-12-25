// One day in a side panel: tick things off, open an event, add something
// quickly. The rest of the screen steps back while it is open.

import { canBeDone } from '../../core/done'
import { shortName, fullName } from '../../core/subjects'
import { ClassMark } from './ClassMark'
import { ArrowUpRight, MapPin, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { addDays, dayStart, diffDays, fmtDayLong } from '../../core/time'
import { setDone, useUi } from './app-context'
import { t } from './i18n'
import { QuickPreview, useQuickAdd } from './QuickAdd'
import { useStore } from './store'
import { Check, IconButton, colorVar, cx, useEscape } from './ui'
import { DueTick, dueClass, dueColor, dueWhen, openDue, tickDue, useDues } from './views/due'
import { itemKeys } from './views/item-keys'
import { whenText } from './views/lanes'

export function DayPeek({ day, onClose }: { day: string; onClose(): void }) {
  const { doc, visible, tz, today, now, subjects, calendars, dispatch } = useStore()
  const ui = useUi()
  useEscape(onClose)
  const [text, setText] = useState('')
  const d0 = dayStart(day, tz)
  const d1 = dayStart(addDays(day, 1), tz)
  const list = visible.filter((o) => (o.end > d0 && o.start < d1) || (o.start === o.end && o.start >= d0 && o.start < d1))
  const dues = useDues().filter((d) => d.day === day)
  // An exam is not something to tick off.
  const tickable = [...dues.filter((d) => d.kind !== 'exam'), ...list]
  const done = tickable.filter((o) => o.done).length
  const delta = diffDays(today, day)
  const relative = delta === 0 ? t('Today') : delta === 1 ? t('Tomorrow') : delta === -1 ? t('Yesterday') : delta > 0 ? t('in {n} days', { n: delta }) : t('{n} days ago', { n: -delta })

  // Text typed here belongs to this day unless it names another one.
  const { draft, add } = useQuickAdd(text, day)

  return (
    <div className="scrim at-side" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="peek" role="dialog" aria-modal="true" aria-label={fmtDayLong(day)}>
        <header>
          <div>
            <h2>{fmtDayLong(day)}</h2>
            <p>
              {relative}
              {tickable.length > 0 && `, ${t('{done} of {n} done', { done, n: tickable.length })}`}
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
          {dues.map((d) => (
            <li key={d.key} data-key={d.key} className={cx('peek-row due-row', dueClass(d))} style={dueColor(d)}>
              <DueTick d={d} />
              <button type="button" onClick={() => openDue(ui, d)} onKeyDown={itemKeys(() => openDue(ui, d), d.kind !== 'exam' ? () => tickDue(dispatch, d) : undefined)}>
                <span className="peek-title">
                  {d.subject && <ClassMark s={d.subject} plain />}
                  {d.title}
                </span>
                <span className="peek-meta">
                  {dueWhen(d, tz, doc.settings.hour12)}
                  {d.subject && <em>{d.kind === 'exam' ? fullName(d.subject) : shortName(d.subject)}</em>}
                </span>
              </button>
            </li>
          ))}
          {list.map((o) => {
            const subject = o.subjectId ? subjects.get(o.subjectId) : undefined
            return (
              <li key={o.key} data-key={o.key} className={cx('peek-row', o.done && 'done', o.ghost && 'ghost', !o.allDay && o.end <= now && 'past')} style={colorVar(o.color)}>
                {o.ghost ? <span className="ai-tag">AI</span> : !canBeDone(o) ? <span className="no-check" /> : <Check checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />}
                <button type="button" onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())} onKeyDown={itemKeys((rect) => ui.openEvent(o.key, rect), o.ghost || !canBeDone(o) ? undefined : () => setDone(dispatch, o, !o.done))}>
                  <span className="peek-title">
                    {subject && <ClassMark s={subject} plain />}
                    {o.label}
                  </span>
                  <span className="peek-meta">
                    {whenText(o, tz, doc.settings.hour12, day)}
                    {o.location && (
                      <>
                        <MapPin size={11} /> {o.location}
                      </>
                    )}
                    <em>{shortName(subject) ?? calendars.get(o.calendarId)?.name ?? o.calendarName}</em>
                  </span>
                </button>
              </li>
            )
          })}
          {!list.length && !dues.length && <li className="peek-empty">{t('Nothing planned.')}</li>}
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
