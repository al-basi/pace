import { describe, expect, it } from 'vitest'
import { sanitizeDoc } from '../src/core/backup'
import { classIcon, classLetters, firstGrapheme, readClassIcon, suggestGlyph } from '../src/core/class-icon'
import { ageOf, currentConversation, findConversations, isOver, snippet, titleFrom } from '../src/core/conversations'
import { defaultDoc } from '../src/core/defaults'
import { reduce } from '../src/core/reducer'
import { DAY, HOUR } from '../src/core/time'
import type { ChatMessage, Doc } from '../src/core/types'

const tz = 'Europe/Oslo'
const noon = Date.UTC(2026, 9, 6, 10)
let n = 0
const msg = (text: string, at: number, role: ChatMessage['role'] = 'user'): ChatMessage => ({ id: `m${++n}`, role, text, at })
const say = (doc: Doc, conversationId: string, ...list: ChatMessage[]) => list.reduce((d, message) => reduce(d, { type: 'chat/add', conversationId, message }), doc)

describe('conversations', () => {
  it('start with their first message, named after it, and become the current one', () => {
    const doc = say(defaultDoc('2026-10-06'), 'a', msg('Plan my week around my unreviewed lectures, please and thanks', noon))
    expect(currentConversation(doc)).toMatchObject({ id: 'a', startedAt: noon, title: 'Plan my week around my unreviewed lectures…' })
  })

  it('an answer can keep streaming into a conversation the user has left', () => {
    let doc = say(defaultDoc('2026-10-06'), 'a', msg('One', noon), { ...msg('', noon, 'assistant'), id: 'answer', pending: true })
    doc = reduce(doc, { type: 'chat/open', conversationId: null })
    doc = reduce(doc, { type: 'chat/patch', id: 'answer', patch: { text: 'Done', pending: false } })
    expect(currentConversation(doc)).toBeNull()
    expect(doc.conversations[0].messages[1]).toMatchObject({ text: 'Done', pending: false })
  })

  it('one that is being answered cannot be deleted', () => {
    const doc = say(defaultDoc('2026-10-06'), 'a', msg('One', noon), { ...msg('', noon, 'assistant'), id: 'answer', pending: true })
    expect(reduce(doc, { type: 'chat/remove', conversationId: 'a' })).toBe(doc)
    const answered = reduce(doc, { type: 'chat/patch', id: 'answer', patch: { text: 'Done', pending: false } })
    expect(reduce(answered, { type: 'chat/remove', conversationId: 'a' }).conversations).toEqual([])
  })

  it('a deleted one can be put back after others have moved on', () => {
    const start = say(say(defaultDoc('2026-10-06'), 'a', msg('One', noon)), 'b', msg('Two', noon))
    const gone = reduce(reduce(start, { type: 'chat/open', conversationId: 'a' }), { type: 'chat/remove', conversationId: 'a' })
    expect(gone.ui.conversationId).toBeNull()
    const later = say(gone, 'b', msg('More', noon + 1))
    const back = reduce(later, { type: 'chat/restore', conversation: start.conversations[0] })
    expect(back.conversations.map((c) => [c.id, c.messages.length]).sort()).toEqual([['a', 1], ['b', 2]])
  })

  it('is over on a new day, but not when a late night runs past midnight', () => {
    const c = say(defaultDoc('2026-10-06'), 'a', msg('Hi', Date.UTC(2026, 9, 6, 21, 50))).conversations[0]
    expect(isOver(c, Date.UTC(2026, 9, 6, 22, 30), tz)).toBe(false)
    expect(isOver(c, Date.UTC(2026, 9, 7, 6), tz)).toBe(true)
    expect(isOver(say(defaultDoc('2026-10-06'), 'a', msg('Hi', noon - 8 * HOUR)).conversations[0], noon, tz)).toBe(false)
  })

  it('are found by what was said, newest first', () => {
    let doc = say(defaultDoc('2026-10-06'), 'old', msg('Exam plan', noon - 3 * DAY), msg('Start with Fourier series', noon - 3 * DAY, 'assistant'))
    doc = say(doc, 'new', msg('Move my run', noon))
    expect(findConversations(doc.conversations).map((c) => c.id)).toEqual(['new', 'old'])
    expect(findConversations(doc.conversations, 'fourier exam').map((c) => c.id)).toEqual(['old'])
    expect(doc.conversations.map((c) => ageOf(c, noon, tz))).toEqual(['Last 7 days', 'Today'])
  })

  it('show where a word was said, unless the title already does', () => {
    const [c] = say(defaultDoc('2026-10-06'), 'a', msg('Exam plan', noon), msg('Take it slowly at first. Then **Fourier** series on Tuesday.', noon, 'assistant')).conversations
    expect(snippet(c, 'exam')).toBe('')
    expect(snippet(c, 'exam fourier')).toBe('…first. Then Fourier series on Tuesday.')
  })

  it('names a message with only a picture', () => {
    expect(titleFrom({ text: ' ', images: ['a.png'] })).toBe('A picture')
  })

  it('the single chat of earlier versions is cut by day, with nothing lost', () => {
    const chat = [msg('Monday', noon), msg('Answer', noon + 1000, 'assistant'), msg('Tuesday', noon + DAY), msg('Answer', noon + DAY + 1000, 'assistant')]
    const { conversations: _, ...old } = defaultDoc('2026-10-06')
    const doc = sanitizeDoc({ ...old, chat }, '2026-10-08')
    expect(doc.conversations.map((c) => c.title)).toEqual(['Monday', 'Tuesday'])
    expect(doc.conversations.flatMap((c) => c.messages.map((m) => m.id))).toEqual(chat.map((m) => m.id))
    expect(sanitizeDoc(JSON.parse(JSON.stringify(doc)), '2026-10-08').conversations).toEqual(doc.conversations)
  })
})

