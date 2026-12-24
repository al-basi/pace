import { describe, expect, it } from 'vitest'
import { defaultDoc } from '../src/core/defaults'
import { looseTodos, noteName, taskGroups } from '../src/core/notes'
import type { Note, Todo } from '../src/core/types'

const note = (id: string, text: string): Note => ({ id, text, createdAt: 1 })
const todo = (id: string, title: string, more: Partial<Todo> = {}): Todo => ({ id, title, createdAt: 1, ...more })
const doc = (notes: Note[], todos: Todo[]) => ({ ...defaultDoc('2026-12-24'), notes, todos })
const row = (d: ReturnType<typeof doc>, id: string) => taskGroups(d, '2026-12-24', 'Europe/Oslo').flatMap((g) => g.tasks).find((x) => x.id === id)

describe('a to-do that goes with a note', () => {
  it('says the name of a page, and the first words of an ordinary note', () => {
    expect(noteName('## Flat in **Lisbon**\nRent')).toBe('Flat in Lisbon')
    expect(noteName('\n- Ask Jonas about the lease\nmore')).toBe('Ask Jonas about the lease')
    expect(noteName('---\nRent and deposit')).toBe('Rent and deposit')
    expect(noteName('---')).toBe('---')
    expect(noteName('会議のメモ')).toBe('会議のメモ')
  })

  it('stays in the list with an ordinary note, and says which', () => {
    const d = doc([note('n', 'Jonas pays from May')], [todo('a', 'Call Jonas', { pageId: 'n' }), todo('b', 'Send the form', { pageId: 'n' })])
    expect(row(d, 'a')).toMatchObject({ about: { id: 'n', name: 'Jonas pays from May' } })
    expect(row(d, 'b')).toBeDefined()
  })

  it('goes with nothing once the note is gone', () => {
    expect(row(doc([], [todo('a', 'Call Jonas', { pageId: 'n' })]), 'a')).not.toHaveProperty('about')
  })
})

describe('taking a to-do that exists', () => {
  const todos = [todo('a', 'Call Jonas about rent'), todo('b', 'Call the bank', { pageId: 'n' }), todo('c', 'Call home', { doneAt: 2 }), todo('d', 'Call the dentist', { pageId: 'gone' })]
  const ids = (text: string) => looseTodos(text, todos, [note('n', 'Money')]).map((x) => x.id)
  it('offers the open ones that go with no note', () => expect(ids('call')).toEqual(['a', 'd']))
  it('asks for every word, in any order', () => expect(ids('rent JONAS')).toEqual(['a']))
  it('waits for three letters', () => expect(ids('ca')).toEqual([]))
})
