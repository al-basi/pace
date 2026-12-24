// The to-do widget: the open ones by day, then what was finished today.

import { useEffect, useRef, useState } from 'react'
import { readThought, taskGroups } from '../../../core/notes'
import { t } from '../i18n'
import { useSaveThought } from '../notes/Capture'
import { TaskRow } from '../notes/tasks'
import { useStore } from '../store'
import { Meta } from './parts'

export function TodoMeta() {
  const { doc } = useStore()
  const n = doc.todos.filter((x) => !x.doneAt).length
  return n ? <Meta>{t('{n} open', { n })}</Meta> : null
}

/** Today's finished ones stay in sight, so the day shows what it came to. */
export function TodoList() {
  const { doc, tz, today, nextOf } = useStore()
  const save = useSaveThought()
  const [text, setText] = useState('')
  const list = useRef<HTMLUListElement>(null)
  // Hand-ins have a widget of their own.
  const tasks = taskGroups({ ...doc, subjects: doc.subjects.map((s) => ({ ...s, deadlines: [] })) }, today, tz, undefined, nextOf).flatMap((g) => g.tasks)
  const known = useRef(new Set(tasks.map((x) => x.id)))
  useEffect(() => {
    const added = tasks.findIndex((x) => !known.current.has(x.id))
    if (added >= 0) list.current?.children[added]?.scrollIntoView({ block: 'nearest' })
    known.current = new Set(tasks.map((x) => x.id))
  }, [tasks])
  return (
    <div className="todo">
      <ul className="rows" ref={list}>
        {tasks.map((task) => (
          <TaskRow key={task.id} task={task} markClass />
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const read = readThought(text, 'todo', doc.subjects, today)
          if (!read) return
          save(read)
          setText('')
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Add a to-do')} aria-label={t('Add a to-do')} />
      </form>
    </div>
  )
}
