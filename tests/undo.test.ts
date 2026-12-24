import { describe, expect, it } from 'vitest'
import { defaultDoc } from '../src/core/defaults'
import { reduce, type Action } from '../src/core/reducer'
import { defaultRule } from '../src/core/subjects'
import type { Doc, LocalEvent, Proposal } from '../src/core/types'
import { carriesOn, remember, travel, type UndoEntry } from '../src/core/undo'

const start = (): Doc => {
  const d = defaultDoc('2026-12-22')
  return { ...d, calendars: [{ id: 'a', name: 'A', color: '#112233', visible: true, kind: 'local' }, { id: 'b', name: 'B', color: '#112233', visible: true, kind: 'local' }] }
}
const event = (id: string, title = id): LocalEvent => ({ id, calendarId: 'a', title, start: 1, end: 2 })
const run = (doc: Doc, ...actions: Action[]) => actions.reduce(reduce, doc)
/** Does `action`, then `later`, then undoes only `action`. */
const undone = (doc: Doc, action: Action, ...later: Action[]) => {
  const after = reduce(doc, action)
  const now = run(after, ...later)
  return { now, back: travel(now, after, doc), again: travel(travel(now, after, doc), doc, after) }
}

describe('undo', () => {
  it('leaves a calendar hidden that was hidden after the action', () => {
    const { now, back, again } = undone(start(), { type: 'event/add', event: event('e') }, { type: 'calendar/update', id: 'b', patch: { visible: false } })
    expect(back.events).toEqual([])
    expect(back.calendars[1].visible).toBe(false)
    expect(again).toEqual(now)
  })

  it('keeps a suggestion that arrived after another was accepted', () => {
    const p = (id: string): Proposal => ({ id, createdAt: 1, source: 'mcp', rationale: '', status: 'pending', changes: [{ id: `${id}1`, op: 'create_event', status: 'pending', calendar: 'A', title: 'x', start: 1, end: 2 }] })
    const doc = run(start(), { type: 'proposal/add', proposal: p('one') })
    const { back } = undone(doc, { type: 'proposal/resolve', proposalId: 'one', accept: ['one1'], reject: [], at: 5 }, { type: 'proposal/add', proposal: p('two') })
    expect(back.events).toEqual([])
    expect(back.proposals.map((x) => [x.id, x.status])).toEqual([['one', 'pending'], ['two', 'pending']])
  })

  it('brings back a deleted view, and the views that used a deleted calendar', () => {
    const doc = run(start(), { type: 'view/add', view: { id: 'v', name: 'V', calendarIds: ['a', 'b'], categories: null } }, { type: 'ui/update', patch: { viewId: 'v' } })
    const gone = undone(doc, { type: 'view/remove', id: 'v' }, { type: 'ui/update', patch: { date: '2027-01-01' } }).back
    expect([gone.views, gone.ui.viewId, gone.ui.date]).toEqual([doc.views, 'v', '2027-01-01'])
    expect(undone(doc, { type: 'calendar/remove', id: 'a' }).back.views).toEqual(doc.views)
  })

  it('brings a deleted calendar back into a view, and keeps what was switched in it since', () => {
    const doc = { ...start(), views: [{ id: 'v', name: 'V', calendarIds: ['a', 'b'], categories: null }] } as Doc
    const { back } = undone(doc, { type: 'calendar/remove', id: 'b' }, { type: 'view/update', id: 'v', patch: { calendarIds: [] } })
    expect(back.views[0].calendarIds).toEqual(['b'])
  })

  it('changes back only the field that was changed', () => {
    const doc = run(start(), { type: 'event/add', event: event('e', 'Old') })
    const { back } = undone(doc, { type: 'event/update', id: 'e', patch: { title: 'New' } }, { type: 'event/update', id: 'e', patch: { notes: 'Later' } })
    expect(back.events[0]).toMatchObject({ title: 'Old', notes: 'Later' })
  })

  it('puts deleted things back where they stood, and moved things in their old order', () => {
    const doc = run(start(), ...['1', '2', '3', '4'].map((id): Action => ({ type: 'event/add', event: event(id) })))
    expect(undone(doc, { type: 'event/remove', id: '2' }, { type: 'event/add', event: event('5') }).back.events.map((e) => e.id)).toEqual(['1', '2', '3', '4', '5'])
    const widgets = doc.widgets.map((w) => w.id)
    const move = undone(doc, { type: 'widget/move', id: widgets[0], to: 3 })
    expect(move.now.widgets.map((w) => w.id)).not.toEqual(widgets)
    expect(move.back.widgets.map((w) => w.id)).toEqual(widgets)
    expect(move.again.widgets).toEqual(move.now.widgets)
  })

  it('keeps hand-ins that came into the class since', () => {
    const doc = run(start(), { type: 'subject/add', subject: { id: 's', code: 'A', name: '', color: '#112233', deadlines: [{ id: 'd1', title: 'One', dueAt: 1 }], rule: defaultRule('A') } })
    const { back } = undone(doc, { type: 'deadline/update', subjectId: 's', id: 'd1', patch: { done: true } }, { type: 'deadline/add', subjectId: 's', deadline: { id: 'd2', title: 'Two', dueAt: 2 } })
    expect(back.subjects[0].deadlines).toEqual([{ id: 'd1', title: 'One', dueAt: 1 }, { id: 'd2', title: 'Two', dueAt: 2 }])
  })

  it('undoes a tick without touching later ticks', () => {
    const { back } = undone(start(), { type: 'done/set', key: 'f:x', done: true, at: 1 }, { type: 'done/set', key: 'f:y', done: true, at: 2 })
    expect(back.overlays).toEqual({ y: { done: true, doneAt: 2 } })
  })
})

