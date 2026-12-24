// What a page is, what its steps are, what is written about it, and the order on the desk.

import { describe, expect, it } from 'vitest'
import { makeBackup, readBackup, sanitizeDoc } from '../src/core/backup'
import { defaultDoc } from '../src/core/defaults'
import { findNotes, piles } from '../src/core/desk'
import { taskGroups } from '../src/core/notes'
import { aboutPage, aboutPages, dayOfTodo, deskPages, guessPage, isPage, linkTo, madeOf, pageByName, pageName, pagesOf, progressOf, setPage, stepsOf, waitingSteps } from '../src/core/pages'
import { reduce, type Action } from '../src/core/reducer'
import { search } from '../src/core/search'
import { runTool } from '../src/core/tools'
import { travel } from '../src/core/undo'
import type { Doc, LocalEvent, Note, Todo } from '../src/core/types'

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

  it('never counts another page, whether or not it was asked about', () => {
    const notes = [
      note('ex', '# Exchange next autumn\nLisbon or Vienna.'),
      note('money', '# Money this year\nExchange next autumn costs the most.', { createdAt: 2 }),
      note('said', 'Holm says the exchange next autumn needs two names', { createdAt: 3 })
    ]
    // Only "ex" is asked about, so "money" is not among the pages handed in. It is a plan all the
    // same, and a plan that names another is not a line written under it.
    expect(aboutPage(pagesOf(notes)[0], notes).map((n) => n.id)).toEqual(['said'])
  })

  it('reads a name through its accents and its case', () => {
    const p = pagesOf([note('p', '# \u00d8ving 4')])[0]
    expect(aboutPage(p, [p.note, note('x', 'Started on oving 4 today')]).map((n) => n.id)).toEqual(['x'])
  })

  it('counts a link however short the name is, and from another page too', () => {
    const short = pagesOf([note('s', '# Oil\nWhat the bike needs')])[0]
    const notes = [
      short.note,
      note('linked', 'Bought [[Oil]] today', { createdAt: 9 }),
      note('plan', '# The bike\nService in May. See [[oil]].', { createdAt: 8 }),
      note('said', 'buy oil for the bike', { createdAt: 7 })
    ]
    // "Oil" is too short to be found in passing words, but a link was written on purpose.
    expect(aboutPage(short, notes).map((n) => n.id)).toEqual(['linked', 'plan'])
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

  it('is the longest name the line says, not the page that was written first', () => {
    const nested = pagesOf([note('short', '# Flat'), note('whole', '# Flat in Lisbon')])
    expect(guessPage('Ring about the flat in Lisbon viewing', nested)?.note.id).toBe('whole')
    expect(guessPage('Ring about the flat in Lisbon viewing', [...nested].reverse())?.note.id).toBe('whole')
    expect(guessPage('The flat is too dear', nested)?.note.id).toBe('short')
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
    // Every step done, and nothing with work left stands behind it.
    const over = [{ id: 'over', text: '# Over', createdAt: 99 }, { id: 'open', text: '# Open', createdAt: 1 }]
    const ticked = [{ id: 's', title: 'x', createdAt: 1, doneAt: 2, pageId: 'over' }]
    expect(deskPages(pagesOf(over), ticked, over).map((r) => r.page.note.id)).toEqual(['open', 'over'])
  })

  it('does not take another plan for something written about this one', () => {
    const two = [
      note('ex', '# Exchange next autumn', { createdAt: 1 }),
      note('flat', '# Flat with Jonas', { createdAt: 2 }),
      // Dated, so the desk places it by its day and never asks what is written about it. It still
      // says the other page's name, and that must not make the other page look freshly written about.
      note('money', '# Money this year\nExchange next autumn costs the most.', { createdAt: 500 })
    ]
    const dated = [todo('m', 'Set the budget', { pageId: 'money', dueOn: '2027-02-01' })]
    expect(deskPages(pagesOf(two), dated, two).map((r) => r.page.note.id)).toEqual(['money', 'flat', 'ex'])
  })
})