describe('class icons', () => {
  it('suggest a symbol from the name, in both languages', () => {
    const of = (name: string, code = 'X1') => suggestGlyph({ code, name })
    expect(of('Matematikk 3')).toBe('sigma')
    expect(of('Algoritmer og datastrukturer')).toBe('network')
    expect(of('Kommunikasjon – Tjenester og nett')).toBe('radio')
    expect(of('Introduction to Psychology')).toBe('brain')
    expect(of('Party planning')).toBeNull()
    expect(of('Computer networks')).toBe('radio')
    expect(of('', 'MATH1100')).toBe('sigma')
    expect(of('', 'TMA4100')).toBe('sigma')
    expect(of('', 'COMP2200')).toBe('code')
    expect(of('', 'PHYS 125')).toBe('atom')
    expect(of('', 'QZX100')).toBeNull()
  })

  it('a choice wins over the suggestion, letters included', () => {
    const s = { code: 'MATH1100', name: 'Matematikk 1' }
    expect(classIcon(s)).toEqual({ kind: 'glyph', name: 'sigma' })
    expect(classIcon({ ...s, icon: { kind: 'letters' } })).toEqual({ kind: 'letters' })
    expect(classLetters('MATH1100')).toBe('MA')
  })

  it('keep the emoji an earlier version stored, and drop what is not an icon', () => {
    expect(readClassIcon(undefined, '📐')).toEqual({ kind: 'emoji', value: '📐' })
    expect(readClassIcon({ kind: 'glyph', name: 'nope' })).toBeUndefined()
    expect(readClassIcon({ kind: 'picture', dataUrl: 'https://example.com/a.png' })).toBeUndefined()
    expect(readClassIcon({ kind: 'picture', dataUrl: 'data:image/svg+xml;base64,AAAA' })).toBeUndefined()
    expect(firstGrapheme('👩‍🔬👩‍🔬')).toBe('👩‍🔬')
  })
})
