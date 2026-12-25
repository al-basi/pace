import { describe, expect, it } from 'vitest'
import { sanitizeDoc } from '../src/core/backup'
import { WIDGET_CATALOG, WIDGET_MIN, WIDGET_SIZES, defaultDoc, defaultWidgets, widget } from '../src/core/defaults'
import { openTime } from '../src/core/freetime'
import { indexNear, indexToward, pack } from '../src/core/grid'
import { parseLink, readLinks } from '../src/core/links'
import { reduce, undoLabel } from '../src/core/reducer'
import { DAY, HOUR, fmtTime } from '../src/core/time'
import type { Doc, Todo } from '../src/core/types'

const OSLO = 'Europe/Oslo'
// Friday 13 November 2026, 16:40 in Oslo.
const NOW = Date.parse('2026-11-13T15:40:00Z')
const TODAY = '2026-11-13'

describe('the home grid', () => {
  const of = (...sizes: [number, number][]) => sizes.map(([w, h]) => ({ w, h }))

  it('places widgets row by row and fills earlier gaps', () => {
    // 8 and 6 wide do not fit beside each other; the 4 goes back up into the gap.
    expect(pack(of([8, 2], [6, 1], [4, 1]), 12)).toEqual([
      { col: 0, row: 0 },
      { col: 0, row: 2 },
      { col: 8, row: 0 }
    ])
    // A widget wider than a narrow window takes the whole row.
    expect(pack(of([3, 1], [12, 1]), 9)).toEqual([
      { col: 0, row: 0 },
      { col: 0, row: 1 }
    ])
  })

  it('the default layout has no gaps', () => {
    const list = defaultWidgets().map((w) => ({ w: w.w!, h: w.h! }))
    expect(pack(list, 12).every((c, i) => c.row + list[i].h <= 6)).toBe(true)
  })

  it('finds the order that puts a widget where it is held', () => {
    const others = of([3, 1], [3, 1], [3, 1])
    const held = { w: 3, h: 1 }
    expect(indexNear(others, held, { col: 0.4, row: -0.2 }, 12, 3)).toBe(0)
    expect(indexNear(others, held, { col: 6.2, row: 0.1 }, 12, 0)).toBe(2)
    expect(indexNear([], held, { col: 5, row: 5 }, 12, 0)).toBe(0)
    // Every order puts a full-width widget in one of the same rows: the nearest order wins, not the first.
    expect(indexNear(of([12, 1], [3, 1]), { w: 12, h: 1 }, { col: 0, row: 1 }, 12, 1)).toBe(1)
  })

  it('moves in the direction of the arrow, and stays when there is nothing there', () => {
    const list = of([6, 1], [6, 1], [6, 1], [6, 1])
    expect(indexToward(list, 0, { col: 1, row: 0 }, 12)).toBe(1)
    expect(indexToward(list, 0, { col: 0, row: 1 }, 12)).toBe(2)
    expect(indexToward(list, 3, { col: 0, row: -1 }, 12)).toBe(1)
    expect(indexToward(list, 0, { col: -1, row: 0 }, 12)).toBe(0)
  })
})

