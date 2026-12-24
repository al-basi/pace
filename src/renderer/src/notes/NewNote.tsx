// The sheet of paper at the top of the desk: always there, always ready.
// It says how it understood the line before it is kept, and a guess can be refused.

import { shortName, fullName } from '../../../core/subjects'
import { CornerDownLeft, ListTodo, Maximize2, Milestone, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { guessClass, noteWords, type Lecture } from '../../../core/desk'
import { hasTopic, readThought, thoughtAction } from '../../../core/notes'
import { guessPage, madeOf, pageName, setPage, type Page } from '../../../core/pages'
import { fmtTime } from '../../../core/time'
import type { ID, Subject } from '../../../core/types'
import { newId } from '../../../core/util'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { IconButton, colorVar, cx } from '../ui'
import { MomentGuess, useMomentGuess } from './moment'
import { Paper, type PaperHandle } from './Paper'
import { dayInLine, useStepNews } from './tasks'

/** What a first day looks like: three lines, and what each becomes. */
const TRIES = ['# Exchange next autumn', '- read chapter 4 tomorrow', 'Bring the formula sheet #exam']

/**
 * A half-written thought waits where it was left. Changing screen takes the paper off the page and
 * closing the window takes it off the machine, so what is on it lives outside both until it is kept.
 */
const DRAFT = 'pace.draft.'
const readDraft = (where: string): string => {
  try {
    return localStorage.getItem(DRAFT + where) ?? ''
  } catch {
    return ''
  }
}
const holdDraft = (where: string, text: string): void => {
  try {
    text ? localStorage.setItem(DRAFT + where, text) : localStorage.removeItem(DRAFT + where)
  } catch {
    // No store, no waiting draft. Nothing else about the paper changes.
  }
}

interface Props {
  /** The pile that is open: what is written goes there unless the words say otherwise. */
  subject?: Subject
  topic?: string
  /** A lecture on right now. A note written in it belongs to that class. */
  lecture?: Lecture
  /** The pages a line may be about. Left out, nothing is guessed. */
  pages?: Page[]
  /** Goes up by one each time a new page is asked for from elsewhere. */
  newPage?: number
  autoFocus?: boolean
  /** Beside a class, where the paper is one panel among several and must not shout. */
  small?: boolean
  onKept(id: ID): void
  onOpen(id: ID): void
}

export function NewNote({ subject, topic, lecture, pages = [], newPage = 0, autoFocus, small, onKept, onOpen }: Props) {
  const { doc, tz, today, dispatch } = useStore()
  const stepNews = useStepNews()
  // Beside a class the paper is that class's own; on the desk there is one.
  const where = small ? `class.${subject?.id ?? ''}` : 'desk'
  const [text, setTextNow] = useState(() => readDraft(where))
  const setText = (v: string) => {
    setTextNow(v)
    holdDraft(where, v)
  }
  const [refused, setRefused] = useState(false)
  const [noPage, setNoPage] = useState(false)
  const paper = useRef<PaperHandle>(null)
  const words = useMemo(() => noteWords(doc.notes), [doc.notes])

  const read = readThought(text, 'note', doc.subjects, today)
  const guessed = read && !read.subjectId && !subject ? guessClass(read.text, doc.notes, words) : undefined
  const onLecture = read?.kind === 'note' && !read.subjectId && !subject && !guessed ? lecture?.subjectId : undefined
  const guess = useMomentGuess(read, read?.subjectId ?? subject?.id ?? guessed)
  const { moment, again } = guess
  // Waiting for a class's own event says which class it is about.
  const waited = moment && 'subjectId' in moment ? moment.subjectId : undefined
  const id = refused ? undefined : (read?.subjectId ?? subject?.id ?? guessed ?? waited ?? onLecture)
  const target = doc.subjects.find((s) => s.id === id && !s.archived)
  // The page is guessed from the words as the class is, and shown before anything is kept.
  const page = !noPage && read ? guessPage(read.text, pages) : undefined
  const has = !!text.trim()
  // A heading on the first line is all that makes a page, so the button only writes it.
  const isPage = pageName(text) !== undefined || /^\s*#{1,6}\s*$/.test(text)
  const makePage = (on: boolean) => {
    setText(has ? setPage(text, on) : on ? '# ' : '')
    paper.current?.focus()
  }
  useEffect(() => {
    if (newPage && !isPage) makePage(true)
    else if (newPage) paper.current?.focus()
  }, [newPage])

  const keep = (large = false) => {
    if (!read && !large) return paper.current?.focus()
    if (!read) return
    const noteId = newId()
    const whole = { ...read, text: large ? text.trim() : read.text, kind: (large ? 'note' : read.kind) as 'note' | 'todo' }
    const add = thoughtAction({ ...whole, text: topic && !hasTopic(whole.text, topic) ? `${whole.text} #${topic}` : whole.text, subjectId: target?.id, pageId: page?.note.id, waits: whole.kind === 'todo' ? moment : undefined }, noteId, Date.now())
    dispatch(add)
    if (add.type === 'todo/add') stepNews(add.todo)
    setText('')
    setRefused(false)
    setNoPage(false)
    again()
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
          setText(v)
          if (!v.trim()) {
            setRefused(false)
            setNoPage(false)
            again()
          }
        }}
        onSubmit={() => keep()}
        onLeave={() => (document.activeElement as HTMLElement | null)?.blur()}
      />
      <footer>
        <div className="new-read" aria-live="polite">
          {isPage && (
            <span>
              <Milestone size={15} />
              {t('Page')}
            </span>
          )}
          {read?.kind === 'todo' && has && (
            <span>
              <ListTodo size={15} />
              {read.dueOn ? t('To-do, {day}', { day: dayInLine(read.dueOn, today) }) : t('To-do')}
            </span>
          )}
          {has && <MomentGuess guess={guess} onDone={() => paper.current?.focus()} />}
          {target && (
            <span className="new-class">
              <ClassMark s={target} size={20} />
              <span>{onLecture && !has ? t('{name}, lecture until {time}', { name: fullName(target), time: fmtTime(lecture!.end, tz, doc.settings.hour12) }) : fullName(target)}</span>
              {has && !subject && (
                <IconButton
                  label={t('Not about {code}', { code: shortName(target) })}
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
          {page && has && (
            <span className="new-page">
              <Milestone size={15} />
              <span>{[page.name, madeOf(pages, tz, doc.settings.hour12).get(page.note.id)].filter(Boolean).join(', ')}</span>
              <IconButton
                label={t('Not about {name}', { name: page.name })}
                onClick={() => {
                  setNoPage(true)
                  paper.current?.focus()
                }}
              >
                <X size={13} />
              </IconButton>
            </span>
          )}
        </div>
        <div className="new-tools">
          <IconButton label={isPage ? t('Make it an ordinary note') : t('Make it a page')} active={isPage} onClick={() => makePage(!isPage)}>
            <Milestone size={16} />
          </IconButton>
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
            <button key={x} type="button" className="try" onClick={() => (setText(x), paper.current?.focus())}>
              {t(x)}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
