// A key press must show within 50 ms with 500 notes kept, and finding must not have
// grown slower than it was. Both of these run again on every letter typed.

import { describe, expect, it } from 'vitest'
import { findNotes, noteLectures, noteWords, relatedNotes } from '../src/core/desk'
import { aboutPages, carryName, deskPages, guessPage, pageByName, pagesOf, waitingSteps } from '../src/core/pages'
import { search } from '../src/core/search'
import type { Doc, Note, Todo } from '../src/core/types'

const many = (n: number, topic = ' #exam'): Note[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    text: `Lecture ${i} on gradients and matrices${topic}\nMore words about linear algebra and eigenvalues ${i}`,
    createdAt: 1_700_000_000_000 + i * 60_000,
    subjectId: `s${i % 6}`
  }))

/**
 * The best run, tried for up to three seconds or until one is quick enough. Whatever else
 * the machine does makes some runs slow, but work that takes too long is never quick. `npm test`
 * runs this file after the others: a crowd of tests starting at once slows everything fourfold.
 */
function best(enough: number, run: () => void): number {
  let least = Infinity
  for (const start = performance.now(); least >= enough && performance.now() - start < 3000; ) {
    const t0 = performance.now()
    run()
    least = Math.min(least, performance.now() - t0)
  }
  return least
}

describe('what goes with a note', () => {
  it('is worked out within a key press with 500 notes that share a topic', () => {
    const notes = many(500)
    const words = noteWords(notes)
    const lectures = noteLectures(notes, [])
    expect(best(50, () => relatedNotes(notes[250], notes, words, lectures))).toBeLessThan(50)
  })

  it('is worked out within a key press with 2000 of them', () => {
    const notes = many(2000)
    const words = noteWords(notes)
    expect(best(120, () => relatedNotes(notes[1000], notes, words, new Map()))).toBeLessThan(120)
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
  const notes = many(500, '')
  const todos: Todo[] = Array.from({ length: 200 }, (_, i) => ({ id: `t${i}`, title: `Read chapter ${i}`, createdAt: 1 }))
  const doc = { notes, todos, subjects: [] } as unknown as Pick<Doc, 'notes' | 'todos' | 'subjects'>

  // A word that is nowhere, or spelled wrong, is held against every word of every note.
  it.each(['gradients', 'gra', 'gradiants', 'formulashet', 'zzzqqq'])('answers "%s" within a key press with 500 notes', (query) => {
    expect(best(50, () => search(query, { doc, occurrences: [], now: Date.now() }))).toBeLessThan(50)
  })

  it('still finds a word that was spelled wrong', () => {
    const hits = search('gradiants', { doc, occurrences: [], now: Date.now() })
    expect(hits[0]?.title).toContain('gradients')
  })
})

describe('the pages on the desk', () => {
  const pages: Note[] = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, text: `# Plan number ${i} for the year\nWhat it is about`, createdAt: 1_700_000_000_000 + i }))
  const notes = [...pages, ...many(500, ' #exam')]
  const todos: Todo[] = Array.from({ length: 1000 }, (_, i) => ({
    id: `t${i}`,
    title: `Step ${i}`,
    createdAt: i,
    ...(i % 3 ? {} : { pageId: `p${i % 30}` }),
    ...(i % 5 ? {} : { dueOn: '2027-03-01' })
  }))

  it('is worked out within a key press with 30 pages, 500 notes and 1000 to-dos', () => {
    expect(best(50, () => deskPages(pagesOf(notes), todos, notes))).toBeLessThan(50)
  })

  it('knows which steps wait on their page within a key press', () => {
    expect(best(50, () => waitingSteps(todos, pagesOf(notes)))).toBeLessThan(50)
  })

  it('guesses the page of a line being typed within a key press', () => {
    const made = pagesOf(notes)
    expect(best(50, () => guessPage('ask about plan number 7 for the year before Friday', made))).toBeLessThan(50)
  })
})

describe('notes that link to a page', () => {
  // Every note links one page by name, which is what a second brain looks like after a term.
  const pages: Note[] = Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, text: `# Plan number ${i} for the year\nWhat it is about`, createdAt: 1_700_000_000_000 + i }))
  const linking = many(500, '').map((n, i) => ({ ...n, text: `${n.text}\nSee [[Plan number ${i % 100} for the year]].` }))
  const notes = [...pages, ...linking]

  // The notes are copied inside the run, so none of them is read from the last time round:
  // this is what the first look at a note costs, not what the second one does.
  const cold = () => notes.map((n) => ({ ...n }))

  it('reads what is written about 100 pages within a key press, the first time too', () => {
    expect(best(50, () => aboutPages(pagesOf(cold()), cold()))).toBeLessThan(50)
  })

  it('finds the page a link opens within a key press', () => {
    const made = pagesOf(notes)
    expect(best(50, () => pageByName('Plan number 73 for the year', made))).toBeLessThan(50)
  })

  it('carries the links of a renamed page within a key press', () => {
    const renamed = notes.map((n) => (n.id === 'p7' ? { ...n, text: '# The seventh plan\nWhat it is about' } : n))
    expect(best(50, () => carryName(renamed, 'p7', 'Plan number 7 for the year'))).toBeLessThan(50)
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