describe('widgets in the document', () => {
  it('every type has sizes, and none starts smaller than its smallest', () => {
    for (const { type } of WIDGET_CATALOG) for (const i of [0, 1]) expect(WIDGET_SIZES[type][i]).toBeGreaterThanOrEqual(WIDGET_MIN[type][i])
    expect(Object.keys(WIDGET_SIZES).sort()).toEqual(WIDGET_CATALOG.map((c) => c.type).sort())
  })

  it('adds a widget at a place, or last', () => {
    const doc = defaultDoc(TODAY)
    const types = (d: Doc) => d.widgets.map((w) => w.type)
    expect(types(reduce(doc, { type: 'widget/add', widget: widget('note'), to: 2 }))[2]).toBe('note')
    expect(types(reduce(doc, { type: 'widget/add', widget: widget('note') })).at(-1)).toBe('note')
  })

  it('reset keeps the widgets that stay, so they move instead of being replaced', () => {
    const doc = defaultDoc(TODAY)
    const [first] = doc.widgets
    const mixed = reduce(reduce(doc, { type: 'widget/move', id: first.id, to: 4 }), { type: 'widget/add', widget: widget('note') })
    const after = reduce(mixed, { type: 'widget/reset' })
    expect(after.widgets.map((w) => w.id)).toEqual(doc.widgets.map((w) => w.id))
  })

  it('a size saved before a widget had a smallest size is made to fit', () => {
    const read = (w: object) => sanitizeDoc({ settings: { look: {} }, widgets: [{ id: 'w', config: {}, ...w }] }, TODAY).widgets[0]
    expect(read({ type: 'calWeek', w: 2, h: 1 })).toMatchObject({ w: 3, h: 2 })
    expect(read({ type: 'note', w: 99, h: 1 })).toMatchObject({ w: 3, h: 1 })
  })
})

describe('to-dos', () => {
  const todo = (id: string, extra: Partial<Todo> = {}): Todo => ({ id, title: id, createdAt: NOW, ...extra })
  const doc = { ...defaultDoc(TODAY), todos: [todo('a'), todo('b')] }
  const event = { id: 'e', calendarId: doc.calendars[0].id, title: 'a', start: NOW, end: NOW + HOUR }

  it('an old document without them still opens, and damaged ones are dropped', () => {
    const { todos: _, ...old } = defaultDoc(TODAY)
    expect(sanitizeDoc(JSON.parse(JSON.stringify(old)), TODAY).todos).toEqual([])
    const read = sanitizeDoc({ ...old, todos: [todo('a', { doneAt: NOW, eventId: 'e' }), { id: 'x' }, { id: 'y', title: '  ' }, 'z', { id: 'n', title: 'No date' }] }, TODAY).todos
    expect(read).toEqual([todo('a', { doneAt: NOW, eventId: 'e' }), { id: 'n', title: 'No date', createdAt: 0 }])
  })

  it('ticks, renames and removes, each with a way back', () => {
    const done = reduce(doc, { type: 'todo/done', id: 'a', done: true, at: NOW })
    expect(done.todos[0].doneAt).toBe(NOW)
    expect(reduce(done, { type: 'todo/done', id: 'a', done: false, at: NOW }).todos).toEqual(doc.todos)
    expect(reduce(doc, { type: 'todo/update', id: 'b', patch: { title: ' Call home ' } }).todos[1].title).toBe('Call home')
    expect(reduce(doc, { type: 'todo/update', id: 'b', patch: { title: ' ' } })).toBe(doc)
    expect(reduce(doc, { type: 'todo/remove', id: 'a' }).todos.map((x) => x.id)).toEqual(['b'])
    for (const type of ['todo/add', 'todo/update', 'todo/done', 'todo/remove', 'todo/plan'] as const) expect(undoLabel({ type, todo: doc.todos[0] } as never)).toBeTruthy()
  })

  it('a planned to-do and its event are ticked as one, from either side', () => {
    const planned = reduce(doc, { type: 'todo/plan', id: 'a', event })
    expect(planned.events).toEqual([{ ...event, subjectId: null }])
    expect(planned.todos[0].eventId).toBe('e')
    const fromTodo = reduce(planned, { type: 'todo/done', id: 'a', done: true, at: NOW })
    const fromEvent = reduce(planned, { type: 'done/set', key: 'l:e', done: true, at: NOW })
    expect(fromTodo).toEqual(fromEvent)
    expect([fromTodo.events[0].done, fromTodo.todos[0].doneAt]).toEqual([true, NOW])
    expect(reduce(fromTodo, { type: 'done/set', key: 'l:e', done: false, at: NOW })).toEqual(planned)
    // The event is gone: the to-do is still there to tick.
    const alone = reduce(planned, { type: 'event/remove', id: 'e' })
    expect(reduce(alone, { type: 'todo/done', id: 'a', done: true, at: NOW }).todos[0].doneAt).toBe(NOW)
  })

  it('is not planned into a calendar that cannot take it', () => {
    expect(reduce(doc, { type: 'todo/plan', id: 'a', event: { ...event, calendarId: 'gone' } })).toBe(doc)
  })

  it('finished ones are kept, so what was done last term can still be found', () => {
    const old = { ...doc, todos: [todo('finished', { createdAt: 0, doneAt: NOW - 31 * DAY }), todo('recent', { doneAt: NOW - DAY }), todo('open', { createdAt: 0 })] }
    expect(reduce(old, { type: 'todo/add', todo: todo('new') }).todos.map((x) => x.id)).toEqual(['finished', 'recent', 'open', 'new'])
  })
})

