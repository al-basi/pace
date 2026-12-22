// The assistant, beside whatever is on screen. It runs on the user's own ChatGPT
// plan (or a CLI they have), and what it suggests waits for a decision. One
// conversation at a time; the list of the others takes the place of the messages.

import { ChevronDown, SquarePen, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { selectModel } from '../../../core/chatgpt'
import { currentConversation, findConversations, isAnswering, isOver } from '../../../core/conversations'
import type { ChatMessage } from '../../../core/types'
import { useMissed, usePlanner } from '../planning'
import { t } from '../i18n'
import { api, useChatGpt, useStore, type ProviderStatus } from '../store'
import { IconButton, Switch } from '../ui'
import { Composer } from './Composer'
import { Connect, MANAGE_USAGE, ProblemButton, Welcome } from './Connect'
import { ConversationLabel, Conversations } from './Conversations'
import { attachFiles, getDraft, isDrafting, setDraft } from './draft'
import { Message } from './Message'

/** Something the rest of the app wants from the chat. It always puts the cursor in the message box. */
export interface ChatRequest {
  text: string
  send: boolean
  /** Where: a conversation, null for a new one, left out for the one that is open. */
  conversationId?: string | null
}

const IDEAS = ['Plan my week around my unreviewed lectures', 'I was sick yesterday, move what I missed', 'Plan for my next exam', 'What does my week look like?']
const RECENT = 3
const NO_MESSAGES: ChatMessage[] = []

/** An old conversation the user went back to on purpose stays open for the rest of the day. */
let picked: { id: string; day: string } | null = null

export function Chat({ open, request, onTaken, onClose }: { open: boolean; request: ChatRequest | null; onTaken(): void; onClose(): void }) {
  const { doc, dispatch, now, tz, today } = useStore()
  const { settings } = doc
  const chatGpt = useChatGpt()
  const [clis, setClis] = useState<ProviderStatus[]>([])
  const [listing, setListing] = useState(false)
  const [focus, setFocus] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const conversation = currentConversation(doc)
  const messages = conversation?.messages ?? NO_MESSAGES
  const busyIn = doc.conversations.find((c) => isAnswering({ conversations: [c] }))
  const cli = clis.find((p) => p.id === settings.chatProvider)
  const onPlan = settings.chatProvider === 'chatgpt'
  const session = chatGpt?.session
  const catalog = session?.state === 'ready' ? session.catalog : null
  const choice = catalog?.state === 'loaded' ? selectModel(catalog.models, settings.chatModels.chatgpt, settings.chatEfforts.chatgpt) : null
  const ready = onPlan ? !!choice : !!cli?.installed
  const canSend = ready && !busyIn

  useEffect(() => void api.chatProviders().then(setClis), [])

  const show = (id: string | null) => {
    picked = id ? { id, day: today } : null
    dispatch({ type: 'chat/open', conversationId: id })
    setListing(false)
    setFocus((n) => n + 1)
  }
  const send = (text: string) => {
    api.chatSend(text.trim(), getDraft().images)
    setDraft({ images: [] })
    atEnd.current = true
  }

  // A new day starts with a clean page: when the chat opens, and when the day
  // turns while it stands open with nothing going on in it.
  const wasOpen = useRef(false)
  useEffect(() => {
    const opening = open && !wasOpen.current
    wasOpen.current = open
    if (!open || !conversation || !isOver(conversation, Date.now(), tz)) return
    if ((picked?.id === conversation.id && picked.day === today) || (!opening && (isDrafting() || listing))) return
    dispatch({ type: 'chat/open', conversationId: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, now])

  // After the effect above, so that a message sent from elsewhere never lands in yesterday's conversation.
  useEffect(() => {
    if (!request) return
    onTaken()
    if (request.conversationId !== undefined) show(request.conversationId)
    else {
      setListing(false)
      setFocus((n) => n + 1)
    }
    if (request.send && canSend) send(request.text)
    else if (request.text) setDraft({ text: getDraft().text.trim() ? `${getDraft().text.trimEnd()}\n${request.text}` : request.text })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])

  // Follow the answer, unless the user has scrolled up to read.
  useLayoutEffect(() => {
    atEnd.current = true
  }, [conversation?.id, listing])
  useLayoutEffect(() => {
    if (atEnd.current) scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [messages, doc.proposals, listing])

  return (
    <aside
      className="chat glass"
      aria-label={t('Assistant')}
      // Takes the focus when its empty parts are clicked, so Escape still reaches it.
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        if (!listing) return onClose()
        setListing(false)
        setFocus(focus + 1)
      }}
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        void attachFiles(e.dataTransfer.files)
      }}
    >
      <header>
        <h2>
          <button
            type="button"
            className="chat-title"
            aria-expanded={listing}
            title={listing ? t('Back') : t('All conversations')}
            onClick={() => {
              setListing(!listing)
              if (listing) setFocus(focus + 1)
            }}
          >
            <span>{listing ? t('Conversations') : (conversation?.title ?? t('New conversation'))}</span>
            <ChevronDown size={15} />
          </button>
        </h2>
        {(conversation || listing) && (
          <IconButton label={t('New conversation (Ctrl+Shift+N)')} className="chat-new" onClick={() => show(null)}>
            <SquarePen size={16} />
          </IconButton>
        )}
        <IconButton label={t('Close (Esc)')} onClick={onClose}>
          <X size={17} />
        </IconButton>
      </header>

      {listing ? (
        <Conversations onOpen={show} />
      ) : (
        <>
          <div className="chat-scroll" ref={scroller} onScroll={(e) => (atEnd.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 40)}>
            {onPlan && session?.state === 'ready' && session.showWelcome && <Welcome />}
            {messages.map((m) => (
              <Message key={m.id} m={m} proposal={m.proposalId ? doc.proposals.find((p) => p.id === m.proposalId) : undefined} />
            ))}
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
            {!messages.length && <CleanPage ready={ready} canSend={canSend} onSend={send} onOpen={show} onAll={() => setListing(true)} />}
          </div>

          {busyIn && busyIn.id !== conversation?.id && (
            <div className="chat-elsewhere" role="status">
              <button type="button" onClick={() => show(busyIn.id)} title={t('Go to that conversation')}>
                {t('Answering “{title}”', { title: busyIn.title })}
              </button>
              <button type="button" className="btn small" onClick={() => api.chatCancel()}>
                {t('Stop')}
              </button>
            </div>
          )}
          <Composer
            view={chatGpt}
            clis={clis}
            focus={focus}
            answering={!!busyIn && busyIn.id === conversation?.id}
            canSend={canSend}
            onSend={(text) => {
              if (!isDrafting()) return
              send(text)
              setDraft({ text: '' })
            }}
          />
          <footer className="chat-foot">
            <Switch checked={settings.reviewChanges} onChange={(reviewChanges) => dispatch({ type: 'settings/update', patch: { reviewChanges } })} label={t('Ask first')} title={t('Ask before changing anything')} />
            {onPlan && session?.state === 'ready' && (
              <span>
                {t('Using ChatGPT plan')}
                <button type="button" className="link" onClick={() => api.openExternal(MANAGE_USAGE)}>
                  {t('Manage usage')}
                </button>
              </span>
            )}
          </footer>
        </>
      )}
    </aside>
  )
}

