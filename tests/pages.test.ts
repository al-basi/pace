// What a page is, what its steps are, what is written about it, and the order on the desk.

import { describe, expect, it } from 'vitest'
import { aboutPage, deskPages, guessPage, isPage, pageName, pagesOf, progressOf, setPage, stepsOf, waitingSteps } from '../src/core/pages'
import type { Note, Todo } from '../src/core/types'

const note = (id: string, text: string, more: Partial<Note> = {}): Note => ({ id, text, createdAt: 1, ...more })
const todo = (id: string, title: string, more: Partial<Todo> = {}): Todo => ({ id, title, createdAt: 1, ...more })

describe('what a page is', () => {
  it('is a note whose first line is a heading, at any level', () => {
    expect(pageName('# Exchange to Lisbon\nAutumn next year.')).toBe('Exchange to Lisbon')
    expect(pageName('### The flat')).toBe('The flat')
    expect(pageName('\n\n  ## Money\nRent is 450.')).toBe('Money')
  })

  it('leaves an ordinary note alone', () => {
    expect(pageName('Exchange to Lisbon')).toBeUndefined()
    // "#topic" needs no space, so it is a topic and never a heading.
    expect(pageName('#exam bring the yellow sheet')).toBeUndefined()
    expect(pageName('- # not a heading')).toBeUndefined()
    expect(pageName('')).toBeUndefined()
    expect(pageName('#  \nwords')).toBeUndefined()
  })

  it('reads the name as words alone, with the marks off', () => {
    expect(pageName('# **Exchange** to `Lisbon`')).toBe('Exchange to Lisbon')
  })

  it('is made and unmade by the one line, and everything else stays as it was', () => {
    const text = 'Exchange to Lisbon\nAutumn next year.\n# Money'
    const made = setPage(text, true)
    expect(made).toBe('# Exchange to Lisbon\nAutumn next year.\n# Money')
    expect(setPage(made, false)).toBe(text)
    expect(setPage(made, true)).toBe(made)
    expect(setPage(text, false)).toBe(text)
    expect(setPage('- buy milk', true)).toBe('# buy milk')
    expect(setPage('   ', true)).toBe('   ')
  })

  it('finds the pages among the notes', () => {
    const notes = [note('a', '# Plan'), note('b', 'loose'), note('c', '## Flat with Jonas\nViewing on Thursday')]
    expect(pagesOf(notes).map((p) => p.name)).toEqual(['Plan', 'Flat with Jonas'])
    expect(isPage(notes[1])).toBe(false)
  })
})

describe('the steps of a page', () => {
  const steps = [
    todo('late', 'Hand in the application', { pageId: 'p', dueOn: '2027-01-10' }),
    todo('loose2', 'Ask about housing', { pageId: 'p', createdAt: 20 }),
    todo('done', 'Talk to the adviser', { pageId: 'p', doneAt: 5 }),
    todo('soon', 'Send the health form', { pageId: 'p', dueOn: '2026-12-30' }),
    todo('loose1', 'Read both course lists', { pageId: 'p', createdAt: 10 }),
    todo('other', 'Nothing to do with it')
  ]

  it('stand in order: by day, then as they were added, with the finished ones at the foot', () => {
    expect(stepsOf('p', steps).map((x) => x.id)).toEqual(['soon', 'late', 'loose1', 'loose2', 'done'])
    expect(stepsOf('nowhere', steps)).toEqual([])
  })

  it('say how far the page has come, and what comes next', () => {
    const far = progressOf(stepsOf('p', steps))
    expect([far.done, far.total]).toEqual([1, 5])
    expect(far.next?.id).toBe('soon')
    expect(progressOf([]).next).toBeUndefined()
  })

  it('wait on the page when they have no day, all but the first', () => {
    const pages = pagesOf([note('p', '# Exchange')])
    expect([...waitingSteps(steps, pages)]).toEqual(['loose2'])
    // Ticking the first brings the next.
    const after = steps.map((x) => (x.id === 'loose1' ? { ...x, doneAt: 9 } : x))
    expect([...waitingSteps(after, pages)]).toEqual([])
  })

  it('ignores a step whose page is gone or is no longer a page', () => {
    expect([...waitingSteps(steps, pagesOf([note('p', 'Exchange, written flat')]))]).toEqual([])
    expect([...waitingSteps(steps, [])]).toEqual([])
  })
})

describe('what is written about a page', () => {
  const page = pagesOf([note('p', '# Exchange to Lisbon\nAutumn next year.')])[0]

  it('is what points at it and what says its name in full', () => {
    const notes = [
      page.note,
      note('tied', 'The board meets in February', { pageId: 'p', createdAt: 9 }),
      note('named', 'Holm said the exchange to Lisbon needs two names', { createdAt: 8 }),
      note('part', 'Lisbon is cheaper than Vienna', { createdAt: 7 }),
      note('inside', 'The exchange-to-lisbonish thing', { createdAt: 6 })
    ]
    expect(aboutPage(page, notes).map((n) => n.id)).toEqual(['tied', 'named'])
  })

  it('never counts the page itself, and never a short name', () => {
    const short = pagesOf([note('s', '# Oil\nNotes')])[0]
    expect(aboutPage(short, [short.note, note('x', 'buy oil for the bike')])).toEqual([])
  })

  it('reads a name through its accents and its case', () => {
    const p = pagesOf([note('p', '# \u00d8ving 4')])[0]
    expect(aboutPage(p, [p.note, note('x', 'Started on oving 4 today')]).map((n) => n.id)).toEqual(['x'])
  })
})

describe('the guess of a page', () => {
  const pages = pagesOf([note('p', '# Exchange to Lisbon'), note('q', '# Flat with Jonas')])

  it('is the page whose name the line says, or whose topic it wears', () => {
    expect(guessPage('Ask Holm about the exchange to Lisbon', pages)?.note.id).toBe('p')
    expect(guessPage('Viewing at five #FlatWithJonas', pages)?.note.id).toBe('q')
    expect(guessPage('nothing in particular', pages)).toBeUndefined()
    expect(guessPage('', pages)).toBeUndefined()
    expect(guessPage('Exchange to Lisbon', [])).toBeUndefined()
  })
})

describe('the order of the pages on the desk', () => {
  const notes = [
    note('dated', '# Exchange to Lisbon', { createdAt: 1 }),
    note('pinned', '# The half marathon', { createdAt: 2, pinned: true }),
    note('old', '# Driving licence', { createdAt: 3 }),
    note('fresh', '# Summer job', { createdAt: 4 }),
    note('said', 'The driving licence test is in March', { createdAt: 100 })
  ]
  const todos = [
    todo('a', 'Renew the passport', { pageId: 'dated', dueOn: '2027-06-02' }),
    todo('b', 'Send the form', { pageId: 'dated', dueOn: '2027-01-10', doneAt: 3 }),
    todo('c', 'Three runs a week', { pageId: 'pinned' })
  ]

  it('puts a day first, then what is pinned, then what was written about lately', () => {
    const rows = deskPages(pagesOf(notes), todos, notes)
    expect(rows.map((r) => r.page.note.id)).toEqual(['dated', 'pinned', 'old', 'fresh'])
    expect(rows[0]).toMatchObject({ done: 1, total: 2 })
    expect(rows[0].next?.id).toBe('a')
  })

  it('says nothing when there are no pages at all', () => {
    expect(deskPages([], todos, notes)).toEqual([])
  })
})
