// One note as it lies on the desk. The lead note is large, the rest are medium.
// Pressing it opens the sheet; the keys P, T and Delete do the three things worth doing here.

import { CalendarClock, Check as Tick, ListTodo, Pin, PinOff, Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { fold, type DeskWhy } from '../../../core/desk'
import { noteLines, noteParts } from '../../../core/notes'
import { dayKey } from '../../../core/time'
import type { Note } from '../../../core/types'
import { newId } from '../../../core/util'
import { useUi, type Back } from '../app-context'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { Check, IconButton, colorVar, cx } from '../ui'
import { dayText } from './tasks'
import { Words } from './words'

const WHY: Record<DeskWhy, string> = { back: 'Back today', lecture: 'Last lecture' }

export interface CardActions {
  open(note: Note, from: DOMRect): void
  pin(note: Note): void
  toTodo(note: Note): void
  remove(note: Note): void
  seen(note: Note): void
  /** Without it a #topic is only a word: nowhere but the desk can show everything about one. */
  topic?(topic: string): void
}

/** What a note card does away from the desk. Opening one takes you there, and `back` brings you home. */
export function useCardActions(back: Back): CardActions {
  const { dispatch } = useStore()
  const ui = useUi()
  const update = (note: Note, patch: Partial<Note>) => dispatch({ type: 'note/update', id: note.id, patch })
  return {
    open: (note) => ui.openNotes(note.id, back),
    pin: (note) => update(note, { pinned: note.pinned ? undefined : true }),
    seen: (note) => update(note, { showOn: undefined }),
    remove: (note) => dispatch({ type: 'note/remove', id: note.id }),
    toTodo: (note) => dispatch({ type: 'note/toTodo', id: note.id, todo: { id: newId(), title: note.text.trim().replace(/\s*\n\s*/g, ', '), createdAt: Date.now(), ...(note.subjectId ? { subjectId: note.subjectId } : {}) } })
  }
}

interface CardProps {
  note: Note
  size: 'L' | 'M'
  why?: DeskWhy
  /** Folded words to light up, when something was looked for. */
  lit?: Set<string>
  act: CardActions
}

export function DeskCard({ note, size, why, lit, act }: CardProps) {
  const { doc, tz, today, dispatch } = useStore()
  const card = useRef<HTMLElement>(null)
  const subject = doc.subjects.find((s) => s.id === note.subjectId && !s.archived)
  const { title, body, from } = noteParts(note.text)
  const lines = noteLines(body)
  // When something was looked for, the line that has it comes first.
  const skip = lit?.size ? lines.findIndex((l) => l.text.split(/[^\p{L}\p{N}]+/u).some((w) => lit.has(fold(w)))) : -1
  const shown = skip > (size === 'L' ? 4 : 1) ? lines.slice(size === 'L' ? skip - 1 : skip) : lines
  const isBack = !!note.showOn && note.showOn <= today
  const open = () => !window.getSelection()?.toString() && act.open(note, card.current!.getBoundingClientRect())

  return (
    <article
      ref={card}
      className={cx('card', size === 'L' && 'large', subject && 'tinted', !title && lines.length === 1 && note.text.length < 120 && 'lone')}
      style={subject ? colorVar(subject.color) : undefined}
      data-id={note.id}
      data-nav
      tabIndex={0}
      draggable
      aria-label={title || body.split('\n')[0]}
      onDragStart={(e) => (e.dataTransfer.effectAllowed = 'move', e.dataTransfer.setData('text/plain', note.text), e.dataTransfer.setData('application/pace-note', note.id))}
      onClick={(e) => !(e.target as HTMLElement).closest('button') && open()}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return
        if (e.key === 'Enter') (e.preventDefault(), open())
        else if (e.key === 'p' || e.key === 'P') act.pin(note)
        else if (e.key === 't' || e.key === 'T') act.toTodo(note)
        else if (e.key === 'Delete' || e.key === 'Backspace') act.remove(note)
      }}
    >
      {why && <p className="card-why">{t(WHY[why])}</p>}
      {title && (
        <h3>
          <Words text={title} lit={lit} onTopic={act.topic} />
        </h3>
      )}
      <div className="card-body">
        {shown.map((l, i) =>
          l.ticked === undefined ? (
            <div key={i} className={cx(l.kind === 'list' && 'li', l.kind && l.kind !== 'list' && `nl-${l.kind}`, !!l.level && `nl-h${l.level}`)} data-n={l.n ? `${l.n}.` : undefined}>
              {l.text ? <Words text={l.text} lit={lit} onTopic={act.topic} /> : '\u00a0'}
            </div>
          ) : (
            <div key={i} className={cx('tick', l.ticked && 'done')}>
              <Check small checked={l.ticked} label={l.text} onChange={(on) => dispatch({ type: 'note/tick', id: note.id, line: from + lines.indexOf(l), ticked: on })} />
              <span>
                <Words text={l.text} lit={lit} onTopic={act.topic} />
              </span>
            </div>
          )
        )}
      </div>
      <footer>
        {subject && <ClassMark s={subject} size={18} />}
        <span>{dayText(dayKey(note.createdAt, tz), today)}</span>
        {note.pinned && <Pin size={13} aria-label={t('Pinned')} />}
        {note.showOn && !isBack && <CalendarClock size={13} aria-label={t('Comes back {day}', { day: dayText(note.showOn, today) })} />}
        {isBack && (
          <button type="button" className="btn small" onClick={() => act.seen(note)}>
            <Tick size={14} />
            {t('Seen')}
          </button>
        )}
      </footer>
      <div className="card-tools">
        <IconButton label={note.pinned ? t('Unpin') : t('Pin to the top')} onClick={() => act.pin(note)}>
          {note.pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </IconButton>
        <IconButton label={t('Make it a to-do')} onClick={() => act.toTodo(note)}>
          <ListTodo size={14} />
        </IconButton>
        <IconButton label={t('Delete')} onClick={() => act.remove(note)}>
          <Trash2 size={14} />
        </IconButton>
      </div>
    </article>
  )
}
