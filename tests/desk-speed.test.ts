// A key press must show within 50 ms with 500 notes kept, and finding must not have
// grown slower than it was. Both of these run again on every letter typed.

import { describe, expect, it } from 'vitest'
import { findNotes, noteLectures, noteWords, relatedNotes } from '../src/core/desk'
import { search } from '../src/core/search'
import type { Doc, Note, Todo } from '../src/core/types'

const many = (n: number, topic = ' #exam'): Note[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    text: `Lecture ${i} on gradients and matrices${topic}\nMore words about linear algebra and eigenvalues ${i}`,
    createdAt: 1_700_000_000_000 + i * 60_000,
    subjectId: `s${i % 6}`
  }))

/** The best of five: a machine busy with other things makes one run slow, never all of them. */
const best = (run: () => void): number =>
  Math.min(
    ...Array.from({ length: 5 }, () => {
      const t0 = performance.now()
      run()
      return performance.now() - t0
    })
  )

describe('what goes with a note', () => {
  it('is worked out within a key press with 500 notes that share a topic', () => {
    const notes = many(500)
    const words = noteWords(notes)
    const lectures = noteLectures(notes, [])
    expect(best(() => relatedNotes(notes[250], notes, words, lectures))).toBeLessThan(50)
  })

  it('is worked out within a key press with 2000 of them', () => {
    const notes = many(2000)
    const words = noteWords(notes)
    expect(best(() => relatedNotes(notes[1000], notes, words, new Map()))).toBeLessThan(120)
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

  // A clock reading alone says more about what else the machine is doing, so the word that
  // is nowhere is timed against the same search for a word that is, in the same run.
  const took = (query: string) => {
    const t0 = performance.now()
    for (let i = 0; i < 3; i++) search(query, { doc, occurrences: [], now: Date.now() })
    return (performance.now() - t0) / 3
  }

  it('answers a word that nothing has about as fast as one that something has', () => {
    const hit = Math.min(took('gradients'), took('gradients'))
    const miss = Math.min(took('zzzqqq'), took('zzzqqq'))
    expect(miss).toBeLessThan(hit * 3)
  })

  it('answers the first letters of a word as fast as the whole word', () => {
    const whole = Math.min(took('gradients'), took('gradients'))
    const start = Math.min(took('gra'), took('gra'))
    expect(start).toBeLessThan(whole * 3)
  })

  it('still finds a word that was spelled wrong', () => {
    const hits = search('gradiants', { doc, occurrences: [], now: Date.now() })
    expect(hits[0]?.title).toContain('gradients')
  })
})

describe('one rule for folding a word', () => {
  it('folds the same way wherever a word is lit up', async () => {
    const desk = await import('../src/core/desk')
    const paper = await import('../src/core/paper')
    // The desk lights a word by handing the sheet the folded words it looked for.
    for (const word of ['\u00d8ving', 'L\u00e6re', 'Stra\u00dfe', 'Caf\u00e9']) expect(paper.fold(word)).toBe(desk.fold(word))
  })
})

describe('finding in a script that writes without spaces', () => {
  it('finds a word inside a run of Japanese', () => {
    const notes: Note[] = [
      { id: 'a', text: '\u8a66\u9a13\u306e\u52c9\u5f37', createdAt: 2 },
      { id: 'b', text: 'nothing to do with it', createdAt: 1 }
    ]
    expect(findNotes('\u52c9\u5f37', notes, [], Date.now()).map((f) => f.note.id)).toEqual(['a'])
  })

  it('still does not find two letters in the middle of an English word', () => {
    const notes: Note[] = [{ id: 'a', text: 'the band played', createdAt: 1 }]
    expect(findNotes('an', notes, [], Date.now())).toEqual([])
  })
})
