// The habits widget: small things to do often, and the last seven days of each.

import { X } from 'lucide-react'
import { useState } from 'react'
import { addDays, fmtDayShort, weekdayOf, WEEKDAYS } from '../../../core/time'
import type { Habit } from '../../../core/types'
import { newId } from '../../../core/util'
import { t } from '../i18n'
import { TitleField } from '../notes/tasks'
import { useStore } from '../store'
import { IconButton, cx } from '../ui'
import { Meta } from './parts'

export function HabitsMeta() {
  const { doc, today } = useStore()
  const n = doc.habits.length
  return n ? <Meta>{t('{n} of {total} today', { n: doc.habits.filter((h) => h.days.includes(today)).length, total: n })}</Meta> : null
}

export function Habits() {
  const { doc, today, dispatch } = useStore()
  const [text, setText] = useState('')
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  return (
    <div className="habits">
      <ul>
        {doc.habits.length > 0 && (
          <li className="habit-days" aria-hidden="true">
            {week.map((d) => (
              <span key={d} className={cx(d === today && 'today')}>
                {t(WEEKDAYS[weekdayOf(d)]).slice(0, 2)}
              </span>
            ))}
          </li>
        )}
        {doc.habits.map((h) => (
          <HabitRow key={h.id} habit={h} week={week} />
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          dispatch({ type: 'habit/add', habit: { id: newId(), name: text.trim(), days: [] } })
          setText('')
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={doc.habits.length ? t('Add a habit') : t('Walk, read, sleep…')} aria-label={t('Add a habit')} />
      </form>
    </div>
  )
}

function HabitRow({ habit: h, week }: { habit: Habit; week: string[] }) {
  const { dispatch } = useStore()
  const [editing, setEditing] = useState(false)
  if (editing)
    return (
      <li className="editing" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setEditing(false)}>
        <TitleField title={h.name} label={t('Habit')} onCommit={(name) => dispatch({ type: 'habit/update', id: h.id, name })} onClose={() => setEditing(false)} />
        <IconButton label={t('Remove {name}', { name: h.name })} onClick={() => dispatch({ type: 'habit/remove', id: h.id })}>
          <X size={14} />
        </IconButton>
      </li>
    )
  return (
    <li>
      <button type="button" className="habit-name" title={t('Edit')} onClick={() => setEditing(true)}>
        {h.name}
      </button>
      {week.map((d) => {
        const done = h.days.includes(d)
        const label = `${h.name}, ${fmtDayShort(d)}`
        return <button key={d} type="button" role="checkbox" aria-checked={done} aria-label={label} title={label} className={cx('habit-day', done && 'on')} onClick={() => dispatch({ type: 'habit/day', id: h.id, day: d, done: !done })} />
      })}
    </li>
  )
}
