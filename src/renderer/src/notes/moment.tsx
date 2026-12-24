// What a to-do waits for, as it is shown: "Exercise class, Wednesday". While a line is written
// it is a guess with a cross on it. Once kept, it says why the to-do stands on that day.

import { CalendarClock, X } from 'lucide-react'
import { useState } from 'react'
import { keyOf, momentName } from '../../../core/moments'
import type { Thought } from '../../../core/notes'
import { dayKey } from '../../../core/time'
import type { Moment } from '../../../core/types'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { IconButton } from '../ui'
import { dayText } from './tasks'

/** Its name and the day it falls on, or nothing when the calendar holds no more of them. */
export function useMomentText() {
  const { doc, tz, today, nextOf } = useStore()
  return (m: Moment) => {
    const next = nextOf(m)
    return next && { name: momentName(m, next, doc.subjects), day: dayText(dayKey(next.start, tz), today) }
  }
}

/** More than this is not a question but a list, and the line could name the class instead. */
const CHOICES = 3

/** The guess for a line being written. A to-do with a day of its own waits for nothing. */
export function useMomentGuess(read: Thought | null | undefined, subjectId?: string) {
  const { guessMoments } = useStore()
  const [refused, setRefused] = useState(false)
  const [picked, setPicked] = useState('')
  const found = !refused && read?.kind === 'todo' && !read.dueOn ? guessMoments(read.text, subjectId) : []
  // Several are only a question. Not answered, the to-do is kept like any other.
  const moment = found.length === 1 ? found[0] : found.find((m) => keyOf(m) === picked)
  return {
    moment,
    choices: !moment && found.length <= CHOICES ? found : [],
    pick: (m: Moment) => setPicked(keyOf(m)),
    refuse: () => (setRefused(true), setPicked('')),
    again: () => (setRefused(false), setPicked(''))
  }
}

export function MomentGuess({ guess, onDone }: { guess: ReturnType<typeof useMomentGuess>; onDone(): void }) {
  const { subjects } = useStore()
  const text = useMomentText()
  const line = (m: Moment) => {
    const said = text(m)
    return said && t('{name}, {day}', { name: said.name, day: said.day.toLowerCase() })
  }
  const mark = (m: Moment) => {
    const s = 'subjectId' in m ? subjects.get(m.subjectId) : undefined
    return s && <ClassMark s={s} size={16} plain />
  }
  if (guess.moment)
    return (
      <span className="new-moment">
        <CalendarClock size={15} />
        <span>{line(guess.moment)}</span>
        <IconButton label={t('Not for {name}', { name: text(guess.moment)?.name ?? '' })} onClick={() => (guess.refuse(), onDone())}>
          <X size={13} />
        </IconButton>
      </span>
    )
  return guess.choices.map((m) => (
    <button key={keyOf(m)} type="button" className="new-moment choice" onClick={() => (guess.pick(m), onDone())}>
      {mark(m)}
      <span>{line(m)}</span>
    </button>
  ))
}
