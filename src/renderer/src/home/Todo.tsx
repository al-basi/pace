// The to-do list. A to-do has no time of its own; "Find time" gives it the first free gap as an event.

import { CalendarPlus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { openTime } from '../../../core/freetime'
import { DAY, MIN, dayKey, diffDays, fmtDayShort, fmtTime } from '../../../core/time'
import type { Todo } from '../../../core/types'
import { newId } from '../../../core/util'
import { defaultCalendarId, newEvent, useUi } from '../app-context'
import { t } from '../i18n'
import { useStore } from '../store'
import { Check, IconButton, cx } from '../ui'
import { Meta } from './parts'

const QUARTER = 15 * MIN

export function TodoMeta() {
  const { doc } = useStore()
  const n = doc.todos.filter((x) => !x.doneAt).length
  return n ? <Meta>{t('{n} open', { n })}</Meta> : null
}

/** Today's finished ones stay in sight, so the day shows what it came to. */
export function TodoList() {
  const { doc, tz, today, dispatch } = useStore()
  const [text, setText] = useState('')
  const list = useRef<HTMLUListElement>(null)
  const open = doc.todos.filter((x) => !x.doneAt)
  const done = doc.todos.filter((x) => x.doneAt && dayKey(x.doneAt, tz) === today)
  const count = useRef(open.length)
  useEffect(() => {
    if (open.length > count.current) list.current?.querySelector('li:not(.done):last-of-type, li.done')?.scrollIntoView({ block: 'nearest' })
    count.current = open.length
  }, [open.length])
  return (
    <div className="todo">
      <ul className="rows" ref={list}>
        {[...open, ...done].map((x) => (
          <Row key={x.id} todo={x} />
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          dispatch({ type: 'todo/add', todo: { id: newId(), title: text.trim(), createdAt: Date.now() } })
          setText('')
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Add a to-do')} aria-label={t('Add a to-do')} />
      </form>
    </div>
  )
}

function Row({ todo }: { todo: Todo }) {
  const { doc, visible, tz, today, dispatch, toast } = useStore()
  const ui = useUi()
  const [title, setTitle] = useState<string | null>(null)
  const event = doc.events.find((e) => e.id === todo.eventId)

  const plan = () => {
    const calendarId = defaultCalendarId(doc)
    if (!calendarId) return toast(t('Add a calendar of your own first.'), { error: true })
    const now = Date.now()
    const length = doc.settings.defaultEventMinutes
    const busy = visible.filter((o) => !o.allDay)
    const from = Math.ceil(now / QUARTER) * QUARTER
    const gap = openTime({ busy, from: now, to: now + 14 * DAY, rules: doc.rules, tz, minMinutes: length, now: from })[0]
    if (!gap) return toast(t('No free time in the next two weeks.'), { error: true })
    dispatch({ type: 'todo/plan', id: todo.id, event: newEvent(calendarId, { title: todo.title, start: gap.start, end: gap.start + length * MIN }) })
  }
  const rename = () => {
    if (title?.trim() && title.trim() !== todo.title) dispatch({ type: 'todo/rename', id: todo.id, title })
    setTitle(null)
  }
  const when = event && !event.allDay ? { day: diffDays(today, dayKey(event.start, tz)), time: fmtTime(event.start, tz, doc.settings.hour12) } : null

  return (
    <li className={cx(!!todo.doneAt && 'done')}>
      <Check small checked={!!todo.doneAt} onChange={(done) => dispatch({ type: 'todo/done', id: todo.id, done, at: Date.now() })} />
      {title === null ? (
        <button type="button" className="row-main" title={t('Edit')} onClick={() => setTitle(todo.title)}>
          <b>{todo.title}</b>
        </button>
      ) : (
        <input
          autoFocus
          className="row-edit"
          value={title}
          aria-label={t('To-do')}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) => {
            if (e.key === 'Enter') rename()
            if (e.key === 'Escape') setTitle(null)
          }}
        />
      )}
      {when && event ? (
        <button type="button" className="todo-when" onClick={(e) => ui.openEvent(`l:${event.id}`, e.currentTarget.getBoundingClientRect())}>
          {when.day === 0 ? when.time : when.day === 1 ? t('Tomorrow {time}', { time: when.time }) : fmtDayShort(dayKey(event.start, tz))}
        </button>
      ) : (
        !todo.doneAt && (
          <IconButton label={t('Find time for {title}', { title: todo.title })} className="on-hover" onClick={plan}>
            <CalendarPlus size={15} />
          </IconButton>
        )
      )}
      <IconButton label={t('Remove {name}', { name: todo.title })} className="on-hover" onClick={() => dispatch({ type: 'todo/remove', id: todo.id })}>
        <X size={14} />
      </IconButton>
    </li>
  )
}
