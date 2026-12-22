// The assistant, beside whatever is on screen. It runs on the user's own ChatGPT
// plan (or a CLI they have), and what it suggests waits for a decision.

import { currentConversation, isAnswering } from '../../../core/conversations'
import { ArrowUp, Image as ImageIcon, Paperclip, Square, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { selectModel } from '../../../core/chatgpt'
import { usePlanner } from '../home/widgets'
import { t } from '../i18n'
import { api, useChatGpt, useStore, type ChatAttachment, type ProviderStatus } from '../store'
import { IconButton, Switch, cx } from '../ui'
import { Connect, MANAGE_USAGE, ProblemButton, Welcome } from './Connect'
import { ModelPicker } from './ModelPicker'
import { ProposedChanges } from './ProposedChanges'

export interface ChatDraft {
  text: string
  send: boolean
  nonce: number
}

const IDEAS = ['Plan my week around my unreviewed lectures', 'I was sick yesterday, move what I missed', 'Plan for my next exam', 'What does my week look like?']

const TOOL_TEXT: Record<string, string> = {
  list_calendars: 'looked at your calendars',
  list_events: 'read your events',
  list_subjects: 'checked subjects and exams',
  get_lecture_backlog: 'checked your lecture backlog',
  get_planning_rules: 'read your planning rules',
  find_free_time: 'looked for free time',
  get_canvas: 'read Canvas',
  propose_changes: 'made a proposal',
  ask_user: 'asked you a question'
}

function toolSummary(tools: string[]): string {
  const unique = [...new Set(tools)].map((x) => t(TOOL_TEXT[x] ?? x))
  if (!unique.length) return ''
  const text = unique.length > 1 ? `${unique.slice(0, -1).join(', ')} ${t('and')} ${unique[unique.length - 1]}` : unique[0]
  return text[0].toUpperCase() + text.slice(1)
}

/** Minimal formatting for answers: paragraphs, bullet lists and **bold**. */
function Rich({ text }: { text: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => (part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part.startsWith('`') ? <code key={i}>{part.slice(1, -1)}</code> : part))
  const blocks = text.trim().split(/\n{2,}/)
  return (
    <>
      {blocks.map((block, i) => {
        const lines = block.split('\n')
        if (lines.length >= 2 && lines.every((l) => l.trim().startsWith('|'))) {
          const rows = lines
            .filter((l) => !/^\s*\|[\s:|-]+\|?\s*$/.test(l))
            .map((l) =>
              l
                .trim()
                .replace(/^\||\|$/g, '')
                .split('|')
                .map((c) => c.trim())
            )
          return (
            <table key={i}>
              <thead>
                <tr>
                  {rows[0].map((c, j) => (
                    <th key={j}>{inline(c)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(1).map((r, j) => (
                  <tr key={j}>
                    {r.map((c, k) => (
                      <td key={k}>{inline(c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
        if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>
              ))}
            </ul>
          )
        }
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <span key={j}>
                {inline(l.replace(/^#+\s*/, ''))}
                {j < lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        )
      })}
    </>
  )
}

/** Reads pictures dropped or pasted into the chat as data URLs. */
function readFiles(files: Iterable<File>): Promise<ChatAttachment[]> {
  const images = [...files].filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type)).slice(0, 4)
  return Promise.all(
    images.map(
      (f) =>
        new Promise<ChatAttachment>((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve({ name: f.name || 'pasted.png', dataUrl: String(reader.result) })
          reader.readAsDataURL(f)
        })
    )
  )
}

export function Chat({ draft, onClose }: { draft: ChatDraft | null; onClose(): void }) {
  const { doc, dispatch } = useStore()
  const { settings } = doc
  const plan = usePlanner()
  const chatGpt = useChatGpt()
  const [text, setText] = useState('')
  const [images, setImages] = useState<ChatAttachment[]>([])
  const [clis, setClis] = useState<ProviderStatus[]>([])
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const handled = useRef(0)
  const conversation = currentConversation(doc)
  const messages = conversation?.messages ?? []
  const busy = isAnswering(doc)
  const cli = clis.find((p) => p.id === settings.chatProvider)
  const onPlan = settings.chatProvider === 'chatgpt'
  const session = chatGpt?.session
  const catalog = session?.state === 'ready' ? session.catalog : null
  const choice = catalog?.state === 'loaded' ? selectModel(catalog.models, settings.chatModels.chatgpt, settings.chatEfforts.chatgpt) : null
  const ready = onPlan ? !!choice : !!cli?.installed

  useEffect(() => {
    void api.chatProviders().then(setClis)
    input.current?.focus()
  }, [])

  const send = (value: string) => {
    const message = value.trim()
    if ((!message && !images.length) || busy || !ready) return
    api.chatSend(message, images)
    setText('')
    setImages([])
  }
  const attach = (list: ChatAttachment[]) => setImages((cur) => [...cur, ...list].slice(0, 4))

  useEffect(() => {
    if (!draft || draft.nonce === handled.current) return
    if (draft.send && ready) send(draft.text)
    else {
      setText(draft.text)
      input.current?.focus()
    }
    handled.current = draft.nonce
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [messages, doc.proposals])

  return (
    <aside
      className="chat glass"
      aria-label={t('Assistant')}
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        void readFiles(e.dataTransfer.files).then(attach)
      }}
    >
      <header>
        <h2>{t('Assistant')}</h2>
        {conversation && (
          <IconButton label={t('Delete this conversation')} onClick={() => dispatch({ type: 'chat/remove', conversationId: conversation.id })}>
            <Trash2 size={15} />
          </IconButton>
        )}
        <IconButton label={t('Close (C)')} onClick={onClose}>
          <X size={17} />
        </IconButton>
      </header>

      <div className="chat-scroll" ref={scroller}>
        {onPlan && session?.state === 'ready' && session.showWelcome && <Welcome />}
        {messages.map((m) => {
          const proposal = m.proposalId ? doc.proposals.find((p) => p.id === m.proposalId) : undefined
          return (
            <div key={m.id} className={cx('msg', m.role, m.error && 'error')}>
              {m.role === 'assistant' && m.tools && m.tools.length > 0 && <div className="msg-tools">{toolSummary(m.tools)}</div>}
              {m.images && m.images.length > 0 && (
                <div className="msg-images">
                  <ImageIcon size={12} /> {m.images.join(', ')}
                </div>
              )}
              {m.text ? (
                <div className="msg-text">
                  <Rich text={m.text} />
                </div>
              ) : (
                m.pending && (
                  <div className="thinking" role="status" aria-label={t('Thinking')}>
                    <span />
                    <span />
                    <span />
                  </div>
                )
              )}
              {m.action && <ProblemButton action={m.action} />}
              {proposal && <ProposedChanges p={proposal} />}
            </div>
          )
        })}
        {onPlan && chatGpt && session?.state !== 'ready' ? (
          <Connect view={chatGpt} />
        ) : onPlan && catalog?.state === 'failed' ? (
          <div className="connect">
            <p>{t(catalog.problem.text)}</p>
            {catalog.problem.action ? (
              <ProblemButton action={catalog.problem.action} />
            ) : (
              <button type="button" className="btn" onClick={() => api.chatGpt({ type: 'reloadModels' })}>
                {t('Try again')}
              </button>
            )}
          </div>
        ) : !onPlan && cli && !cli.installed ? (
          <div className="connect">
            <p>{t('{name} is not installed on this computer.', { name: cli.name })}</p>
            <button type="button" className="btn" onClick={() => dispatch({ type: 'settings/update', patch: { chatProvider: 'chatgpt' } })}>
              {t('Use ChatGPT instead')}
            </button>
          </div>
        ) : null}
        {messages.length === 0 && (
          <div className="chat-ideas">
            {ready && IDEAS.map((s) => (
              <button key={s} type="button" onClick={() => send(t(s))}>
                {t(s)}
              </button>
            ))}
            {!ready && (
              <button type="button" onClick={() => plan()}>
                {t('Plan my week without AI')}
              </button>
            )}
          </div>
        )}
      </div>

      <Switch checked={settings.reviewChanges} onChange={(reviewChanges) => dispatch({ type: 'settings/update', patch: { reviewChanges } })} label={t('Ask before changing')} />
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          send(text)
        }}
      >
        {images.length > 0 && (
          <div className="chat-attachments">
            {images.map((img, i) => (
              <span key={i} className="chat-thumb" title={img.name}>
                <img src={img.dataUrl} alt={img.name} />
                <button type="button" aria-label={t('Remove {name}', { name: img.name })} onClick={() => setImages(images.filter((_, j) => j !== i))}>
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
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            if (!e.clipboardData.files.length) return
            e.preventDefault()
            void readFiles(e.clipboardData.files).then(attach)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send(text)
            }
          }}
        />
        <div className="composer-foot">
          <ModelPicker view={chatGpt} clis={clis} />
          <IconButton label={t('Attach a picture (or paste or drop one)')} onClick={() => void api.pickImages().then(attach)}>
            <Paperclip size={16} />
          </IconButton>
          {busy ? (
            <button type="button" className="chat-send" onClick={() => api.chatCancel()} aria-label={t('Stop')} title={t('Stop')}>
              <Square size={13} fill="currentColor" />
            </button>
          ) : (
            <button type="submit" className="chat-send" disabled={(!text.trim() && !images.length) || !ready} aria-label={t('Send')} title={t('Send (Enter)')}>
              <ArrowUp size={17} />
            </button>
          )}
        </div>
      </form>
      {onPlan && session?.state === 'ready' && (
        <div className="chat-plan">
          <span>{t('Using ChatGPT plan')}</span>
          <button type="button" className="link" onClick={() => api.openExternal(MANAGE_USAGE)}>
            {t('Manage usage')}
          </button>
        </div>
      )}
    </aside>
  )
}
