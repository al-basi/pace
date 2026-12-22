// Adding a hand-in to a class.

import { useState } from 'react'
import { addDays, atTime, dayKey, minutesOfDay } from '../../core/time'
import type { Subject } from '../../core/types'
import { newId } from '../../core/util'
import { MomentField } from './fields'
import { t } from './i18n'
import { useStore } from './store'

/** Exercises come weekly: a week after the last one, or in a week. */
function nextDue(s: Subject, now: number, tz: string): number {
  const last = s.deadlines[s.deadlines.length - 1]?.dueAt
  const week = (from: number, minutes: number) => atTime(addDays(dayKey(from, tz), 7), minutes, tz)
  const next = last === undefined ? 0 : week(last, minutesOfDay(last, tz))
  return next > now ? next : week(now, 23 * 60 + 59)
}

/** `onDone` makes it a form that opens for one hand-in and closes again. */
export function AddHandIn({ s, onDone }: { s: Subject; onDone?(): void }) {
  const { now, tz, dispatch } = useStore()
  const [title, setTitle] = useState('')
  const [due, setDue] = useState<number | null>(null)
  const at = due ?? nextDue(s, now, tz)
  const ready = !!title.trim()
  return (
    <form
      className="handin-add"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ready) return
        dispatch({ type: 'deadline/add', subjectId: s.id, deadline: { id: newId(), title: title.trim(), dueAt: at } })
        setTitle('')
        setDue(null)
        onDone?.()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !onDone) return
        e.stopPropagation()
        onDone()
      }}
    >
      <input value={title} autoFocus={!!onDone} placeholder={t('What to hand in')} onChange={(e) => setTitle(e.target.value)} aria-label={t('What to hand in')} />
      <MomentField value={at} onCommit={(v) => v && setDue(v)} defaultTime="23:59" label={t('Due')} />
      <button type="submit" className="btn" disabled={!ready}>
        {t('Add')}
      </button>
    </form>
  )
}
