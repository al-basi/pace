// A small note. Click it to change it, leave it to save.

import { ListTodo, Pencil, Pin, PinOff, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { linkParts, noteParts } from '../../../core/notes'
import { dayKey, fmtDayShort } from '../../../core/time'
import type { Note } from '../../../core/types'
import { newId } from '../../../core/util'
import { t } from '../i18n'
import { api, useStore } from '../store'
import { IconButton, cx } from '../ui'
import { ClassSelect, ClassTag } from './tasks'

export function NoteText({ text }: { text: string }) {
  const { title, body } = noteParts(text)
  return (
    <>
      {title && <b>{title}</b>}
      <p>
        {linkParts(body).map(({ text: part, url }, i) =>
          url ? (
            <button key={i} type="button" className="link" title={url} onClick={(e) => (e.stopPropagation(), api.openExternal(url))}>
              {part}
            </button>
          ) : (
            part
          )
        )}
      </p>
    </>
  )
}

export function NoteCard({ note, showClass, open }: { note: Note; showClass?: boolean; open?: boolean }) {
  const { doc, tz, dispatch } = useStore()
  const [editing, setEditing] = useState(!!open)
  const card = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!open) return
    setEditing(true)
    card.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  const subject = doc.subjects.find((s) => s.id === note.subjectId)
  const remove = () => dispatch({ type: 'note/remove', id: note.id })

  if (editing)
    return (
      <article ref={card} className="note editing" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && document.hasFocus() && setEditing(false)}>
        <NoteField text={note.text} onCommit={(text) => (text.trim() ? dispatch({ type: 'note/update', id: note.id, patch: { text } }) : remove())} onClose={() => setEditing(false)} />
        <ClassSelect value={note.subjectId} onChange={(subjectId) => dispatch({ type: 'note/update', id: note.id, patch: { subjectId } })} />
      </article>
    )
  return (
    <article ref={card} className={cx('note', note.pinned && 'pinned')} title={note.createdAt ? fmtDayShort(dayKey(note.createdAt, tz)) : undefined}>
      <div className="note-text" onClick={() => !window.getSelection()?.toString() && setEditing(true)}>
        <NoteText text={note.text} />
      </div>
      {showClass && subject && <ClassTag s={subject} />}
      <div className="note-tools">
        <IconButton label={t('Edit')} onClick={() => setEditing(true)}>
          <Pencil size={14} />
        </IconButton>
        <IconButton label={note.pinned ? t('Unpin') : t('Pin to the top')} onClick={() => dispatch({ type: 'note/update', id: note.id, patch: { pinned: note.pinned ? undefined : true } })}>
          {note.pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </IconButton>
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

function NoteField({ text, onCommit, onClose }: { text: string; onCommit(v: string): void; onClose(): void }) {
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
  return (
    <textarea
      ref={field}
      value={draft}
      aria-label={t('Note')}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (save(), onClose())
        if (e.key === 'Escape') {
          e.stopPropagation()
          save()
          onClose()
        }
      }}
    />
  )
}
