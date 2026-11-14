// The assistant tab: a chat that runs the user's own Claude Code or Codex.

import { ArrowUp, FlaskConical, Image as ImageIcon, Paperclip, Sparkles, Square, Trash2, Wand2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useUi } from '../app-context'
import { t } from '../i18n'
import { proposalDay } from '../ProposalBar'
import { api, useStore, type ChatAttachment, type ProviderStatus } from '../store'
import { CommitInput, IconButton, cx } from '../ui'
import { usePlanner } from './widgets'

export interface ChatDraft {
  text: string
  send: boolean
  nonce: number
}

const SUGGESTIONS = [
  'Plan my week so I get through my unreviewed lectures.',
  'I was sick yesterday. Move what I missed.',
  'Make an exam prep calendar for my next exam.',
  'What does my week look like?'
]

const TOOL_TEXT: Record<string, string> = {
  list_calendars: 'looked at your calendars',
  list_events: 'read your events',
  list_subjects: 'checked subjects and exams',
  get_lecture_backlog: 'checked your lecture backlog',
  get_planning_rules: 'read your planning rules',
  find_free_time: 'looked for free time',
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

export function Chat({ draft }: { draft: ChatDraft | null }) {
  const { doc, dispatch, pending, tz } = useStore()
  const ui = useUi()
  const plan = usePlanner()
  const [text, setText] = useState('')
  const [images, setImages] = useState<ChatAttachment[]>([])
  const [providers, setProviders] = useState<ProviderStatus[] | null>(null)
  const [customModel, setCustomModel] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const handled = useRef(0)
  const busy = doc.chat.some((m) => m.pending)
  const provider = providers?.find((p) => p.id === doc.settings.chatProvider)
  const model = doc.settings.chatModels[doc.settings.chatProvider] ?? ''
  const setModel = (m: string) => dispatch({ type: 'settings/update', patch: { chatModels: { ...doc.settings.chatModels, [doc.settings.chatProvider]: m } } })
  const known = provider?.models.some((m) => m.id === model) ?? true

  useEffect(() => {
    void api.chatProviders().then((list) => {
      setProviders(list)
      // If the chosen CLI is missing but another one is installed, switch to it.
      const chosen = list.find((p) => p.id === doc.settings.chatProvider)
      const fallback = list.find((p) => p.installed)
      if (!chosen?.installed && fallback) dispatch({ type: 'settings/update', patch: { chatProvider: fallback.id } })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = (value: string) => {
    const message = value.trim()
    if ((!message && !images.length) || busy) return
    api.chatSend(message, images)
    setText('')
    setImages([])
  }
  const attach = (list: ChatAttachment[]) => setImages((cur) => [...cur, ...list].slice(0, 4))

  useEffect(() => {
    if (!draft || draft.nonce === handled.current) return
    handled.current = draft.nonce
    if (draft.send && provider?.installed) send(draft.text)
    else {
      setText(draft.text)
      input.current?.focus()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, provider?.installed])

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [doc.chat])

  const none = providers !== null && !providers.some((p) => p.installed)

  return (
    <div
      className="chat"
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        void readFiles(e.dataTransfer.files).then(attach)
      }}
    >
      <div className="chat-bar">
        <h2 className="dock-title" title={provider?.note ? t(provider.note) : undefined}>
          <Sparkles size={16} /> {t('Assistant')}
        </h2>
        <span className="chat-bar-space" />
        {provider?.experimental && (
          <span className="pill warn" title={t(provider.note)}>
            <FlaskConical size={11} /> {t('experimental')}
          </span>
        )}
        {doc.chat.length > 0 && (
          <IconButton label={t('Clear the conversation')} onClick={() => dispatch({ type: 'chat/clear' })}>
            <Trash2 size={14} />
          </IconButton>
        )}
      </div>
      <div className="chat-pickers">
        <select value={doc.settings.chatProvider} onChange={(e) => dispatch({ type: 'settings/update', patch: { chatProvider: e.target.value } })} aria-label={t('Assistant to use')}>
          {(providers ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.installed ? '' : ` (${t('not installed')})`}
            </option>
          ))}
          {!providers && <option>{t('Looking…')}</option>}
        </select>
        {customModel || !known ? (
          <CommitInput value={model} placeholder={t('Model name')} onCommit={(v) => (setModel(v.trim()), setCustomModel(false))} aria-label={t('Model name')} autoFocus={customModel} spellCheck={false} />
        ) : (
          <select value={model} onChange={(e) => (e.target.value === '__other' ? setCustomModel(true) : setModel(e.target.value))} aria-label={t('Model')} title={t('Model. Smaller models are cheaper and faster.')}>
            {(provider?.models ?? [{ id: '', label: 'Default' }]).map((m) => (
              <option key={m.id} value={m.id}>
                {t(m.label)}
              </option>
            ))}
            <option value="__other">{t('Other…')}</option>
          </select>
        )}
      </div>

      <div className="chat-scroll" ref={scroller}>
        {doc.chat.length === 0 && (
          <div className="chat-empty">
            <p>{none ? t('Install Claude Code or Codex and sign in, or connect Claude Desktop under Settings. The built-in planner works without AI.') : t('It reads your calendar and proposes changes. You decide.')}</p>
            <div className="chat-suggest">
              {!none &&
                SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => send(t(s))}>
                    {t(s)}
                  </button>
                ))}
              <button type="button" className="plain" onClick={() => plan()}>
                <Wand2 size={13} /> {t('Plan this week without AI')}
              </button>
              <button type="button" className="plain" onClick={() => plan({ nextWeek: true })}>
                <Wand2 size={13} /> {t('Plan next week without AI')}
              </button>
            </div>
          </div>
        )}
        {doc.chat.map((m) => {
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
                  <div className="msg-text thinking" aria-label={t('Thinking')}>
                    <span />
                    <span />
                    <span />
                  </div>
                )
              )}
              {proposal && (
                <button
                  type="button"
                  className="msg-proposal"
                  onClick={() => {
                    const day = proposal.status === 'pending' ? proposalDay(proposal, doc, tz) : null
                    if (day) ui.goTo(day, 'week')
                    else ui.openSettings('assistant')
                  }}
                >
                  <Sparkles size={13} />
                  {proposal.status === 'pending' ? t('{n} suggestions waiting in the calendar', { n: proposal.changes.filter((c) => c.status === 'pending' && c.op !== 'create_calendar').length }) : t('Proposal {status}', { status: t(proposal.status) })}
                </button>
              )}
            </div>
          )
        })}
      </div>

      {pending.length > 0 && doc.chat.length > 0 && <p className="chat-pending">{t('Accept or adjust it in the calendar, or ask for a new version.')}</p>}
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
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault()
          send(text)
        }}
      >
        <textarea
          ref={input}
          rows={2}
          value={text}
          placeholder={none ? t('No assistant installed yet') : t('Ask for a plan, or say what changed')}
          disabled={none}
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
        <button type="button" className="chat-attach" disabled={none || images.length >= 4} aria-label={t('Attach a picture')} title={t('Attach a picture (or paste or drop one)')} onClick={() => void api.pickImages().then(attach)}>
          <Paperclip size={15} />
        </button>
        {busy ? (
          <button type="button" className="chat-send stop" onClick={() => api.chatCancel()} aria-label={t('Stop')} title={t('Stop')}>
            <Square size={14} />
          </button>
        ) : (
          <button type="submit" className="chat-send" disabled={(!text.trim() && !images.length) || none} aria-label={t('Send')} title={t('Send (Enter)')}>
            <ArrowUp size={16} />
          </button>
        )}
      </form>
    </div>
  )
}
