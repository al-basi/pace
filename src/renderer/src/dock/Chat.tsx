// The assistant tab: a chat that runs the user's own Claude Code or Codex.

import { ArrowUp, FlaskConical, Square, Trash2, Wand2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useUi } from '../app-context'
import { t } from '../i18n'
import { proposalDay } from '../ProposalBar'
import { api, useStore, type ProviderStatus } from '../store'
import { IconButton, cx } from '../ui'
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

export function Chat({ draft }: { draft: ChatDraft | null }) {
  const { doc, dispatch, pending, tz } = useStore()
  const ui = useUi()
  const plan = usePlanner()
  const [text, setText] = useState('')
  const [providers, setProviders] = useState<ProviderStatus[] | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const handled = useRef(0)
  const busy = doc.chat.some((m) => m.pending)
  const provider = providers?.find((p) => p.id === doc.settings.chatProvider)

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
    if (!message || busy) return
    api.chatSend(message)
    setText('')
  }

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
    <div className="chat">
      <div className="chat-bar">
        <select value={doc.settings.chatProvider} onChange={(e) => dispatch({ type: 'settings/update', patch: { chatProvider: e.target.value } })} aria-label={t('Assistant to use')}>
          {(providers ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.experimental ? ` (${t('experimental')})` : ''}
              {p.installed ? '' : ` (${t('not installed')})`}
            </option>
          ))}
          {!providers && <option>{t('Looking for assistants…')}</option>}
        </select>
        {provider?.experimental && (
          <span className="pill warn" title={provider.note}>
            <FlaskConical size={11} /> {t('experimental')}
          </span>
        )}
        <span className="chat-bar-space" />
        {doc.chat.length > 0 && (
          <IconButton label={t('Clear the conversation')} onClick={() => dispatch({ type: 'chat/clear' })}>
            <Trash2 size={14} />
          </IconButton>
        )}
      </div>
      {provider && <p className="chat-note">{t(provider.note)}</p>}

      <div className="chat-scroll" ref={scroller}>
        {doc.chat.length === 0 && (
          <div className="chat-empty">
            <h3>{t('Plan with your own assistant')}</h3>
            <p>{none ? t('Semester uses the AI subscription you already have. Install Claude Code or Codex and sign in, or connect Claude Desktop under Settings, Connect. Until then, the built-in planner works without any AI.') : t('It reads your calendar and rules, then proposes changes. Nothing is saved until you accept it.')}</p>
            <div className="chat-suggest">
              {!none &&
                SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => send(t(s))}>
                    {t(s)}
                  </button>
                ))}
              <button type="button" className="plain" onClick={() => plan()}>
                <Wand2 size={13} /> {t('Plan the rest of this week without AI')}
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
                <button type="button" className="msg-proposal" onClick={() => {
                    const day = proposal.status === 'pending' ? proposalDay(proposal, doc, tz) : null
                    if (day) ui.goTo(day, 'week')
                    else ui.openSettings('assistant')
                  }}>
                  {proposal.status === 'pending' ? t('Proposal with {n} changes is waiting in the calendar', { n: proposal.changes.filter((c) => c.status === 'pending').length }) : t('Proposal {status}', { status: t(proposal.status) })}
                </button>
              )}
            </div>
          )
        })}
      </div>

      {pending.length > 0 && <p className="chat-pending">{t('A proposal is waiting above the calendar. Accept it, adjust it, or ask here for a new version.')}</p>}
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
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send(text)
            }
          }}
        />
        {busy ? (
          <button type="button" className="chat-send stop" onClick={() => api.chatCancel()} aria-label={t('Stop')} title={t('Stop')}>
            <Square size={14} />
          </button>
        ) : (
          <button type="submit" className="chat-send" disabled={!text.trim() || none} aria-label={t('Send')} title={t('Send (Enter)')}>
            <ArrowUp size={16} />
          </button>
        )}
      </form>
    </div>
  )
}
