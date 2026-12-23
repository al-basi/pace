import { Check as CheckIcon, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ChatGptView, SignInChoice } from '../../../core/chatgpt'
import { dayKey, fmtDayShort } from '../../../core/time'
import { MANAGE_USAGE } from '../chat/Connect'
import { plural, t } from '../i18n'
import { describeChange, sourceName } from '../ProposalBar'
import { api, useChatGpt, useStore, type ProviderStatus } from '../store'
import { CommitTextarea } from '../ui'
import { Fold, Group, Row, Toggle } from './parts'

export function AssistantTab() {
  const { doc, dispatch } = useStore()
  const chatGpt = useChatGpt()
  const [providers, setProviders] = useState<ProviderStatus[]>([])
  const [fallback, setFallback] = useState('')
  useEffect(() => {
    void api.chatProviders().then(setProviders)
    void api.defaultInstruction().then(setFallback)
  }, [])
  const chosen = doc.settings.chatProvider
  const choose = (chatProvider: string) => dispatch({ type: 'settings/update', patch: { chatProvider } })
  return (
    <>
      <Group title={t('Runs on')}>
        <div className="set-provider">
          <label className="set-row">
            <input type="radio" name="provider" checked={chosen === 'chatgpt'} onChange={() => choose('chatgpt')} />
            <span className="set-name">ChatGPT</span>
            {chatGpt && 'account' in chatGpt.session && <span className="set-about">{chatGpt.session.account.label}</span>}
          </label>
          {chatGpt && <ChatGptAccount view={chatGpt} />}
        </div>
        {providers.map((p) => (
          <label key={p.id} className="set-row">
            <input type="radio" name="provider" checked={chosen === p.id} onChange={() => choose(p.id)} />
            <span className="set-name">
              {p.name}
              {p.note && <small>{t(p.note)}</small>}
            </span>
            <span className="set-about" title={p.version}>
              {p.installed ? t('Installed') : t('Not installed')}
            </span>
          </label>
        ))}
      </Group>
      <Group>
        <Toggle checked={doc.settings.shareNotes} onChange={(shareNotes) => dispatch({ type: 'settings/update', patch: { shareNotes } })} label={t('Can read my notes')} />
        <Fold label={t('Instruction')} value={doc.instruction === null ? t('Default') : t('Edited')}>
          <CommitTextarea className="instruction" rows={14} spellCheck={false} value={doc.instruction ?? fallback} onCommit={(v) => dispatch({ type: 'instruction/set', text: v.trim() && v.trim() !== fallback.trim() ? v : null })} aria-label={t('Instruction')} />
          {doc.instruction !== null && (
            <button type="button" className="btn small" onClick={() => dispatch({ type: 'instruction/set', text: null })}>
              {t('Back to the default')}
            </button>
          )}
        </Fold>
        <History />
      </Group>
      <OtherApps />
    </>
  )
}

function ChatGptAccount({ view }: { view: ChatGptView }) {
  const signIn = (choice: SignInChoice) => api.chatGpt({ type: 'signIn', choice })
  const { session, busy, saved, notice } = view
  const others = saved.filter((a) => !('account' in session) || a.clientId !== session.account.clientId)
  return (
    <div className="set-account" aria-live="polite">
      {notice && <p>{t(notice.text)}</p>}
      {busy === 'signingIn' ? (
        <>
          <p>{t('Finish in your browser.')}</p>
          <button type="button" className="btn small" onClick={() => api.chatGpt({ type: 'cancelSignIn' })}>
            {t('Cancel')}
          </button>
        </>
      ) : (
        <>
          {(session.state === 'signedOut' || session.state === 'expired') && (
            <button type="button" className="btn small primary" onClick={() => signIn({ kind: 'continue' })}>
              {t('Continue with ChatGPT')}
            </button>
          )}
          {session.state === 'planOff' && (
            <button type="button" className="btn small primary" onClick={() => signIn({ kind: 'enablePlan' })}>
              {t('Let Pace use my plan')}
            </button>
          )}
          {session.state === 'ready' && (
            <button type="button" className="btn small" onClick={() => api.openExternal(MANAGE_USAGE)}>
              {t('Manage usage')}
            </button>
          )}
          {others.map((a) => (
            <button key={a.clientId} type="button" className="btn small" onClick={() => signIn({ kind: 'saved', clientId: a.clientId })}>
              {t('Use {account}', { account: a.label })}
            </button>
          ))}
          {saved.length > 0 && (
            <button type="button" className="btn small" onClick={() => signIn({ kind: 'new' })}>
              {t('Use another account')}
            </button>
          )}
          {session.state !== 'signedOut' && (
            <button type="button" className="btn small" disabled={busy === 'signingOut'} onClick={() => api.chatGpt({ type: 'signOut' })}>
              {t('Sign out')}
            </button>
          )}
        </>
      )}
    </div>
  )
}

