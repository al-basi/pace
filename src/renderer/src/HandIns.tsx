// A class's hand-ins: adding, changing, ticking off and removing them.

import { X } from 'lucide-react'
import { useState } from 'react'
import { addDays, atTime, dayKey, minutesOfDay } from '../../core/time'
import type { Subject } from '../../core/types'
import { newId } from '../../core/util'
import { MomentField } from './fields'
import { t } from './i18n'
import { useStore } from './store'
import { Check, CommitInput, IconButton, cx } from './ui'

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

export function HandInList({ s }: { s: Subject }) {
  const { now, dispatch } = useStore()
  return (
    <ul className="handins">
      {s.deadlines.map((d) => {
        const update = (patch: { title?: string; dueAt?: number; done?: boolean }) => dispatch({ type: 'deadline/update', subjectId: s.id, id: d.id, patch })
        return (
          <li key={d.id} className={cx(d.done && 'done', !d.done && d.dueAt < now && 'late')}>
            <Check small checked={!!d.done} onChange={(done) => update({ done })} label={d.done ? t('Mark {title} as not handed in', { title: d.title }) : t('Mark {title} as handed in', { title: d.title })} />
            <CommitInput value={d.title} required onCommit={(title) => update({ title: title.trim() })} aria-label={t('What to hand in')} />
            <MomentField value={d.dueAt} onCommit={(dueAt) => dueAt && update({ dueAt })} defaultTime="23:59" label={t('Due')} />
            <IconButton label={t('Remove {title}', { title: d.title })} onClick={() => dispatch({ type: 'deadline/remove', subjectId: s.id, id: d.id })}>
              <X size={13} />
            </IconButton>
          </li>
        )
      })}
      <li>
        <AddHandIn s={s} />
      </li>
    </ul>
  )
}