describe('a step that was put in the calendar', () => {
  const TODAY = '2026-12-24'
  const TZ = 'Europe/Oslo'
  const day = (date: string, id: string): LocalEvent => ({ id, calendarId: 'c', title: 'Work on it', start: 0, end: 0, allDay: true, date, endDate: date })
  const pages = pagesOf([note('p', '# Exchange next autumn')])
  const steps = [
    todo('s1', 'Ask whether the language test is needed', { pageId: 'p', createdAt: 10 }),
    todo('s2', 'Fill the form in', { pageId: 'p', createdAt: 20, eventId: 'now' }),
    todo('s3', 'Renew the passport', { pageId: 'p', createdAt: 30 })
  ]
  const events = [day(TODAY, 'now'), day('2026-12-01', 'gone')]
  const dayOf = dayOfTodo(events, TODAY, TZ)

  it('has a day, so it stands in the list and is not the one undated step', () => {
    expect([...waitingSteps(steps, pages, dayOf)]).toEqual(['s3'])
    expect(dayOf(steps[1])).toBe(TODAY)
  })

  it('counts as no day once that day is behind, or the event is gone', () => {
    const past = steps.map((x) => (x.id === 's2' ? { ...x, eventId: 'gone' } : x))
    expect([...waitingSteps(past, pages, dayOf)]).toEqual(['s2', 's3'])
    const lost = steps.map((x) => (x.id === 's2' ? { ...x, eventId: 'never-was' } : x))
    expect([...waitingSteps(lost, pages, dayOf)]).toEqual(['s2', 's3'])
  })

  it('stands with the dated steps on the page, and is what comes next on the desk', () => {
    expect(stepsOf('p', steps, dayOf).map((x) => x.id)).toEqual(['s2', 's1', 's3'])
    const notes = [pages[0].note]
    const row = deskPages(pages, steps, notes, dayOf)[0]
    expect(row.next?.id).toBe('s2')
    expect([row.done, row.total]).toEqual([0, 3])
  })

  it('reaches the to-do list under its day, with the next undated one', () => {
    const doc: Doc = { ...defaultDoc(TODAY), notes: [pages[0].note], todos: steps, events }
    const groups = taskGroups(doc, TODAY, TZ)
    expect(groups.find((g) => g.id === 'today')?.tasks.map((x) => x.id)).toEqual(['s2'])
    expect(groups.find((g) => g.id === 'open')?.tasks.map((x) => x.id)).toEqual(['s1'])
  })
})

