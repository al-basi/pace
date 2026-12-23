// The one line everything goes in through. It says how it understood the words before they are saved.

import { CalendarDays, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { hasTopic, readThought, thoughtAction, type Thought } from '../../../core/notes'
import type { Subject } from '../../../core/types'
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

export function Capture(options: Options) {
  const { doc, today } = useStore()
  return <CaptureLine {...options} subjects={doc.subjects} today={today} onSave={useSaveThought()} />
}

/** `draft` names where unsaved words are kept until next time. */
export function CaptureLine({ subject, topic, autoFocus, subjects, today, draft, onSave }: Options & { subjects: Subject[]; today: string; draft?: string; onSave(thought: Thought): void }) {
  const [text, setText] = useState(() => (draft && localStorage.getItem(draft)) || '')
  const [kind, setKind] = useState<Thought['kind']>(() => (localStorage.getItem(KIND) === 'todo' ? 'todo' : 'note'))
  const [refused, setRefused] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  // To go on where the draft stopped.
  useEffect(() => field.current!.setSelectionRange(text.length, text.length), [])
  const read = readThought(text, kind, subjects, today)
  const guessed = !refused && read?.subjectId ? subjects.find((s) => s.id === read.subjectId) : undefined
  const target = guessed ?? subject

  const write = (next: string) => {
    setText(next)
    if (draft) localStorage.setItem(draft, next)
  }
  const submit = () => {
    if (!read) return
    onSave({ ...read, text: topic && !hasTopic(read.text, topic) ? `${read.text} #${topic}` : read.text, subjectId: target?.id })
    write('')
    setRefused(false)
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
          if (!e.target.value.trim()) setRefused(false)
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
              <IconButton label={t('Not about {code}', { code: guessed.code })} onClick={() => (setRefused(true), field.current?.focus())}>
                <X size={13} />
              </IconButton>
            )}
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
