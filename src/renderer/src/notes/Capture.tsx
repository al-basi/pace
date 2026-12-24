// The one line everything goes in through. It says how it understood the words before they are saved.

import { shortName } from '../../../core/subjects'
import { CalendarDays, Milestone, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { hasTopic, readThought, thoughtAction, type Thought } from '../../../core/notes'
import { guessPage, type Page } from '../../../core/pages'
import type { ID, Subject } from '../../../core/types'
import { newId } from '../../../core/util'
import { t } from '../i18n'
import { useStore } from '../store'
import { IconButton, Segmented } from '../ui'
import { ClassTag, dayText } from './tasks'

const KIND = 'pace.capture'

export function useSaveThought() {
  const { dispatch } = useStore()
  return (thought: Thought) => dispatch(thoughtAction(thought, newId(), Date.now()))
}

interface Options {
  /** Where it goes when the text names no class. */
  subject?: Subject
  /** Added when the text does not have it. */
  topic?: string
  autoFocus?: boolean
}

/** `draft` names where unsaved words are kept until next time. */
export function CaptureLine({ subject, topic, autoFocus, subjects, pages, made, today, draft, onSave }: Options & { subjects: Subject[]; pages: Page[]; made: Map<ID, string>; today: string; draft?: string; onSave(thought: Thought): void }) {
  const [text, setText] = useState(() => (draft && localStorage.getItem(draft)) || '')
  const [kind, setKind] = useState<Thought['kind']>(() => (localStorage.getItem(KIND) === 'todo' ? 'todo' : 'note'))
  const [refused, setRefused] = useState(false)
  const [noPage, setNoPage] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  // To go on where the draft stopped.
  useEffect(() => field.current!.setSelectionRange(text.length, text.length), [])
  const read = readThought(text, kind, subjects, today)
  const guessed = !refused && read?.subjectId ? subjects.find((s) => s.id === read.subjectId) : undefined
  const target = guessed ?? subject
  const page = !noPage && read ? guessPage(read.text, pages) : undefined

  const write = (next: string) => {
    setText(next)
    if (draft) localStorage.setItem(draft, next)
  }
  const submit = () => {
    if (!read) return
    onSave({ ...read, text: topic && !hasTopic(read.text, topic) ? `${read.text} #${topic}` : read.text, subjectId: target?.id, pageId: page?.note.id })
    write('')
    setRefused(false)
    setNoPage(false)
  }
  return (
    <div className="capture">
      <textarea
        ref={field}
        rows={1}
        autoFocus={autoFocus}
        value={text}
        placeholder={kind === 'note' ? t('Something to remember, with a #topic if you like') : t('Write something to do')}
        aria-label={kind === 'note' ? t('New note') : t('New to-do')}
        onChange={(e) => {
          write(e.target.value)
          if (!e.target.value.trim()) (setRefused(false), setNoPage(false))
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            e.currentTarget.blur()
          }
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
          e.preventDefault()
          submit()
        }}
      />
      <div className="capture-read" aria-live="polite">
        {read?.dueOn && (
          <span>
            <CalendarDays size={14} />
            {dayText(read.dueOn, today)}
          </span>
        )}
        {read && target && (
          <span>
            <ClassTag s={target} />
            {guessed && (
              <IconButton label={t('Not about {code}', { code: shortName(guessed) })} onClick={() => (setRefused(true), field.current?.focus())}>
                <X size={13} />
              </IconButton>
            )}
          </span>
        )}
        {page && (
          <span className="capture-page">
            <Milestone size={14} />
            <b>{[page.name, made.get(page.note.id)].filter(Boolean).join(', ')}</b>
            <IconButton label={t('Not about {name}', { name: page.name })} onClick={() => (setNoPage(true), field.current?.focus())}>
              <X size={13} />
            </IconButton>
          </span>
        )}
      </div>
      <Segmented
        label={t('Save as')}
        value={read?.kind ?? kind}
        options={[
          { value: 'note', label: t('Note') },
          { value: 'todo', label: t('To-do') }
        ]}
        onChange={(v) => {
          localStorage.setItem(KIND, v)
          setKind(v)
          field.current?.focus()
        }}
      />
    </div>
  )
}