describe('the two fields a page is tied with', () => {
  const TODAY = '2026-12-22'
  const base = (): Doc => ({ ...defaultDoc(TODAY), notes: [note('p', '# Exchange to Lisbon\nAutumn next year.')], todos: [todo('t', 'Renew the passport', { pageId: 'p' })] })
  const run = (doc: Doc, ...actions: Action[]) => actions.reduce(reduce, doc)

  it('survives being written out and read back', () => {
    const doc = { ...base(), notes: [...base().notes, note('n', 'The board meets in February', { pageId: 'p' })] }
    const back = readBackup(JSON.stringify(makeBackup(doc, {}, 1)), TODAY).doc
    expect(back.todos[0].pageId).toBe('p')
    expect(back.notes[1].pageId).toBe('p')
  })

  it('leaves a document written before pages exactly as it was', () => {
    const old = { ...defaultDoc(TODAY), notes: [note('n', 'plain')], todos: [todo('t', 'plain')] }
    const back = sanitizeDoc(JSON.parse(JSON.stringify(old)), TODAY)
    expect(back).toEqual(old)
    expect('pageId' in back.notes[0]).toBe(false)
    expect('pageId' in back.todos[0]).toBe(false)
  })

  it('is set and taken away through the reducer', () => {
    const tied = run(base(), { type: 'note/update', id: 'p', patch: { pageId: undefined } }, { type: 'todo/update', id: 't', patch: { pageId: undefined } })
    expect(tied.todos[0].pageId).toBeUndefined()
    const again = run(tied, { type: 'todo/update', id: 't', patch: { pageId: 'p' } })
    expect(again.todos[0].pageId).toBe('p')
  })

  it('leaves the steps and the notes behind when the page is deleted, and undo brings the ties back', () => {
    const doc = base()
    const gone = reduce(doc, { type: 'note/remove', id: 'p' })
    expect(gone.todos[0].pageId).toBe('p')
    // Nothing points at a page any more, so nothing is shown as one.
    expect(pagesOf(gone.notes)).toEqual([])
    expect([...waitingSteps(gone.todos, pagesOf(gone.notes))]).toEqual([])
    const back = travel(run(gone, { type: 'todo/add', todo: todo('later', 'Something else', { createdAt: 9 }) }), gone, doc)
    expect(back.notes.map((n) => n.id)).toEqual(['p'])
    expect(stepsOf('p', back.todos).map((x) => x.id)).toEqual(['t'])
    expect(back.todos.map((x) => x.id)).toEqual(['t', 'later'])
  })

  it('tells the assistant which page a note and a to-do belong to, and nothing more', () => {
    const doc = { ...base(), notes: [...base().notes, note('n', 'Holm said he would write it', { pageId: 'p' }), note('loose', 'no page')] }
    const out = runTool('get_notes', {}, { doc, feeds: {}, now: 1, source: 'test', addProposal: () => 'pending' }) as { todos: object[]; notes: object[] }
    expect(out.todos[0]).toMatchObject({ title: 'Renew the passport', page: 'Exchange to Lisbon' })
    expect(out.notes.find((n) => (n as { text: string }).text === 'no page')).not.toHaveProperty('page')
    // A tie to a note that is gone is not an error, it is simply not a tie.
    const orphan = { ...doc, notes: doc.notes.filter((n) => n.id !== 'p') }
    const after = runTool('get_notes', {}, { doc: orphan, feeds: {}, now: 1, source: 'test', addProposal: () => 'pending' }) as { todos: object[] }
    expect(after.todos[0]).not.toHaveProperty('page')
  })

  it('keeps the name of a page out of a step when the notes are private', () => {
    const doc = { ...base(), notes: [...base().notes, note('n', 'Holm said he would write it', { pageId: 'p' })] }
    const closed = { ...doc, settings: { ...doc.settings, shareNotes: false } }
    const out = runTool('get_notes', {}, { doc: closed, feeds: {}, now: 1, source: 'test', addProposal: () => 'pending' }) as { todos: object[]; notes: object[] }
    // The name of a page is the first line of a note. Private is private, through a step as well.
    expect(out.notes).toEqual([])
    expect(out.todos[0]).toMatchObject({ title: 'Renew the passport' })
    expect(JSON.stringify(out)).not.toContain('Exchange to Lisbon')
  })
})

describe('pages of the same name', () => {
  it('are told apart by when they were made, and by the year or the time where it takes that', () => {
    const on = (iso: string) => ({ createdAt: Date.parse(iso) })
    const made = (...list: ReturnType<typeof note>[]) => Object.fromEntries(madeOf(pagesOf(list), 'UTC'))
    expect(made(note('a', '# Flat', on('2026-11-03T10:00Z')), note('b', '# flat', on('2026-12-20T10:00Z')), note('c', '# Exchange'))).toEqual({ a: '3 Nov', b: '20 Dec' })
    expect(made(note('a', '# Exam', on('2025-11-03T10:00Z')), note('b', '# Exam', on('2026-11-03T10:00Z')))).toEqual({ a: '3 Nov 2025', b: '3 Nov 2026' })
    expect(made(note('a', '# Flat', on('2026-11-03T10:00Z')), note('b', '# Flat', on('2026-11-03T12:30Z')))).toEqual({ a: '3 Nov 10:00', b: '3 Nov 12:30' })
  })
  it('leave the lines of a pile to the other notes', () => {
    const [loose] = piles([note('p', '# Flat', { createdAt: 9 }), note('n', 'Milk', { createdAt: 1 })], [])
    expect(loose.notes.map((n) => n.id)).toEqual(['n', 'p'])
  })

  it('give a link to the one that had the name first', () => {
    const pages = pagesOf([note('new', '# Flat', { createdAt: 9 }), note('old', '# flat', { createdAt: 2 }), note('other', '# Money', { createdAt: 1 })])
    expect(pageByName('Flat', pages)?.note.id).toBe('old')
    // Case and accents are read the way every other name here is read.
    expect(pageByName(' FLAT ', pages)?.note.id).toBe('old')
    expect(pageByName('Nothing', pages)).toBeUndefined()
    expect(pageByName('   ', pages)).toBeUndefined()
  })
})

