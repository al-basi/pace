// A key press must show within 50 ms with 500 notes kept, and finding must not have
// grown slower than it was. Both of these run again on every letter typed.

import { describe, expect, it } from 'vitest'
import { noteLectures, noteWords, relatedNotes } from '../src/core/desk'
import { search } from '../src/core/search'
import type { Doc, Note, Todo } from '../src/core/types'

const many = (n: number, topic = ' #exam'): Note[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    text: `Lecture ${i} on gradients and matrices${topic}\nMore words about linear algebra and eigenvalues ${i}`,
    createdAt: 1_700_000_000_000 + i * 60_000,
    subjectId: `s${i % 6}`
  }))

describe('what goes with a note', () => {
  it('is worked out within a key press with 500 notes that share a topic', () => {
    const notes = many(500)
    const words = noteWords(notes)
    const lectures = noteLectures(notes, [])
    const t0 = performance.now()
    relatedNotes(notes[250], notes, words, lectures)
    const took = performance.now() - t0
    expect(took).toBeLessThan(50)
  })

  it('is worked out within a key press with 2000 of them', () => {
    const notes = many(2000)
    const words = noteWords(notes)
    const t0 = performance.now()
    relatedNotes(notes[1000], notes, words, new Map())
    expect(performance.now() - t0).toBeLessThan(120)
  })

  it('still only brings up a topic that few notes share', () => {
    const notes: Note[] = [
      { id: 'a', text: 'eigenvalues of a wide matrix #linalg', createdAt: 3, subjectId: 's1' },
      { id: 'b', text: 'the same trick again #linalg', createdAt: 2, subjectId: 's2' },
      ...many(20, ' #exam')
    ]
    const out = relatedNotes(notes[0], notes, noteWords(notes))
    expect(out.map((r) => r.note.id)).toContain('b')
    // Every note has #exam, so sharing it says nothing about any two of them.
    expect(out.every((r) => r.why !== '#exam')).toBe(true)
  })
})

describe('Ctrl+K', () => {
  const notes = many(2000, '')
  const todos: Todo[] = Array.from({ length: 200 }, (_, i) => ({ id: `t${i}`, title: `Read chapter ${i}`, createdAt: 1 }))
  const doc = { notes, todos, subjects: [] } as unknown as Pick<Doc, 'notes' | 'todos' | 'subjects'>

  it('answers a word that nothing has within 50 ms', () => {
    const t0 = performance.now()
    search('zzzqqq', { doc, occurrences: [], now: Date.now() })
    expect(performance.now() - t0).toBeLessThan(50)
  })

  it('still finds a word that was spelled wrong', () => {
    const hits = search('gradiants', { doc, occurrences: [], now: Date.now() })
    expect(hits[0]?.title).toContain('gradients')
  })
})
