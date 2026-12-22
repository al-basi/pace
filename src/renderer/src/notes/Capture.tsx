// The one line everything goes in through. It says how it understood the words before they are saved.

import { CalendarDays, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { hasTopic, readThought, type Thought } from '../../../core/notes'
import type { Subject } from '../../../core/types'
import { newId } from '../../../core/util'
import { t } from '../i18n'
import { useStore } from '../store'
import { IconButton, Segmented } from '../ui'
import { ClassTag, dayText } from './tasks'

const KIND = 'pace.capture'

export function useSaveThought() {
  const { dispatch } = useStore()
  return ({ kind, text, subjectId, dueOn }: Thought) => {
    const shared = { id: newId(), createdAt: Date.now(), ...(subjectId ? { subjectId } : {}) }
    dispatch(kind === 'note' ? { type: 'note/add', note: { ...shared, text } } : { type: 'todo/add', todo: { ...shared, title: text, ...(dueOn ? { dueOn } : {}) } })
  }
}

/** `subject` is where it goes when the text names no class. `topic` is added when the text does not have it. */
export function Capture({ subject, topic, autoFocus }: { subject?: Subject; topic?: string; autoFocus?: boolean }) {
  const { doc, today } = useStore()
  const save = useSaveThought()
  const [text, setText] = useState('')
  const [kind, setKind] = useState<Thought['kind']>(() => (localStorage.getItem(KIND) === 'todo' ? 'todo' : 'note'))
  const [refused, setRefused] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const read = readThought(text, kind, doc.subjects, today)
  const guessed = !refused && read?.subjectId ? doc.subjects.find((s) => s.id === read.subjectId) : undefined
  const target = guessed ?? subject

  const submit = () => {
    if (!read) return
    save({ ...read, text: topic && !hasTopic(read.text, topic) ? `${read.text} #${topic}` : read.text, subjectId: target?.id })
    setText('')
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
          setText(e.target.value)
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
