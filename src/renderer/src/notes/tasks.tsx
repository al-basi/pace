// One line of a to-do list. Clicking its text opens it for editing: words, class, day, and time set aside.

import { takesTime } from '../../../core/freetime'
import { shortName, fullName } from '../../../core/subjects'
import { CalendarClock, CalendarPlus, FileUp, NotebookPen, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { findNotes } from '../../../core/desk'
import { saysMoment } from '../../../core/moments'
import { noteName, type Task } from '../../../core/notes'
import { dayOfTodo, isPage, madeOf, pagesOf, waitingSteps } from '../../../core/pages'
import { WEEKDAYS, dayKey, diffDays, fmtDayShort, fmtDuration, fmtTime, weekdayOf } from '../../../core/time'
import { timeFor } from '../../../core/todo-time'
import type { Deadline, ID, Note, Subject, Todo } from '../../../core/types'
import { defaultCalendarId, madeTodo, newEvent, useUi } from '../app-context'
import { ClassMark } from '../ClassMark'
import { DateField, MomentField } from '../fields'
import { t } from '../i18n'
import { usePlanner } from '../planning'
import { useStore } from '../store'
import { Check, IconButton, Menu, colorVar, cx, refocus } from '../ui'
import { useWaits } from './moment'

export function dayText(day: string, today: string): string {
  const days = diffDays(today, day)
  if (days === 0) return t('Today')
  if (days === 1) return t('Tomorrow')
  if (days === -1) return t('Yesterday')
  return days > 1 && days < 7 ? t(WEEKDAYS[weekdayOf(day)]) : fmtDayShort(day)
}

/** The same inside a line: "today", but "Friday" and "Tue 5 Jan". */
export const dayInLine = (day: string, today: string): string => (Math.abs(diffDays(today, day)) <= 1 ? dayText(day, today).toLowerCase() : dayText(day, today))

/** The class a note or to-do belongs to, or none. */
export function ClassSelect({ value, onChange }: { value?: string; onChange(id: string | undefined): void }) {
  const { doc } = useStore()
  const subjects = doc.subjects.filter((s) => !s.archived || s.id === value)
  if (!subjects.length) return null
  return (
    <select value={value ?? ''} aria-label={t('Class')} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">{t('No class')}</option>
      {subjects.map((s) => (
        <option key={s.id} value={s.id}>
          {fullName(s)}
        </option>
      ))}
    </select>
  )
}

export const ClassTag = ({ s, mark }: { s: Subject; mark?: boolean }) => (
  <span className={cx('class-tag', mark && 'mark')} style={colorVar(s.color)} title={fullName(s)}>
    <ClassMark s={s} size={16} plain />
    {!mark && <span>{shortName(s)}</span>}
  </span>
)

/** How many notes to choose from at once. More are found by their words. */
const OFFERED = 8

/** Chooses the page or note something goes with. Pages stand first, since that is where to-dos mostly go. */
export function NotePick({ value, notes, className, onPick }: { value?: Note; notes: Note[]; className?: string; onPick(note: Note | undefined): void }) {
  const { doc, now, tz } = useStore()
  const items = (words: string) => {
    const newest = (list: Note[]) => [...list].sort((a, b) => b.createdAt - a.createdAt)
    const found = words.trim() ? findNotes(words, notes, doc.subjects, now).map((f) => f.note) : [...newest(notes.filter(isPage)), ...newest(notes.filter((n) => !isPage(n)))]
    const shown = found.slice(0, OFFERED).map((note) => ({ note, name: noteName(note.text) }))
    const made = madeOf(shown, tz, doc.settings.hour12)
    return [
      ...(value && !words.trim() ? [{ label: t('No note'), onSelect: () => onPick(undefined) }] : []),
      ...shown.map(({ note: n, name }) => ({ label: [name, made.get(n.id)].filter(Boolean).join(', '), checked: n.id === value?.id, onSelect: () => onPick(n) }))
    ]
  }
  if (!notes.length) return null
  return (
    <Menu label={value ? t('Goes with {name}', { name: noteName(value.text) }) : t('Goes with a note')} find={t('Find a note')} items={items} className={cx('note-pick', className)} buttonClass="btn small">
      <NotebookPen size={14} />
      <span>{value ? noteName(value.text) : t('Note')}</span>
    </Menu>
  )
}

/**
 * Says where a step went. With no day it waits for the steps before it, so it is not in the list
 * it was just written or picked in, and that must not look like lost work. True when it does.
 */
export function useStepNews() {
  const { doc, today, tz, nextOf, toast } = useStore()
  return (todo: Todo): boolean => {
    const note = doc.notes.find((n) => n.id === todo.pageId)
    const todos = doc.todos.some((x) => x.id === todo.id) ? doc.todos.map((x) => (x.id === todo.id ? todo : x)) : [...doc.todos, todo]
    if (!note || !waitingSteps(todos, pagesOf(doc.notes), dayOfTodo(doc.events, today, tz, nextOf)).has(todo.id)) return false
    toast(t('It comes up after the other steps of {name}.', { name: noteName(note.text) }))
    return true
  }
}

/** Sets time aside for a to-do. */
function useFindTime() {
  const { doc, visible, tz, dispatch, toast } = useStore()
  return (todo: Todo) => {
    const calendarId = defaultCalendarId(doc)
    if (!calendarId) return toast(t('Add a calendar of your own first.'), { error: true })
    const now = Date.now()
    const at = timeFor(todo, { busy: visible.filter((o) => takesTime(o) && !(o.eventId && o.eventId === todo.eventId)), rules: doc.rules, tz, now, minutes: doc.settings.defaultEventMinutes })
    if (!at) return toast(todo.dueOn && todo.dueOn >= dayKey(now, tz) ? t('No free time left before it is due.') : t('No free time in the next two weeks.'), { error: true })
    dispatch({ type: 'todo/plan', id: todo.id, event: newEvent(calendarId, { ...at, ...(todo.subjectId ? { subjectId: todo.subjectId } : {}) }) })
  }
}

/** The focus goes somewhere else in the app, not to another window. */
export const leaves = (e: React.FocusEvent) => !e.currentTarget.contains(e.relatedTarget) && document.hasFocus()

interface RowProps {
  task: Task
  /** The list already says which class it is. */
  hideClass?: boolean
  /** Only the class's mark, with its name to hover: a code in the row costs a whole line. */
  markClass?: boolean
  /** The list already says which day it is. */
  hideDay?: boolean
  open?: boolean
}

export const TaskRow = ({ task, ...rest }: RowProps) => (task.kind === 'todo' ? <TodoRow todo={task.todo} subject={task.subject} day={task.day} about={task.about} {...rest} /> : <HandInRow task={task} {...rest} />)

function HandInRow({ task: { deadline: d, subject: s, day }, hideClass, markClass }: { task: Task & { kind: 'handIn' } } & Omit<RowProps, 'task'>) {
  const { doc, tz, today, dispatch } = useStore()
  const plan = usePlanner()
  const [editing, setEditing] = useState(false)
  const update = (patch: Partial<Pick<Deadline, 'title' | 'dueAt' | 'done'>>) => dispatch({ type: 'deadline/update', subjectId: s.id, id: d.id, patch })
  const time = fmtTime(d.dueAt, tz, doc.settings.hour12)
  const check = <Check small checked={!!d.done} onChange={(done) => update({ done })} label={d.done ? t('Mark {title} as not handed in', { title: d.title }) : t('Mark {title} as handed in', { title: d.title })} />
  const remove = (
    <IconButton label={t('Remove {name}', { name: d.title })} className="on-hover" onClick={() => dispatch({ type: 'deadline/remove', subjectId: s.id, id: d.id })}>
      <X size={14} />
    </IconButton>
  )
  if (editing)
    return (
      <li className="editing" onBlur={(e) => leaves(e) && setEditing(false)}>
        {check}
        <div className="task-edit">
          <TitleField title={d.title} label={t('Hand-in')} onCommit={(title) => update({ title })} onClose={() => setEditing(false)} />
          <div>
            <MomentField value={d.dueAt} onCommit={(dueAt) => dueAt && update({ dueAt })} defaultTime="23:59" label={t('Due')} />
          </div>
        </div>
        {remove}
      </li>
    )
  return (
    <li className={cx(d.done && 'done')}>
      {check}
      <button type="button" className="row-main" title={d.title} onClick={() => setEditing(true)}>
        <b>
          <FileUp size={14} aria-label={t('Hand-in')} />
          {d.title}
        </b>
      </button>
      {!hideClass && <ClassTag s={s} mark={markClass} />}
      {!d.done && (
        <span className={cx('todo-when', d.dueAt < Date.now() && 'late')} title={`${fmtDayShort(day)}, ${time}`}>
          {day === today ? time : dayText(day, today)}
        </span>
      )}
      {d.dueAt > Date.now() && (
        <Menu className="on-hover" label={t('Set time aside for {title}', { title: d.title })} items={[60, 120, 240, 480].map((min) => ({ label: t('{time} of work', { time: fmtDuration(min) }), onSelect: () => plan.handIn(s, d, min) }))}>
          <CalendarPlus size={15} />
        </Menu>
      )}
      {remove}
    </li>
  )
}

function TodoRow({ todo, subject, day, about, hideClass, markClass, hideDay, open }: { todo: Todo; subject?: Subject; day?: string; about?: { id: ID; name: string } } & Omit<RowProps, 'task'>) {
  const { doc, tz, today, dispatch } = useStore()
  const ui = useUi()
  const findTime = useFindTime()
  const stepNews = useStepNews()
  const waitsFor = useWaits()
  const [editing, setEditing] = useState(!!open)
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (!open) return
    setEditing(true)
    row.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  // Open, a row is taller than it was, and the last one would open under the edge of the list.
  useEffect(() => {
    if (editing) row.current?.scrollIntoView({ block: 'nearest' })
  }, [editing])
  const event = doc.events.find((e) => e.id === todo.eventId)
  const waits = todo.dueOn || todo.doneAt ? undefined : waitsFor(todo.waits)
  // Time that has gone by unused is no plan any more, and new time can be found.
  const planned = event && !event.allDay && (todo.doneAt || event.end > Date.now()) ? event : null
  const update = (patch: Partial<Pick<Todo, 'title' | 'subjectId' | 'dueOn' | 'waits' | 'pageId'>>) => dispatch({ type: 'todo/update', id: todo.id, patch })
  const goWith = (note?: Note) => {
    update({ pageId: note?.id })
    if (stepNews({ ...todo, pageId: note?.id })) refocus(row.current?.closest('ul') ?? null)
  }
  const check = <Check small checked={!!todo.doneAt} onChange={(done) => dispatch({ type: 'todo/done', id: todo.id, done, at: Date.now() })} />
  const remove = (
    <IconButton label={t('Remove {name}', { name: todo.title })} className="on-hover" onClick={() => dispatch({ type: 'todo/remove', id: todo.id })}>
      <X size={14} />
    </IconButton>
  )

  if (editing)
    return (
      <li ref={row} className="editing" onBlur={(e) => leaves(e) && setEditing(false)}>
        {check}
        <div className="task-edit">
          <TitleField title={todo.title} label={t('To-do')} onCommit={(title) => update({ title })} onClose={() => setEditing(false)} />
          <div>
            <ClassSelect value={todo.subjectId} onChange={(subjectId) => update({ subjectId })} />
            <DateField value={todo.dueOn ?? ''} clearable onCommit={(v) => update({ dueOn: v || undefined })} aria-label={t('Due')} />
            <NotePick value={doc.notes.find((n) => n.id === todo.pageId)} notes={doc.notes} onPick={goWith} />
            {waits && (
              <button type="button" className="btn small" onClick={() => update({ waits: undefined })}>
                <X size={14} />
                {waits.name}
              </button>
            )}
            {planned?.linkedLectureKeys?.length ? null : planned ? (
              <button type="button" className="btn small" onClick={() => dispatch(madeTodo({ eventId: planned.id }, todo.dueOn ?? dayKey(planned.start, tz)))}>
                <X size={14} />
                {plannedText(planned.start, today, tz, doc.settings.hour12)}
              </button>
            ) : (
              <button type="button" className="btn small" onClick={() => (findTime(todo), setEditing(false))}>
                {t('Find time')}
              </button>
            )}
          </div>
        </div>
        {remove}
      </li>
    )
  return (
    <li ref={row} className={cx(!!todo.doneAt && 'done')}>
      {check}
      <div className="row-main">
        <button type="button" className="row-title" title={todo.title} onClick={() => setEditing(true)}>
          <b>{todo.title}</b>
        </button>
        {/* It says which page or note it goes with, and that name is the way there. */}
        {about && (
          <button type="button" className="row-page" title={t('Open {name}', { name: about.name })} onClick={() => ui.openNotes(about.id)}>
            {about.name}
          </button>
        )}
        {/* One that waits for an event says which, unless its own words do, or nobody knows why it stands there. */}
        {waits && (waits.gone || !saysMoment(todo.title, waits.name)) && (
          <span className="row-page row-waits">
            <CalendarClock size={12} />
            {waits.gone ? t('{name}, none ahead', { name: waits.name }) : waits.name}
          </span>
        )}
      </div>
      {!hideClass && subject && <ClassTag s={subject} mark={markClass} />}
      {planned ? (
        <button type="button" className="todo-when" title={t('Time set aside')} onClick={(e) => ui.openEvent(`l:${planned.id}`, e.currentTarget.getBoundingClientRect())}>
          {plannedText(planned.start, today, tz, doc.settings.hour12)}
        </button>
      ) : (
        <>
          {!hideDay && day && !todo.doneAt && <span className={cx('todo-when', day < today && 'late')}>{dayText(day, today)}</span>}
          {!todo.doneAt && !planned && (
            <IconButton label={t('Find time for {title}', { title: todo.title })} className="on-hover" onClick={() => findTime(todo)}>
              <CalendarPlus size={15} />
            </IconButton>
          )}
        </>
      )}
      {remove}
    </li>
  )
}

function plannedText(at: number, today: string, tz: string, hour12: boolean): string {
  const day = dayKey(at, tz)
  const time = fmtTime(at, tz, hour12)
  const days = diffDays(today, day)
  return days === 0 ? time : days === 1 ? t('Tomorrow {time}', { time }) : fmtDayShort(day)
}

/** Saves on Enter and on leaving. Esc puts the old words back. */
export function TitleField({ title, label, onCommit, onClose }: { title: string; label: string; onCommit(v: string): void; onClose(): void }) {
  const [text, setText] = useState(title)
  const save = () => {
    if (text.trim() && text.trim() !== title) onCommit(text.trim())
  }
  return (
    <input
      autoFocus
      className="row-edit"
      value={text}
      aria-label={label}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (save(), onClose())
        if (e.key === 'Escape') {
          e.stopPropagation()
          setText(title)
          onClose()
        }
      }}
    />
  )
}