describe('one sitting at a note is one step back', () => {
  it('leaves alone what arrived between two saves of it', () => {
    const stack: UndoEntry[] = []
    const act = (doc: Doc, action: Action) => {
      const after = reduce(doc, action)
      remember(stack, { label: 'Note changed', before: doc, after, action })
      return after
    }
    const note = run(start(), { type: 'note/add', note: { id: 'n1', text: 'a', createdAt: 1 } })
    const first = act(note, { type: 'note/update', id: 'n1', patch: { text: 'ab' }, sitting: 's1' })
    // Canvas brings a hand-in, which is no step of its own.
    const arrived = reduce(first, { type: 'event/add', event: event('new') })
    const second = act(arrived, { type: 'note/update', id: 'n1', patch: { text: 'abc' }, sitting: 's1' })
    expect(stack).toHaveLength(1)
    const back = travel(second, stack[0].after, stack[0].before)
    expect(back.notes[0].text).toBe('a')
    expect(back.events.map((e) => e.id)).toEqual(['new'])
    expect(travel(back, stack[0].before, stack[0].after).notes[0].text).toBe('abc')
  })

  const write = (id: string, text: string, sitting?: string) => ({ type: 'note/update' as const, id, patch: { text }, ...(sitting ? { sitting } : {}) })

  it('carries on from the save before it in the same sitting', () => {
    expect(carriesOn(write('n1', 'a', 's1'), write('n1', 'ab', 's1'))).toBe(true)
  })

  it('starts a new step for another sitting, another note, or a change of another kind', () => {
    expect(carriesOn(write('n1', 'a', 's1'), write('n1', 'ab', 's2'))).toBe(false)
    expect(carriesOn(write('n1', 'a', 's1'), write('n2', 'ab', 's1'))).toBe(false)
    expect(carriesOn(write('n1', 'a', 's1'), { type: 'note/update', id: 'n1', patch: { pinned: true }, sitting: 's1' })).toBe(false)
    expect(carriesOn(write('n1', 'a'), write('n1', 'ab'))).toBe(false)
    expect(carriesOn(undefined, write('n1', 'a', 's1'))).toBe(false)
    expect(carriesOn({ type: 'note/remove', id: 'n1' }, write('n1', 'a', 's1'))).toBe(false)
  })
})