/** What was suggested, and what became of it. */
function History() {
  const { doc, tz, dispatch } = useStore()
  const history = [...doc.proposals].reverse()
  if (!history.length) return null
  return (
    <Fold label={t('Past suggestions')} value={history.length}>
      <ul className="history">
        {history.map((p) => {
          const real = p.changes.filter((c) => c.op !== 'create_calendar')
          const accepted = real.filter((c) => c.status === 'accepted').length
          return (
            <li key={p.id}>
              <details>
                <summary>
                  <strong>{fmtDayShort(dayKey(p.createdAt, tz))}</strong>
                  <span>{sourceName(p.source)}</span>
                  <span>{p.status === 'pending' ? t('Waiting for you') : t('{a} of {n} accepted', { a: accepted, n: plural(real.length, 'change', 'changes') })}</span>
                </summary>
                {p.rationale && <p>{p.rationale}</p>}
                <ul>
                  {p.changes.map((ch) => {
                    const d = describeChange(ch, doc, tz, doc.settings.hour12)
                    return (
                      <li key={ch.id} className={ch.status}>
                        {ch.status === 'accepted' ? <CheckIcon size={12} /> : <span className="dash">–</span>} {d.title} <em>{d.detail}</em>
                      </li>
                    )
                  })}
                </ul>
              </details>
            </li>
          )
        })}
      </ul>
      {history.some((p) => p.status !== 'pending') && (
        <button type="button" className="btn small" onClick={() => dispatch({ type: 'proposal/clearHistory' })}>
          {t('Clear')}
        </button>
      )}
    </Fold>
  )
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])
  return (
    <button
      type="button"
      className="btn small"
      aria-label={label}
      title={text}
      onClick={() => {
        void navigator.clipboard.writeText(text)
        setCopied(true)
      }}
    >
      {copied ? <CheckIcon size={13} /> : <Copy size={13} />} {copied ? t('Copied') : t('Copy')}
    </button>
  )
}

/** Any app that speaks MCP can plan here. It suggests, and the answer is still given in Pace. */
function OtherApps() {
  const { doc, toast } = useStore()
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.connectInfo>> | null>(null)
  useEffect(() => void api.connectInfo().then(setInfo), [])
  if (!info) return null
  const add = async () => {
    const res = await api.writeClaudeDesktop()
    if (res.ok) toast(t('Added. Restart Claude Desktop to use it.'))
    else toast(res.error ?? t('Could not write the config.'), { error: true })
  }
  return (
    <Group title={t('Plan from another app')} note={doc.settings.shareNotes ? t('It can read your calendar, to-dos and notes, and suggest changes. You still accept them here.') : t('It can read your calendar and to-dos, and suggest changes. You still accept them here.')}>
      <Row label="Claude Desktop">
        <CopyButton text={info.claudeDesktopJson} label={t('Copy the Claude Desktop configuration')} />
        <button type="button" className="btn small" onClick={() => void add()} title={t('Your other servers are kept, and so is a copy of the old file')}>
          {t('Add')}
        </button>
      </Row>
      <Row label="Claude Code" hint={t('Run it once in a terminal')}>
        <CopyButton text={info.claudeCode} label={t('Copy the Claude Code command')} />
      </Row>
      <Row label="Codex" hint="~/.codex/config.toml">
        <CopyButton text={info.codexToml} label={t('Copy the Codex configuration')} />
      </Row>
    </Group>
  )
}