/** Nothing said yet: pick up something recent, or start from an idea. */
function CleanPage({ ready, canSend, onSend, onOpen, onAll }: { ready: boolean; canSend: boolean; onSend(text: string): void; onOpen(id: string): void; onAll(): void }) {
  const { doc } = useStore()
  const plan = usePlanner()
  const missed = useMissed()
  const recent = findConversations(doc.conversations)
  return (
    <div className="chat-clean">
      {recent.length > 0 && (
        <section aria-label={t('Continue')}>
          <h3>{t('Continue')}</h3>
          <ul>
            {recent.slice(0, RECENT).map((c) => (
              <li key={c.id} className="convo">
                <button type="button" className="convo-open" onClick={() => onOpen(c.id)}>
                  <ConversationLabel c={c} />
                </button>
              </li>
            ))}
          </ul>
          {recent.length > RECENT && (
            <button type="button" className="link" onClick={onAll}>
              {t('All conversations')}
            </button>
          )}
        </section>
      )}
      <div className="chat-ideas">
        {ready ? (
          IDEAS.map((s) => (
            <button key={s} type="button" disabled={!canSend} onClick={() => onSend(t(s))}>
              {t(s)}
            </button>
          ))
        ) : (
          <button type="button" onClick={() => plan.review()}>
            {t('Plan my week without AI')}
          </button>
        )}
        {missed > 0 && (
          <button type="button" onClick={() => plan.missed()}>
            {missed === 1 ? t('Move the study session I missed') : t('Move the {n} study sessions I missed', { n: missed })}
          </button>
        )}
      </div>
    </div>
  )
}
