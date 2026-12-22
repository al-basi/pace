// The notes widget: the latest ones, from everything or from one class.

import { useState } from 'react'
import { noteGroups, notePreview, readThought } from '../../../core/notes'
import { useUi } from '../app-context'
import { t } from '../i18n'
import { useSaveThought } from '../notes/Capture'
import { ClassSelect, ClassTag } from '../notes/tasks'
import { useStore } from '../store'
import { str, useConfig, type WidgetProps } from './parts'

export function NotesWidget({ w, configuring }: WidgetProps) {
  const { doc, today } = useStore()
  const ui = useUi()
  const save = useSaveThought()
  const setConfig = useConfig(w)
  const [text, setText] = useState('')
  const subject = doc.subjects.find((s) => s.id === str(w.config, 'subjectId'))
  if (configuring)
    return (
      <div className="w-config">
        <ClassSelect value={subject?.id} onChange={(id) => setConfig({ subjectId: id ?? '' })} />
      </div>
    )
  // Those whose day has come lead, then pinned, then newest first, whatever the class.
  const notes = noteGroups(subject ? doc.notes.filter((n) => n.subjectId === subject.id) : doc.notes, [], today).flatMap((g) => g.notes)
  return (
    <div className="todo w-notes">
      <ul className="rows">
        {notes.map((n) => {
          const { title, body } = notePreview(n.text)
          const about = !subject && doc.subjects.find((s) => s.id === n.subjectId)
          return (
            <li key={n.id}>
              <button type="button" onClick={() => ui.openNotes(n.id)}>
                {title && <b>{title}</b>}
                <span>{body}</span>
              </button>
              {about && <ClassTag s={about} />}
            </li>
          )
        })}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const read = readThought(text, 'note', doc.subjects, today)
          if (!read) return
          save({ ...read, subjectId: read.subjectId ?? subject?.id })
          setText('')
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Add a note')} aria-label={t('Add a note')} />
      </form>
    </div>
  )
}
