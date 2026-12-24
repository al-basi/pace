// One note on a large sheet, with everything about it down the side: its class, the page it
// belongs to, the lecture it was written in, the days it can come back, and what goes with it.
//
// A note whose first line is a heading is a page. Then the side holds its steps instead of the
// notes that go with it, and what has been written about it stands under its own text.

import { fullName } from '../../../core/subjects'
import { ArrowLeft, CalendarDays, ChevronDown, ChevronUp, Check as Tick, List, ListChecks, Link2, ListTodo, Milestone, Pin, PinOff, Plus, Presentation, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { lectureOf, relatedNotes, withEarlier, type Words as NoteWords } from '../../../core/desk'
import { backDays, looseTodos, noteParts, readThought, thoughtAction, type BackOn } from '../../../core/notes'
import { aboutPage, dayOfTodo, madeOf, pageName, pagesOf, setPage, stepsOf, type DayOf, type Page } from '../../../core/pages'
import { bareLine } from '../../../core/paper'
import { dayKey, diffDays, fmtDayShort, fmtTime } from '../../../core/time'
import type { Action } from '../../../core/reducer'
import type { ID, Note, Todo } from '../../../core/types'
import { newId } from '../../../core/util'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { IconButton, Menu, colorVar, cx, useEscape } from '../ui'
import { Paper, type PaperHandle } from './Paper'
import { TaskRow, dayInLine, dayText } from './tasks'

const BACK: Record<BackOn, string> = { tomorrow: 'Tomorrow', week: 'In a week', exam: 'Before the exam' }

export interface SheetProps {
  note: Note
  /** Where the back button goes, and what it is called. */
  back: { label: string; go(): void }
  /** The notes the arrows step through, in the order they lie on the desk. */
  order: ID[]
  /** Folded words to light up. */
  lit?: string[]
  words: NoteWords
  lectures: Map<ID, string>
  /** Where the note lay, for the short motion out of it. */
  from?: DOMRect
  onOpen(id: ID, from?: DOMRect): void
  onClose(): void
  onTopic(topic: string): void
}

export function Sheet({ note, back, order, lit, words, lectures, from, onOpen, onClose, onTopic }: SheetProps) {
  const { doc, all, tz, today, dispatch, nextOf } = useStore()
  const box = useRef<HTMLDivElement>(null)
  const paper = useRef<PaperHandle>(null)
  const [draft, setDraft] = useState(note.text)

  // A whole sitting is one step of undo, and nothing typed is lost: not when the sheet is
  // left, not when the window closes, and not in a crash, so it is written down as it is
  // written. `sitting` ties all of it into that one step.
  const sitting = useRef(newId())
  const latest = useRef({ draft, note })
  latest.current = { draft, note }
  // The text of the note as this sheet last saw it saved. Anything else came from outside.
  const saved = useRef(note.text)
  const gone = useRef(false)
  const save = useRef(() => {})
  save.current = () => {
    const { draft: text, note: n } = latest.current
    if (gone.current || text === saved.current) return
    saved.current = text
    // Left with nothing on it, the note goes. That is one undoable step of its own.
    if (!text.trim()) return dispatch({ type: 'note/remove', id: n.id })
    dispatch({ type: 'note/update', id: n.id, patch: { text }, sitting: sitting.current })
  }
  // Leaving the sheet finishes the name as surely as leaving the line does.
  const settled = useRef((_text: string) => {})
  useEffect(() => {
    const now = () => (settled.current(latest.current.draft), save.current())
    window.addEventListener('beforeunload', now)
    return () => {
      window.removeEventListener('beforeunload', now)
      now()
    }
  }, [])
  // A pause in the writing is when it is worth saving: a key press never waits for it.
  useEffect(() => {
    if (draft === saved.current) return
    // Cleared to be written again, a note waits: only leaving it empty takes it away.
    const timer = window.setTimeout(() => latest.current.draft.trim() && save.current(), 1200)
    return () => window.clearTimeout(timer)
  }, [draft])
  // A page renamed takes its links with it, but only once the name is finished: the caret has
  // left that line, or the paper has lost the keyboard. Never while a letter is being typed,
  // so no half-written name is ever put in another note. It goes with the sitting, so one
  // press of undo brings both the old name and the links that said it back.
  const named = useRef(pageName(note.text))
  useEffect(() => {
    named.current = pageName(note.text)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id])
  const settle = (text: string) => {
    const name = pageName(text)
    // Cleared to be written again, it still has the name the links say.
    if (name === undefined) return
    const was = named.current
    named.current = name
    if (was === undefined || was === name || gone.current) return
    saved.current = text
    dispatch({ type: 'note/update', id: latest.current.note.id, patch: { text }, sitting: sitting.current, renamedFrom: was })
  }
  settled.current = settle
  // The note changed somewhere else: the assistant, an undo, another window. Words waiting
  // to be saved here are not thrown away for it.
  useEffect(() => {
    if (note.text === saved.current) return
    if (latest.current.draft === saved.current) {
      setDraft(note.text)
      named.current = pageName(note.text) ?? named.current
    }
    saved.current = note.text
  }, [note.text])

  // The sheet grows out of the card it was opened from.
  useLayoutEffect(() => {
    if (!from || !box.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const p = box.current.getBoundingClientRect()
    const cut = `inset(${Math.max(0, from.top - p.top)}px ${Math.max(0, p.right - from.right)}px ${Math.max(0, p.bottom - from.bottom)}px ${Math.max(0, from.left - p.left)}px round 12px)`
    const round = getComputedStyle(box.current).borderRadius
    box.current.animate([{ clipPath: cut }, { clipPath: `inset(0 round ${round})` }], { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id])
  // A plan is opened to see where it stands, so it opens at its name and not at its last line.
  useEffect(() => paper.current?.focus('end', pageName(note.text) !== undefined), [note.id])

  const at = order.indexOf(note.id)
  const step = (d: -1 | 1) => order[at + d] && onOpen(order[at + d])
  // Esc closes the sheet, but only when the sheet is the top thing open: a menu, Ctrl+K or
  // a dialog over it has the first say, which is what the stack in `useEscape` is for.
  useEscape(onClose)
  const latestStep = useRef(step)
  latestStep.current = step
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
      e.preventDefault()
      e.stopPropagation()
      latestStep.current(e.key === 'ArrowDown' ? 1 : -1)
    }
    window.addEventListener('keydown', on, true)
    return () => window.removeEventListener('keydown', on, true)
  }, [])

  const subject = doc.subjects.find((s) => s.id === note.subjectId)
  const exam = subject?.examAt ? dayKey(subject.examAt, tz) : undefined
  const left = exam ? diffDays(today, exam) : -1
  // Neither of these changes while a letter is typed, and both read every note: worked out
  // again on each key press they would be most of what a key press costs.
  const lecture = useMemo(() => lectureOf(note, withEarlier(all, doc.subjects)), [note, all, doc.subjects])
  const related = useMemo(() => relatedNotes(note, doc.notes, words, lectures), [note, doc.notes, words, lectures])
  const update = (patch: Partial<Pick<Note, 'subjectId' | 'pinned' | 'showOn' | 'pageId'>>) => dispatch({ type: 'note/update', id: note.id, patch })

  // The heading is read from what is on the sheet, so the page takes shape as "# " is typed.
  const name = pageName(draft)
  const page: Page | undefined = name === undefined ? undefined : { note, name }
  const dayOf = useMemo(() => dayOfTodo(doc.events, today, tz, nextOf), [doc.events, today, tz, nextOf])
  const steps = useMemo(() => stepsOf(note.id, doc.todos, dayOf), [note.id, doc.todos, dayOf])
  // Every other page, for a note to belong to. A page never belongs to itself.
  const others = useMemo(() => pagesOf(doc.notes).filter((p) => p.note.id !== note.id), [doc.notes, note.id])
  const belongs = others.find((p) => p.note.id === note.pageId)
  const made = useMemo(() => madeOf(others, tz, doc.settings.hour12), [others, tz, doc.settings.hour12])
  const called = (p: Page) => [p.name, made.get(p.note.id)].filter(Boolean).join(', ')
  const about = useMemo(() => (name === undefined ? [] : aboutPage({ note, name }, doc.notes)), [name, note, doc.notes])
  /** Leaves the sheet for good. The last words are saved first, so that undo brings them back too. */
  const leaveFor = (action: Action) => {
    if (draft.trim()) save.current()
    gone.current = true
    onClose()
    dispatch(action)
  }
  const isBack = !!note.showOn && note.showOn <= today

  return (
    <div className="sheet" ref={box} style={subject ? colorVar(subject.color) : undefined} role="dialog" aria-label={noteParts(note.text).title || t('Note')}>
      <div className="sheet-main">
        <div className="sheet-top">
          <button type="button" className="btn small" onClick={back.go}>
            <ArrowLeft size={14} />
            {back.label}
          </button>
          {order.length > 1 && (
            <>
              <IconButton label={t('The one before (Alt+Up)')} onClick={() => step(-1)} className={cx(at <= 0 && 'off')}>
                <ChevronUp size={16} />
              </IconButton>
              <IconButton label={t('The next one (Alt+Down)')} onClick={() => step(1)} className={cx(at >= order.length - 1 && 'off')}>
                <ChevronDown size={16} />
              </IconButton>
            </>
          )}
          <div className="sheet-acts">
            <IconButton label={t('Boxes to tick')} onClick={() => paper.current?.toggle('tick')}>
              <ListChecks size={16} />
            </IconButton>
            <IconButton label={t('List')} onClick={() => paper.current?.toggle('list')}>
              <List size={16} />
            </IconButton>
            <i />
            <IconButton
              label={page ? t('Make it an ordinary note') : t('Make it a page')}
              active={!!page}
              onClick={() => {
                setDraft(setPage(draft, !page))
                paper.current?.focus('end')
              }}
            >
              <Milestone size={16} />
            </IconButton>
            <IconButton label={note.pinned ? t('Unpin') : t('Pin to the top')} active={note.pinned} onClick={() => update({ pinned: note.pinned ? undefined : true })}>
              {note.pinned ? <PinOff size={16} /> : <Pin size={16} />}
            </IconButton>
            <IconButton
              label={t('Make it a to-do')}
              onClick={() => {
                leaveFor({ type: 'note/toTodo', id: note.id, todo: { id: newId(), title: draft.trim().replace(/\s*\n\s*/g, ', '), createdAt: Date.now(), ...(note.subjectId ? { subjectId: note.subjectId } : {}), ...(note.pageId ? { pageId: note.pageId } : {}) } })
              }}
            >
              <ListTodo size={16} />
            </IconButton>
            <IconButton
              label={t('Delete')}
              onClick={() => {
                leaveFor({ type: 'note/remove', id: note.id })
              }}
            >
              <Trash2 size={16} />
            </IconButton>
          </div>
        </div>
        <div className="sheet-scroll" onMouseDown={(e) => e.target === e.currentTarget && paper.current?.focus('end')}>
          <Paper ref={paper} titled text={draft} lit={lit} label={t('Note')} placeholder={t('Write')} onChange={setDraft} onLeave={onClose} onTopic={onTopic} onSettle={settle} />
          {page && <Written page={page} notes={about} onOpen={onOpen} />}
        </div>
      </div>

      <aside className="beside">
        {page && <Steps note={note} isPage steps={steps} dayOf={dayOf} />}
        <Menu
          label={t('Class')}
          buttonClass="beside-class"
          items={[
            ...doc.subjects
              .filter((s) => !s.archived)
              .map((s) => ({ label: fullName(s), checked: s.id === note.subjectId, onSelect: () => update({ subjectId: s.id }) })),
            { label: t('No class'), checked: !subject, onSelect: () => update({ subjectId: undefined }) }
          ]}
        >
          {subject ? <ClassMark s={subject} size={26} /> : <span className="class-mark loose" />}
          <span className="beside-who">
            <b>{subject ? fullName(subject) : t('No class')}</b>
            {left >= 0 && <small>{t('Exam in {n} days', { n: left })}</small>}
          </span>
          <ChevronDown size={14} />
        </Menu>
        {/* A page does not belong to a page: what is written about it stands under its own text. */}
        {!page && others.length > 0 && (
          <Menu
            label={t('Belongs to')}
            className="beside-tied"
            buttonClass="beside-tie"
            items={[
              ...others.map((p) => ({ label: called(p), checked: p.note.id === note.pageId, onSelect: () => update({ pageId: p.note.id }) })),
              { label: t('No page'), checked: !belongs, onSelect: () => update({ pageId: undefined }) }
            ]}
          >
            <Milestone size={15} />
            <span title={t('Belongs to')}>{belongs ? called(belongs) : t('No page')}</span>
            <ChevronDown size={14} />
          </Menu>
        )}
        <p className="beside-from">
          {lecture ? <Presentation size={15} /> : <CalendarDays size={15} />}
          <span>
            {lecture
              ? t('Lecture {n}, {day}', { n: lecture.number, day: dayInLine(dayKey(lecture.start, tz), today) })
              : `${dayText(dayKey(note.createdAt, tz), today)} ${fmtTime(note.createdAt, tz, doc.settings.hour12)}`}
          </span>
        </p>
        {!page && <Steps note={note} steps={steps} dayOf={dayOf} />}
        <div className="beside-back">
          <h2>{t('Bring it back')}</h2>
          <div>
            {backDays(today, exam).map(({ id, day }) => (
              <button key={id} type="button" className={cx('btn small', note.showOn === day && 'on')} aria-pressed={note.showOn === day} title={fmtDayShort(day)} onClick={() => update({ showOn: note.showOn === day ? undefined : day })}>
                {t(BACK[id])}
              </button>
            ))}
            {isBack && (
              <button type="button" className="btn small on" onClick={() => update({ showOn: undefined })}>
                <Tick size={14} />
                {t('Seen')}
              </button>
            )}
          </div>
        </div>
        {/* On a page, what is written about it stands under its text: the same notes twice would only be noise. */}
        {!page && related.length > 0 && (
          <div className="beside-goes">
            <h2>{t('Goes with this')}</h2>
            {related.map(({ note: n, why }) => {
              const s = doc.subjects.find((x) => x.id === n.subjectId)
              return (
                <button key={n.id} type="button" className="goes" onClick={() => onOpen(n.id)}>
                  {s ? <ClassMark s={s} size={16} plain /> : <span className="class-mark loose" />}
                  <b>{noteParts(n.text).title || bareLine(n.text.split('\n')[0])}</b>
                  <small>{why}</small>
                </button>
              )
            })}
          </div>
        )}
      </aside>
    </div>
  )
}

/**
 * The steps of a page, beside its text: with a day first, then as they were added, and the
 * finished ones folded at the foot. They are ordinary to-dos, so a step can be dragged into
 * the calendar, given a class or ticked anywhere else in the app. An ordinary note has to-dos
 * the same way. One that exists already is offered while its words are typed.
 */
function Steps({ note, isPage, steps, dayOf }: { note: Note; isPage?: boolean; steps: Todo[]; dayOf: DayOf }) {
  const { doc, today, dispatch } = useStore()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const done = steps.filter((x) => x.doneAt)
  const left = steps.filter((x) => !x.doneAt)
  const read = readThought(text, 'todo', doc.subjects, today)
  const add = () => {
    if (!read) return
    dispatch(thoughtAction({ ...read, pageId: note.id }, newId(), Date.now()))
    setText('')
  }
  const field = useRef<HTMLInputElement>(null)
  const same = looseTodos(text, doc.todos, doc.notes)
  const row = (x: Todo) => <TaskRow key={x.id} task={{ kind: 'todo', id: x.id, todo: x, subject: doc.subjects.find((s) => s.id === x.subjectId), ...(dayOf(x) ? { day: dayOf(x) } : {}) }} markClass />
  return (
    <div className="beside-steps">
      <h2>{isPage ? t('Steps') : t('To-dos')}</h2>
      <ul className="task-group">
        {left.map(row)}
        {open && done.map(row)}
      </ul>
      {done.length > 0 && (
        <button type="button" className="beside-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {t('{n} done', { n: done.length })}
        </button>
      )}
      <label className="desk-adder">
        <Plus size={16} />
        <input
          ref={field}
          type="text"
          value={text}
          aria-label={isPage ? t('New step') : t('New to-do')}
          placeholder={isPage ? t('A step, and a day if it has one') : t('Add a to-do')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
        />
        {read?.dueOn && <span className="desk-adder-read">{dayText(read.dueOn, today)}</span>}
      </label>
      {same.map((x) => (
        <button key={x.id} type="button" className="beside-same" title={t('Use the to-do you have')} onClick={() => (dispatch({ type: 'todo/update', id: x.id, patch: { pageId: note.id } }), setText(''), field.current?.focus())}>
          <Link2 size={16} />
          <span>{x.title}</span>
        </button>
      ))}
    </div>
  )
}

/** What has been written about a page, under its text: one line each, and a line to write one more. */
function Written({ page, notes, onOpen }: { page: Page; notes: Note[]; onOpen(id: ID): void }) {
  const { doc, tz, today, dispatch } = useStore()
  const [text, setText] = useState('')
  const read = readThought(text, 'note', doc.subjects, today)
  const add = () => {
    if (!read) return
    dispatch(thoughtAction({ ...read, pageId: page.note.id }, newId(), Date.now()))
    setText('')
  }
  return (
    <section className="sheet-about" aria-label={t('Written about it')}>
      {notes.length > 0 && (
        <h2>
          {t('Written about it')}
          <i>{notes.length}</i>
        </h2>
      )}
      <div className="desk-lines">
        {notes.map((n) => {
          const s = doc.subjects.find((x) => x.id === n.subjectId && !x.archived)
          return (
            <button key={n.id} type="button" className="desk-line" onClick={() => onOpen(n.id)}>
              {s ? <ClassMark s={s} size={16} plain /> : <span className="class-mark loose" />}
              <b>{noteParts(n.text).title || bareLine(n.text.split('\n')[0])}</b>
              <span>{dayText(dayKey(n.createdAt, tz), today)}</span>
            </button>
          )
        })}
      </div>
      <label className="desk-adder">
        <Plus size={16} />
        <input
          type="text"
          value={text}
          aria-label={t('Write about {name}', { name: page.name })}
          placeholder={t('Write about it')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
        />
      </label>
    </section>
  )
}
