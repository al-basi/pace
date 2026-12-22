// Where a message is written: text, pictures, which model answers.

import { ArrowUp, Paperclip, Square, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ChatGptView } from '../../../core/chatgpt'
import { t } from '../i18n'
import { api, type ProviderStatus } from '../store'
import { IconButton } from '../ui'
import { attach, attachFiles, setDraft, useDraft } from './draft'
import { ModelPicker } from './ModelPicker'

interface Props {
  view: ChatGptView | null
  clis: ProviderStatus[]
  /** Each new number puts the cursor in the box. 0 leaves the focus where it is. */
  focus: number
  /** The answer to this conversation is on its way. */
  answering: boolean
  canSend: boolean
  onSend(text: string): void
}

export function Composer({ view, clis, focus, answering, canSend, onSend }: Props) {
  const { text, images } = useDraft()
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (!focus) return
    input.current?.focus({ preventScroll: true })
    input.current?.setSelectionRange(input.current.value.length, input.current.value.length)
  }, [focus])
  const send = () => canSend && onSend(text)

  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      {images.length > 0 && (
        <div className="chat-attachments">
          {images.map((img, i) => (
            <span key={i} className="chat-thumb" title={img.name}>
              <img src={img.dataUrl} alt={img.name} />
              <button type="button" aria-label={t('Remove {name}', { name: img.name })} onClick={() => setDraft({ images: images.filter((_, j) => j !== i) })}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={input}
        rows={2}
        value={text}
        placeholder={t('Move, add, plan or ask')}
        aria-label={t('Message to the assistant')}
        onChange={(e) => setDraft({ text: e.target.value })}
        onPaste={(e) => {
          if (!e.clipboardData.files.length) return
          e.preventDefault()
          void attachFiles(e.clipboardData.files)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey) return
          e.preventDefault()
          send()
        }}
      />
      <div className="composer-foot">
        <ModelPicker view={view} clis={clis} />
        <IconButton label={t('Attach a picture (or paste or drop one)')} onClick={() => void api.pickImages().then(attach)}>
          <Paperclip size={16} />
        </IconButton>
        {answering ? (
          <button type="button" className="chat-send" onClick={() => api.chatCancel()} aria-label={t('Stop')} title={t('Stop')}>
            <Square size={13} fill="currentColor" />
          </button>
        ) : (
          <button type="submit" className="chat-send" disabled={!canSend || (!text.trim() && !images.length)} aria-label={t('Send')} title={t('Send (Enter)')}>
            <ArrowUp size={17} />
          </button>
        )}
      </div>
    </form>
  )
}