describe('a page that is renamed', () => {
  const TODAY2 = '2026-12-22'
  const notes = [
    note('p', '# Money\nRent is 450.'),
    note('a', 'Deposit is 8000. See [[Money]].'),
    note('b', 'Nothing to do with it'),
    note('c', '# The flat\nAbout [[money]] and [[The flat]].')
  ]
  const rename = (text: string, from = 'Money') => reduce({ ...defaultDoc(TODAY2), notes } as Doc, { type: 'note/update', id: 'p', patch: { text }, renamedFrom: from }).notes

  it('takes its links with it, in the same step and nowhere else in the words', () => {
    const after = rename('# Money this year\nRent is 450.')
    expect(after.find((n) => n.id === 'a')!.text).toBe('Deposit is 8000. See [[Money this year]].')
    // A link is read through its case; the words round it, and other links, are left alone.
    expect(after.find((n) => n.id === 'c')!.text).toBe('# The flat\nAbout [[Money this year]] and [[The flat]].')
    expect(after.find((n) => n.id === 'b')).toBe(notes[2])
  })

  it('leaves the links alone where the name is no longer one page only', () => {
    // The heading is gone: those links have lost their page, and are not moved to another.
    expect(rename('Money\nRent is 450.').find((n) => n.id === 'a')!.text).toBe('Deposit is 8000. See [[Money]].')
    // A second page of the old name: the links no longer point here alone.
    const two = [...notes, note('q', '# Money', { createdAt: 5 })]
    const after = reduce({ ...defaultDoc(TODAY2), notes: two } as Doc, { type: 'note/update', id: 'p', patch: { text: '# Money this year' }, renamedFrom: 'Money' })
    expect(after.notes.find((n) => n.id === 'a')!.text).toBe('Deposit is 8000. See [[Money]].')
  })

  it('comes back whole on one step of undo', () => {
    const before = { ...defaultDoc(TODAY2), notes } as Doc
    const act: Action = { type: 'note/update', id: 'p', patch: { text: '# Money this year\nRent is 450.' }, renamedFrom: 'Money' }
    const after = reduce(before, act)
    expect(travel(after, after, before).notes.find((n) => n.id === 'a')!.text).toBe('Deposit is 8000. See [[Money]].')
  })
})

describe('a page on the desk and in the to-do list', () => {
  const TODAY = '2026-12-22'
  const notes = [note('p', '# Exchange to Lisbon\nAutumn next year.'), note('n', 'A plain note about nothing')]
  const todos = [
    todo('dated', 'Send the health form', { pageId: 'p', dueOn: '2026-12-23' }),
    todo('first', 'Read both course lists', { pageId: 'p', createdAt: 10 }),
    todo('second', 'Ask about the housing queue', { pageId: 'p', createdAt: 20 }),
    todo('mine', 'Return the library books')
  ]
  const doc = { ...defaultDoc(TODAY), notes, todos }
  const shape = () => Object.fromEntries(taskGroups(doc, TODAY, 'Europe/Oslo').map((g) => [g.id, g.tasks.map((x) => x.id)]))

  it('stands in the list with a day, and otherwise one step at a time', () => {
    expect(shape()).toEqual({ week: ['dated'], open: ['first', 'mine'] })
  })

  it('names its page in the list, and an ordinary to-do names none', () => {
    const open = taskGroups(doc, TODAY, 'Europe/Oslo').flatMap((g) => g.tasks)
    const page = (id: string) => open.flatMap((x) => (x.kind === 'todo' && x.id === id ? [x.about] : []))
    expect(page('dated')).toEqual([expect.objectContaining({ name: 'Exchange to Lisbon' })])
    expect(page('mine')).toEqual([undefined])
  })

  it('answers before a passing note that says the same words', () => {
    const said = [note('p', '# Exchange to Lisbon'), note('a', 'the exchange to Lisbon is expensive', { createdAt: 9 })]
    expect(findNotes('exchange lisbon', said, [], 10)[0].note.id).toBe('p')
    expect(search('exchange lisbon', { doc: { notes: said, todos: [], subjects: [] }, occurrences: [], now: 10 })[0].id).toBe('p')
  })
})