describe('free time and links', () => {
  it('counts days off and keeps no buffer, unlike time for studying', () => {
    const { rules } = defaultDoc(TODAY)
    // Sunday, which the rules keep free of studying.
    const [from, to] = [Date.parse('2026-11-14T23:00:00Z'), Date.parse('2026-11-15T23:00:00Z')]
    const slots = openTime({ busy: [{ start: from + 10 * HOUR, end: from + 12 * HOUR }], from, to, rules, tz: OSLO, minMinutes: 30 })
    expect(slots.map((s) => `${fmtTime(s.start, OSLO)}-${fmtTime(s.end, OSLO)}`)).toEqual(['08:00-10:00', '12:00-20:00'])
  })

  it('reads web addresses and nothing else', () => {
    expect(parseLink(' www.nrk.no/sport ')).toEqual({ url: 'https://www.nrk.no/sport', title: 'Nrk' })
    expect(parseLink('http://localhost:3000')).toEqual({ url: 'http://localhost:3000/', title: 'Localhost' })
    for (const bad of ['', 'two words', 'word', 'javascript:alert(1)', 'file:///c:/x', 'ftp://a.no']) expect(parseLink(bad)).toBeNull()
  })

  it('reads what a widget has saved, and skips what is damaged', () => {
    expect(readLinks({})).toEqual([])
    expect(readLinks({ links: [{ url: 'https://a.no/', title: 'A' }, { url: 'https://b.no' }, { url: 'file:///x', title: 'X' }, null, 4] })).toEqual([
      { url: 'https://a.no/', title: 'A' },
      { url: 'https://b.no/', title: 'B' }
    ])
  })
})

describe('habits', () => {
  const doc = reduce(defaultDoc('2026-12-22'), { type: 'habit/add', habit: { id: 'h', name: ' Walk ', days: [] } })
  const on = (d: typeof doc, day: string, done = true) => reduce(d, { type: 'habit/day', id: 'h', day, done })

  it('keeps each day once, in order', () => {
    const d = on(on(on(doc, '2026-12-22'), '2026-12-20'), '2026-12-22')
    expect(d.habits).toEqual([{ id: 'h', name: 'Walk', days: ['2026-12-20', '2026-12-22'] }])
    expect(on(d, '2026-12-20', false).habits[0].days).toEqual(['2026-12-22'])
  })

  it('has a name', () => {
    expect(reduce(doc, { type: 'habit/add', habit: { id: 'x', name: '  ', days: [] } })).toBe(doc)
    expect(reduce(doc, { type: 'habit/update', id: 'h', name: ' ' })).toBe(doc)
  })

  it('survives a backup, without what is not a day', () => {
    const saved = { ...doc, habits: [{ id: 'h', name: 'Walk', days: ['2026-12-22', 'soon', '2026-12-20', '2026-12-22'] }, { id: 'y' }] }
    expect(sanitizeDoc(JSON.parse(JSON.stringify(saved)), '2026-12-22').habits).toEqual([{ id: 'h', name: 'Walk', days: ['2026-12-20', '2026-12-22'] }])
  })
})
