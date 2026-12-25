import { describe, expect, it } from 'vitest'
import { notesHeadline } from '../src/core/headline'
import { spokenDay } from '../src/core/quickadd'
import { defaultRule } from '../src/core/subjects'
import type { Doc, Subject } from '../src/core/types'

const now = Date.UTC(2026, 9, 14, 11)
const math = (dueAt: number): Subject => ({ id: 'm', code: 'MATH2100', name: 'Calculus', color: '#112233', rule: defaultRule('MATH2100'), deadlines: [{ id: 'd', title: 'Set 4', dueAt }] })
const desk = (dueAt: number) => ({ todos: [], events: [], notes: [{ id: 'n', text: 'x', createdAt: 1, updatedAt: 1 }], subjects: [math(dueAt)] }) as unknown as Doc

describe('the sentence on the notes page', () => {
  it('says when a hand-in is overdue, and keeps to the clock that was chosen', () => {
    expect(notesHeadline(desk(Date.UTC(2026, 9, 12, 21, 59)), now, 'Europe/Oslo').next).toBe('Set 4 is overdue.')
    expect(notesHeadline(desk(Date.UTC(2026, 9, 14, 21, 59)), now, 'Europe/Oslo').next).toBe('Set 4 is due at 23:59.')
    expect(notesHeadline(desk(Date.UTC(2026, 9, 14, 21, 59)), now, 'Europe/Oslo', undefined, true).next).toMatch(/due at 11:59 ?pm/i)
  })
})

describe('a day written in words in a date field', () => {
  it('is read when there is nothing but the day', () => {
    const today = '2026-10-14'
    expect(['tomorrow', 'next friday', 'Friday'].map((x) => spokenDay(x, today))).toEqual(['2026-10-15', '2026-10-23', '2026-10-16'])
    expect(['dentist tomorrow', 'soon', 'tomorrow at 10', 'mon-fri', ''].map((x) => spokenDay(x, today))).toEqual([null, null, null, null, null])
  })
})
