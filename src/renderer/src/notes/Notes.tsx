// What you want to remember and what you have to do, in one place. A class narrows both.

import { useEffect, useState } from 'react'
import { noteGroups, taskGroups, type TaskGroupId } from '../../../core/notes'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { colorVar, cx } from '../ui'
import { Capture } from './Capture'
import { NoteCard } from './NoteCard'
import { TaskRow } from './tasks'

const GROUPS: Record<TaskGroupId, string> = { late: 'Overdue', today: 'Today', week: 'Next 7 days', later: 'Later', open: 'Any day', done: 'Done today' }
const FILTER = 'pace.notesClass'

/** `focus` is the note or to-do that was picked somewhere else. */
export function Notes({ focus }: { focus: string | null }) {
  const { doc, tz, today } = useStore()
  const subjects = doc.subjects.filter((s) => !s.archived)
  const [chosen, setChosen] = useState(() => (focus ? '' : (sessionStorage.getItem(FILTER) ?? '')))
  useEffect(() => {
    if (focus) setChosen('')
  }, [focus])
  const subject = subjects.find((s) => s.id === chosen)
  const choose = (id: string) => {
    sessionStorage.setItem(FILTER, id)
    setChosen(id)
  }
  const tasks = taskGroups(doc, today, tz, subject?.id)
  const notes = noteGroups(subject ? doc.notes.filter((n) => n.subjectId === subject.id) : doc.notes, doc.subjects)

  return (
    <div className="notes">
      <section className="notes-top glass" aria-label={t('New')}>
        <Capture subject={subject} autoFocus={!focus} />
        {subjects.length > 0 && (
          <div className="notes-filter" role="radiogroup" aria-label={t('Class')}>
            <button type="button" role="radio" aria-checked={!subject} className={cx(!subject && 'on')} onClick={() => choose('')}>
              {t('Everything')}
            </button>
            {subjects.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={s === subject} className={cx(s === subject && 'on')} onClick={() => choose(s === subject ? '' : s.id)}>
                <ClassMark s={s} size={18} />
                {s.name || s.code}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="notes-tasks glass" aria-label={t('To do')}>
        {tasks.length ? (
          tasks.map((g) => (
            <div key={g.id} className={cx('task-group', g.id)}>
              <h2>{t(GROUPS[g.id])}</h2>
              <ul>
                {g.tasks.map((task) => (
                  <TaskRow key={task.id} task={task} hideClass={!!subject} hideDay={g.id === 'today'} open={task.id === focus} />
                ))}
              </ul>
            </div>
          ))
        ) : (
          <p className="notes-empty">{t('Nothing to do')}</p>
        )}
      </section>

      <section className="notes-board glass" aria-label={t('Notes')}>
        {notes.length ? (
          <div className="note-columns">
            {notes.map((g) => (
              <div key={g.id} className="note-group" style={g.subject && colorVar(g.subject.color)}>
                {/* With one class shown, its name is already on the button. */}
                {!(subject && g.subject) && (notes.length > 1 || g.id !== 'loose') && (
                  <h2>
                    {g.subject && <ClassMark s={g.subject} size={20} />}
                    {g.subject ? g.subject.name || g.subject.code : g.id === 'pinned' ? t('Pinned') : t('Everything else')}
                  </h2>
                )}
                {g.notes.map((n) => (
                  <NoteCard key={n.id} note={n} showClass={g.id === 'pinned' && !subject} open={n.id === focus} />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <p className="notes-empty">{subject ? t('No notes for {name}', { name: subject.name || subject.code }) : t('No notes yet')}</p>
        )}
      </section>
    </div>
  )
}