describe('a link is what is drawn as a link, and nothing else', () => {
  const at = (id: string, text: string, more: Partial<Note> = {}) => note(id, text, more)
  const rename = (notes: Note[], id: string, text: string, from: string) =>
    reduce({ ...defaultDoc('2026-12-22'), notes } as Doc, { type: 'note/update', id, patch: { text }, renamedFrom: from }).notes
  const textOf = (notes: Note[], id: string) => notes.find((n) => n.id === id)!.text

  it('leaves code and web addresses as they stand', () => {
    const text = 'Write `[[Oil]]`, read [the manual](https://example.org/[[Oil]]), and see **the [[Oil]] page**'
    const notes = [at('p', '# Oil'), at('a', text)]
    expect(textOf(rename(notes, 'p', '# Bike oil', 'Oil'), 'a')).toBe(text.replace('the [[Oil]] page', 'the [[Bike oil]] page'))
    const page = { note: at('p', '# Oi'), name: 'Oi' }
    expect(aboutPage(page, [page.note, at('a', 'Write `[[Oi]]`'), at('b', '[here](https://example.org/[[Oi]])'), at('c', '*[[Oi]]*')]).map((n) => n.id)).toEqual(['c'])
  })

  it('never moves a link to another page that already has the new name', () => {
    const notes = [at('old', '# Flat', { createdAt: 1 }), at('p', '# Money', { createdAt: 5 }), at('a', 'See [[Money]]')]
    expect(textOf(rename(notes, 'p', '# Flat', 'Money'), 'a')).toBe('See [[Money]]')
  })

  it('lists a note under the page it is on and under the page it links to', () => {
    const notes = [at('a', '# Autumn'), at('b', '# Budget'), at('n', 'Moved to [[Budget]]', { pageId: 'a' })]
    const about = aboutPages(pagesOf(notes), notes)
    expect(about.get('a')!.map((n) => n.id)).toEqual(['n'])
    expect(about.get('b')!.map((n) => n.id)).toEqual(['n'])
    const twice = [at('a', '# Autumn'), at('n', 'See [[Autumn]]', { pageId: 'a' })]
    expect(aboutPages(pagesOf(twice), twice).get('a')).toHaveLength(1)
  })

  it('does not read a shorter name out of the inside of a link', () => {
    const notes = [at('a', '# Flat'), at('b', '# Flat in Lisbon'), at('n', 'See [[Flat in Lisbon]]')]
    const pages = pagesOf(notes)
    expect(guessPage('See [[Flat in Lisbon]]', pages)).toBeUndefined()
    expect(guessPage('See [[Flat in Lisbon]] about the flat', pages)?.name).toBe('Flat')
    expect(aboutPages(pages, notes).get('a')).toEqual([])
  })

  it('reaches a page whose name has brackets or marks in it', () => {
    const pages = pagesOf([at('a', '# Plan [draft]'), at('b', '# **Money** this year'), at('c', '# __init__')])
    expect(linkTo('Plan [draft]')).toBe('[[Plan draft]]')
    for (const p of pages) expect(pageByName(linkTo(p.name).slice(2, -2), pages)).toBe(p)
    expect(pageByName('**Money** this year', pages)?.note.id).toBe('b')
    const notes = [at('p', '# Plan'), at('a', 'See [[Plan]]')]
    expect(textOf(rename(notes, 'p', '# Plan [draft]', 'Plan'), 'a')).toBe('See [[Plan draft]]')
    expect(textOf(rename(notes, 'p', '# []', 'Plan'), 'a')).toBe('See [[Plan]]')
  })
})
