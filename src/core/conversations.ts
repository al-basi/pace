// The chat is a set of conversations, one per thing the user wanted. A new day
// starts a new one; the old ones stay findable. "New conversation" is the absence
// of an id, so an empty conversation can never be stored.

import { DAY, HOUR, dayKey } from './time'
import type { ChatMessage, Conversation, Doc } from './types'

const MAX_CONVERSATIONS = 200
const MAX_MESSAGES = 200
/** A night-time chat that runs past midnight is still the same chat. */
const QUIET = 4 * HOUR

export const lastAt = (c: Conversation): number => c.messages[c.messages.length - 1]?.at ?? c.startedAt

/** The first line the user wrote, cut at a word. */
export function titleFrom(m: Pick<ChatMessage, 'text' | 'images'>): string {
  const line = m.text.trim().split('\n')[0].replace(/\s+/g, ' ')
  if (!line) return m.images?.length ? 'A picture' : 'Conversation'
  if (line.length <= 46) return line.replace(/[.:,;]+$/, '')
  const cut = line.slice(0, 46)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 24 ? cut.lastIndexOf(' ') : 46).replace(/[.:,;]+$/, '')}…`
}

export const currentConversation = (doc: Pick<Doc, 'conversations' | 'ui'>): Conversation | null => doc.conversations.find((c) => c.id === doc.ui.conversationId) ?? null

export const isAnswering = (doc: Pick<Doc, 'conversations'>): boolean => doc.conversations.some((c) => c.messages.some((m) => m.pending))

/** Yesterday's conversation is not picked up by accident: true when opening the chat should offer a clean page. */
export function isOver(c: Conversation, now: number, tz: string): boolean {
  return !c.messages.some((m) => m.pending) && now - lastAt(c) > QUIET && dayKey(lastAt(c), tz) !== dayKey(now, tz)
}

/** Adds a message, starting the conversation if this is its first. */
export function addMessage(doc: Doc, conversationId: string, message: ChatMessage): Doc {
  const known = doc.conversations.some((c) => c.id === conversationId)
  const list = known ? doc.conversations : [...doc.conversations, { id: conversationId, title: titleFrom(message), startedAt: message.at, messages: [] }]
  const conversations = list.map((c) => (c.id === conversationId ? { ...c, messages: [...c.messages, message].slice(-MAX_MESSAGES) } : c))
  if (conversations.length > MAX_CONVERSATIONS) {
    const oldest = conversations.reduce((a, b) => (lastAt(b) < lastAt(a) ? b : a))
    conversations.splice(conversations.indexOf(oldest), 1)
  }
  return { ...doc, conversations, ui: { ...doc.ui, conversationId } }
}

/** The one endless chat of earlier versions, cut where the user came back on another day. */
export function splitHistory(messages: ChatMessage[], tz: string): Conversation[] {
  const out: Conversation[] = []
  for (const m of messages) {
    const last = out[out.length - 1]
    if (last && !(m.role === 'user' && isOver(last, m.at, tz))) last.messages.push(m)
    else out.push({ id: `c${m.id}`, title: titleFrom(m), startedAt: m.at, messages: [m] })
  }
  return out
}

/** Newest first. With a query, those whose title or messages contain every word of it. */
export function findConversations(list: Conversation[], query = ''): Conversation[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return list
    .filter((c) => {
      if (!words.length) return true
      const text = `${c.title}\n${c.messages.map((m) => m.text).join('\n')}`.toLowerCase()
      return words.every((w) => text.includes(w))
    })
    .sort((a, b) => lastAt(b) - lastAt(a))
}

/** Where a search hit is, when the title does not show it. */
export function snippet(c: Conversation, query: string): string {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w && !c.title.toLowerCase().includes(w))
  if (!words.length) return ''
  for (const m of c.messages) {
    const at = m.text.toLowerCase().indexOf(words[0])
    if (at < 0) continue
    const from = at < 16 ? 0 : m.text.lastIndexOf(' ', at - 12) + 1
    return `${from ? '…' : ''}${m.text.slice(from, from + 80).replace(/\s+/g, ' ').replace(/\*\*/g, '')}`
  }
  return ''
}

export type Age = 'Today' | 'Yesterday' | 'Last 7 days' | 'Earlier'

export function ageOf(c: Conversation, now: number, tz: string): Age {
  const day = dayKey(lastAt(c), tz)
  if (day === dayKey(now, tz)) return 'Today'
  if (day === dayKey(now - DAY, tz)) return 'Yesterday'
  return now - lastAt(c) < 7 * DAY ? 'Last 7 days' : 'Earlier'
}
