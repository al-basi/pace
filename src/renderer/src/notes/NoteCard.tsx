// A small note. Click it to change it, leave it to save.

import { CalendarClock, Check as Tick, ListChecks, ListTodo, Pencil, Pin, PinOff, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { backDays, linkParts, nextLine, noteLines, noteParts, tickLine, toggleBoxes, type BackOn } from '../../../core/notes'
import { dayKey, fmtDayShort } from '../../../core/time'
import type { Note } from '../../../core/types'
import { newId } from '../../../core/util'
import { t } from '../i18n'
import { api, useStore } from '../store'
import { Check, IconButton, Menu, cx } from '../ui'
import { ClassSelect, ClassTag, dayText, leaves } from './tasks'

const BACK: Record<BackOn, string> = { tomorrow: 'Tomorrow', week: 'In a week', exam: 'Before the exam' }

function Words({ text, onTopic }: { text: string; onTopic?(topic: string): void }) {
  return linkParts(text).map(({ text: part, url, topic }, i) =>
    url ? (
      <button key={i} type="button" className="link" title={url} onClick={(e) => (e.stopPropagation(), api.openExternal(url))}>
        {part}
      </button>
    ) : topic && onTopic ? (
      <button key={i} type="button" className="topic" onClick={(e) => (e.stopPropagation(), onTopic(topic))}>
        {part}
      </button>
    ) : (
      part
    )
  )
}

function NoteText({ note, onTopic }: { note: Note; onTopic?(topic: string): void }) {
  const { dispatch } = useStore()
  const { title, body, from } = noteParts(note.text)
  return (
    <>
      {title && (
        <b>
          <Words text={title} onTopic={onTopic} />
        </b>
      )}
      <div className="note-body">
        {noteLines(body).map((l, i) =>
          l.ticked === undefined ? (
            // An empty line keeps its height.
            <div key={i}>{l.text ? <Words text={l.text} onTopic={onTopic} /> : '\u00a0'}</div>
          ) : (
            <div key={i} className={cx('tick', l.ticked && 'done')}>
              <Check small checked={l.ticked} label={l.text} onChange={(on) => dispatch({ type: 'note/update', id: note.id, patch: { text: tickLine(note.text, from + i, on) } })} />
              <span>
                <Words text={l.text} onTopic={onTopic} />
              </span>
            </div>
          )
        )}
      </div>
    </>
  )
}

interface CardProps {
  note: Note
  showClass?: boolean
  open?: boolean
  /** Shows everything about a topic. Without it a topic is only a word. */
  onTopic?(topic: string): void
}

export function NoteCard({ note, showClass, open, onTopic }: CardProps) {
  const { doc, tz, today, dispatch } = useStore()
  const [editing, setEditing] = useState(!!open)
  const card = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!open) return
    setEditing(true)
    card.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  const subject = doc.subjects.find((s) => s.id === note.subjectId)
  const remove = () => dispatch({ type: 'note/remove', id: note.id })
  const bringBack = (showOn?: string) => dispatch({ type: 'note/update', id: note.id, patch: { showOn } })
  const isBack = !!note.showOn && note.showOn <= today
  const exam = subject?.examAt && dayKey(subject.examAt, tz)

  if (editing)
    return (
      <article ref={card} className="note editing" onBlur={(e) => leaves(e) && setEditing(false)}>
        <NoteField text={note.text} onCommit={(text) => (text.trim() ? dispatch({ type: 'note/update', id: note.id, patch: { text } }) : remove())} onClose={() => setEditing(false)}>
          <ClassSelect value={note.subjectId} onChange={(subjectId) => dispatch({ type: 'note/update', id: note.id, patch: { subjectId } })} />
        </NoteField>
      </article>
    )
  return (
    <article ref={card} className={cx('note', note.pinned && 'pinned')} title={note.createdAt ? fmtDayShort(dayKey(note.createdAt, tz)) : undefined}>
      <div className="note-text" onClick={() => !window.getSelection()?.toString() && setEditing(true)}>
        <NoteText note={note} onTopic={onTopic} />
      </div>
      {((showClass && subject) || note.showOn) && (
        <div className="note-foot">
          {showClass && subject && <ClassTag s={subject} />}
          {isBack ? (
            <button type="button" className="btn small" onClick={() => bringBack()}>
              <Tick size={14} />
              {t('Seen')}
            </button>
          ) : (
            note.showOn && (
              <span title={t('Comes back {day}', { day: dayText(note.showOn, today) })}>
                <CalendarClock size={14} />
                {dayText(note.showOn, today)}
              </span>
            )
          )}
        </div>
      )}
      <div className="note-tools">
        <IconButton label={t('Edit')} onClick={() => setEditing(true)}>
          <Pencil size={14} />
        </IconButton>
        <IconButton label={note.pinned ? t('Unpin') : t('Pin to the top')} onClick={() => dispatch({ type: 'note/update', id: note.id, patch: { pinned: note.pinned ? undefined : true } })}>
          {note.pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </IconButton>
        <Menu
          label={t('Bring it back')}
          items={[
            ...backDays(today, exam || undefined).map(({ id, day }) => ({ label: `${t(BACK[id])}${id === 'tomorrow' ? '' : `, ${fmtDayShort(day)}`}`, checked: note.showOn === day, onSelect: () => bringBack(day) })),
            ...(note.showOn && !isBack ? [{ label: t('Don\u2019t bring it back'), onSelect: () => bringBack() }] : [])
          ]}
        >
          <CalendarClock size={14} />
        </Menu>
        <IconButton
          label={t('Make it a to-do')}
          onClick={() => dispatch({ type: 'note/toTodo', id: note.id, todo: { id: newId(), title: note.text.trim().replace(/\s*\n\s*/g, ', '), createdAt: Date.now(), ...(note.subjectId ? { subjectId: note.subjectId } : {}) } })}
        >
          <ListTodo size={14} />
        </IconButton>
        <IconButton label={t('Delete')} onClick={remove}>
          <X size={14} />
        </IconButton>
      </div>
    </article>
  )
}

function NoteField({ text, onCommit, onClose, children }: { text: string; onCommit(v: string): void; onClose(): void; children: ReactNode }) {
  const [draft, setDraft] = useState(text)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    field.current!.focus()
    field.current!.setSelectionRange(text.length, text.length)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Leaving the screen by its shortcut takes the field away without a blur.
  const latest = useRef({ draft, text, onCommit })
  latest.current = { draft, text, onCommit }
  const save = () => {
    const { draft: next, text: was } = latest.current
    if (next === was) return
    latest.current.text = next
    latest.current.onCommit(next)
  }
  useEffect(() => save, [])
  // After a change made for the user, the caret stands where they go on writing.
  const caret = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (caret.current !== null) field.current!.setSelectionRange(caret.current, caret.current)
    caret.current = null
  }, [draft])
  const put = (next: { text: string; caret: number }) => {
    caret.current = next.caret
    setDraft(next.text)
  }
  return (
    <>
      <textarea
        ref={field}
        value={draft}
        aria-label={t('Note')}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (save(), onClose())
          else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            const { selectionStart: at, selectionEnd } = e.currentTarget
            const next = at === selectionEnd ? nextLine(draft, at) : null
            if (!next) return
            e.preventDefault()
            put(next)
          }
          if (e.key === 'Escape') {
            e.stopPropagation()
            save()
            onClose()
          }
        }}
      />
      <div className="note-foot">
        {children}
        <IconButton
          label={t('Tick boxes')}
          onClick={() => {
            const { selectionStart, selectionEnd } = field.current!
            field.current!.focus()
            put(toggleBoxes(draft, selectionStart, selectionEnd))
          }}
        >
          <ListChecks size={16} />
        </IconButton>
      </div>
    </>
  )
}
