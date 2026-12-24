import { describe, expect, it } from 'vitest'
import { guessMoment, nextOf } from '../src/core/moments'
import { DAY, HOUR } from '../src/core/time'
import type { Category, Occurrence, Subject } from '../src/core/types'

const NOW = Date.parse('2027-02-01T09:00:00Z')
const cls = (id: string, code: string, name: string) => ({ id, code, name, color: '#888', deadlines: [], rule: {} }) as unknown as Subject
const subjects = [cls('m', 'MATH2100', 'Calculus 3'), cls('p', 'PHYS1250', 'Physics')]
const at = (title: string, days: number, category: Category = 'other', subjectId?: string, more: Partial<Occurrence> = {}): Occurrence =>
  ({ key: `${title}${days}`, source: 'feed', calendarId: subjectId ? 'school' : 'life', title, start: NOW + days * DAY, end: NOW + days * DAY + 2 * HOUR, allDay: false, done: false, category, subjectId, color: '#888', ...more }) as Occurrence
const events = [
  at('MATH2100 Calculus 3 - Lecture', 1, 'lecture', 'm'),
  at('MATH2100 Calculus 3 - Exercise class', 2, 'exercise', 'm'),
  at('MATH2100 Calculus 3 - Exercise class', 9, 'exercise', 'm'),
  at('PHYS1250 Physics - Lecture', 3, 'lecture', 'p'),
  at('PHYS1250 Physics - Lab', 4, 'lab', 'p'),
  at('Work at the café', 1),
  at('Supervision with Nguyen', 5),
  at('Football practice', 2),
  at("Emma's birthday", 6, 'other', undefined, { allDay: true })
]
const guess = (text: string, subject?: string) => guessMoment(text, events, subjects, NOW, subject)

describe('the moment a line waits for', () => {
  it.each([
    ['Ask about 3b in the exercise class', { subjectId: 'm', category: 'exercise' }],
    ['Bring the goggles to the lab', { subjectId: 'p', category: 'lab' }],
    ['Take the goggles to labben', { subjectId: 'p', category: 'lab' }],
    ['Swap the Saturday shift at work, café', { calendarId: 'life', title: 'Work at the café' }],
    ['Ask Nguyen about the ethics form', { calendarId: 'life', title: 'Supervision with Nguyen' }],
    ['Pay the fee at football practice', { calendarId: 'life', title: 'Football practice' }]
  ])('%s', (text, moment) => expect(guess(text)).toEqual(moment))

  it.each(['Lab report 4', 'Buy a present for Emma', 'Read chapter 9 before Friday', 'Return the library books', 'Practice the guitar', 'Work on the essay', 'Lecture', '', 'Physics exercise 2', 'Call Nora about the cabin'])('leaves "%s" alone', (text) =>
    expect(guess(text)).toBeUndefined()
  )

  it('chooses neither of two classes, until the line says which', () => {
    expect(guess('Ask what is on the exam at the lecture')).toBeUndefined()
    expect(guess('Ask what is on the exam at the lecture', 'p')).toEqual({ subjectId: 'p', category: 'lecture' })
  })
  it('knows a language it was never told about', () => {
    const own = [at('Trening med laget', 1), at('Veiledning', 2)]
    expect(guessMoment('Ta med skjemaet til veiledningen', own, [], NOW)).toEqual({ calendarId: 'life', title: 'Veiledning' })
  })
})

describe('when that is', () => {
  const m = { subjectId: 'm', category: 'exercise' } as const
  it('is the one that is on, then the next, then nothing', () => {
    expect(nextOf(m, events, NOW)?.start).toBe(NOW + 2 * DAY)
    expect(nextOf(m, events, NOW + 2 * DAY + HOUR)?.start).toBe(NOW + 2 * DAY)
    expect(nextOf(m, events, NOW + 2 * DAY + 2 * HOUR)?.start).toBe(NOW + 9 * DAY)
    expect(nextOf(m, events, NOW + 20 * DAY)).toBeUndefined()
  })
  it('moves with an event that is moved', () => {
    const moved = events.map((o) => (o.title.includes('Nguyen') ? { ...o, start: o.start + DAY, end: o.end + DAY } : o))
    expect(nextOf({ calendarId: 'life', title: 'Supervision with Nguyen' }, moved, NOW)?.start).toBe(NOW + 6 * DAY)
  })
})
