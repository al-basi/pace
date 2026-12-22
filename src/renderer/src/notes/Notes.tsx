// What you want to remember and what you have to do, in one place. A class narrows both.

import { useEffect, useState } from 'react'
import { hasTopic, noteGroups, taskGroups, topics, type TaskGroupId } from '../../../core/notes'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { colorVar, cx } from '../ui'
import { Capture } from './Capture'
import { NoteCard } from './NoteCard'
import { TaskRow } from './tasks'

const GROUPS: Record<TaskGroupId, string> = { late: 'Overdue', today: 'Today', week: 'Next 7 days', later: 'Later', open: 'Any day', done: 'Done today' }
/** More of them would push the notes away. */
const TOPICS = 8
/** A class this small stays in one column, under its own heading. */
const WHOLE = 6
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
  const known = topics(doc)
  // Kept as "#name", so it cannot be mistaken for a class. Gone when its last note is.
  const topic = known.find((x) => `#${x}`.toLowerCase() === chosen.toLowerCase())
  const chips = topic && !known.slice(0, TOPICS).includes(topic) ? [...known.slice(0, TOPICS - 1), topic] : known.slice(0, TOPICS)
  const choose = (id: string) => {
    sessionStorage.setItem(FILTER, id)
    setChosen(id)
  }
  const about = (text: string) => !topic || hasTopic(text, topic)
  const tasks = taskGroups(doc, today, tz, subject?.id)
    .map((g) => ({ ...g, tasks: g.tasks.filter((x) => about(x.kind === 'todo' ? x.todo.title : x.deadline.title)) }))
    .filter((g) => g.tasks.length)
  const notes = noteGroups(doc.notes.filter((n) => (!subject || n.subjectId === subject.id) && about(n.text)), doc.subjects, today)

  return (
    <div className={cx('notes', topic && !tasks.length && 'only-notes')}>
      <section className="notes-top glass" aria-label={t('New')}>
        <Capture subject={subject} topic={topic} autoFocus={!focus} />
        {subjects.length + chips.length > 0 && (
          <div className="notes-filter" role="radiogroup" aria-label={t('Show')}>
            <button type="button" role="radio" aria-checked={!subject && !topic} className={cx(!subject && !topic && 'on')} onClick={() => choose('')}>
              {t('Everything')}
            </button>
            {subjects.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={s === subject} className={cx(s === subject && 'on')} title={s.name || s.code} onClick={() => choose(s === subject ? '' : s.id)}>
                <ClassMark s={s} size={18} />
                <span>{s.name || s.code}</span>
              </button>
            ))}
            {chips.map((x) => (
              <button key={`#${x}`} type="button" role="radio" aria-checked={x === topic} className={cx(x === topic && 'on')} onClick={() => choose(x === topic ? '' : `#${x}`)}>
                #{x}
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
              <div key={g.id} className={cx('note-group', g.id, notes.length > 1 && g.notes.length <= WHOLE && 'whole')} style={g.subject && colorVar(g.subject.color)}>
                {/* With one class shown, its name is already on the button. */}
                {!(subject && g.subject) && (notes.length > 1 || g.id !== 'loose') && (
                  <h2>
                    {g.subject && <ClassMark s={g.subject} size={20} />}
                    {g.subject ? g.subject.name || g.subject.code : g.id === 'back' ? t('Back today') : g.id === 'pinned' ? t('Pinned') : t('Everything else')}
                  </h2>
                )}
                {g.notes.map((n) => (
                  <NoteCard key={n.id} note={n} showClass={(g.id === 'pinned' || g.id === 'back') && !subject} open={n.id === focus} onTopic={(x) => choose(`#${x}`)} />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <p className="notes-empty">{subject ? t('No notes for {name}', { name: subject.name || subject.code }) : topic ? t('No notes for {name}', { name: `#${topic}` }) : t('No notes yet')}</p>
        )}
      </section>
    </div>
  )
}
