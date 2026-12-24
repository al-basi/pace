// The bright sheet of paper at the top of the desk: always there, always ready.
// It says how it understood the line before it is kept, and a guess can be refused.

import { CornerDownLeft, ListTodo, Maximize2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { guessClass, noteWords, type Lecture } from '../../../core/desk'
import { hasTopic, readThought, thoughtAction } from '../../../core/notes'
import { fmtTime } from '../../../core/time'
import type { ID, Subject } from '../../../core/types'
import { newId } from '../../../core/util'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { IconButton, colorVar, cx } from '../ui'
import { Paper, type PaperHandle } from './Paper'
import { dayText } from './tasks'

/** What a first day looks like: three lines, and what each becomes. */
const TRIES = ['Room 214 on Thursday, not 112', '- read chapter 4 tomorrow', 'Bring the formula sheet #exam']

interface Props {
  /** The pile that is open: what is written goes there unless the words say otherwise. */
  subject?: Subject
  topic?: string
  /** A lecture on right now. A note written in it belongs to that class. */
  lecture?: Lecture
  autoFocus?: boolean
  /** Beside a class, where the paper is one panel among several and must not shout. */
  small?: boolean
  onKept(id: ID): void
  onOpen(id: ID): void
}

export function NewNote({ subject, topic, lecture, autoFocus, small, onKept, onOpen }: Props) {
  const { doc, tz, today, dispatch } = useStore()
  // Where unsaved words wait: one place per pile, so a line meant for one class is not
  // picked up by another, and none of it is lost when the screen changes or the window closes.
  const where = `pace.newNote${subject ? `.${subject.id}` : topic ? `.#${topic}` : ''}`
  const [text, setText] = useState(() => localStorage.getItem(where) ?? '')
  const [refused, setRefused] = useState(false)
  const paper = useRef<PaperHandle>(null)
  const words = useMemo(() => noteWords(doc.notes), [doc.notes])
  const write = (next: string) => {
    setText(next)
    if (next.trim()) localStorage.setItem(where, next)
    else localStorage.removeItem(where)
  }
  // Another pile was opened: its own unsaved words belong on the paper now.
  const was = useRef(where)
  useEffect(() => {
    if (was.current === where) return
    was.current = where
    setText(localStorage.getItem(where) ?? '')
    setRefused(false)
  }, [where])

  const read = readThought(text, 'note', doc.subjects, today)
  const guessed = read && !read.subjectId && !subject ? guessClass(read.text, doc.notes, words) : undefined
  const onLecture = read?.kind === 'note' && !read.subjectId && !subject && !guessed ? lecture?.subjectId : undefined
  const id = refused ? undefined : (read?.subjectId ?? subject?.id ?? guessed ?? onLecture)
  const target = doc.subjects.find((s) => s.id === id && !s.archived)
  const has = !!text.trim()

  const keep = (large = false) => {
    if (!read && !large) return paper.current?.focus()
    if (!read) return
    const noteId = newId()
    const whole = { ...read, text: large ? text.trim() : read.text, kind: (large ? 'note' : read.kind) as 'note' | 'todo' }
    dispatch(thoughtAction({ ...whole, text: topic && !hasTopic(whole.text, topic) ? `${whole.text} #${topic}` : whole.text, subjectId: target?.id }, noteId, Date.now()))
    write('')
    setRefused(false)
    if (whole.kind === 'note') onKept(noteId)
    if (large) onOpen(noteId)
    else paper.current?.focus()
  }

  return (
    <section
      className={cx('new-note', has && 'has', small && 'small')}
      style={target ? colorVar(target.color) : undefined}
      aria-label={t('New note')}
      onClick={(e) => !(e.target as HTMLElement).closest('button') && paper.current?.focus()}
      onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && (e.preventDefault(), keep(true))}
    >
      <Paper
        ref={paper}
        titled={!small}
        text={text}
        autoFocus={autoFocus}
        label={t('New note')}
        placeholder={t('What do you want to remember?')}
        onChange={(v) => {
          write(v)
          if (!v.trim()) setRefused(false)
        }}
        onSubmit={() => keep()}
        onLeave={() => (document.activeElement as HTMLElement | null)?.blur()}
      />
      <footer>
        <div className="new-read" aria-live="polite">
          {read?.kind === 'todo' && has && (
            <span>
              <ListTodo size={15} />
              {read.dueOn ? t('To-do, {day}', { day: dayText(read.dueOn, today).toLowerCase() }) : t('To-do')}
            </span>
          )}
          {target && (
            <span className="new-class">
              <ClassMark s={target} size={20} />
              <span>{onLecture && !has ? t('{name}, lecture until {time}', { name: target.name || target.code, time: fmtTime(lecture!.end, tz, doc.settings.hour12) }) : target.name || target.code}</span>
              {has && !subject && (
                <IconButton
                  label={t('Not about {code}', { code: target.code })}
                  onClick={() => {
                    setRefused(true)
                    paper.current?.focus()
                  }}
                >
                  <X size={13} />
                </IconButton>
              )}
            </span>
          )}
        </div>
        <div className="new-tools">
          <IconButton label={t('Write on a large sheet (Ctrl+Enter)')} onClick={() => keep(true)}>
            <Maximize2 size={16} />
          </IconButton>
          <button type="button" className="btn small" onClick={() => keep()}>
            {read?.kind === 'todo' && has ? t('Add') : t('Keep')}
            <CornerDownLeft size={14} />
          </button>
        </div>
      </footer>
      {!doc.notes.length && !has && (
        <div className="new-tries">
          {TRIES.map((x) => (
            <button key={x} type="button" className="try" onClick={() => (write(x), paper.current?.focus())}>
              {t(x)}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
