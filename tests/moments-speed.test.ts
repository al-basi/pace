// The reminder clock looks every fifteen seconds, so it must not read the whole calendar again
// for each to-do that waits for an event. Speed is measured apart from the other tests, which
// run many at once and would be what is measured.

import { expect, it } from 'vitest'
import { defaultDoc } from '../src/core/defaults'
import { remindersDue } from '../src/core/reminders'
import { HOUR, MIN } from '../src/core/time'
import type { Doc, Occurrence, Subject } from '../src/core/types'

const NOW = Date.parse('2027-02-01T09:00:00Z')

it('says what waits for an event without reading the year again for each one', () => {
  const subjects = [{ id: 'm', code: 'MATH2100', name: 'Calculus 3', color: '#888', deadlines: [], rule: {} }] as unknown as Subject[]
  const year = Array.from({ length: 1200 }, (_, i) => ({ key: `k${i}`, source: 'feed', calendarId: 'school', title: 'MATH2100 Calculus 3 - Exercise class', start: NOW + i * HOUR, end: NOW + (i + 1) * HOUR, allDay: false, done: false, category: 'exercise', subjectId: 'm', color: '#888' })) as Occurrence[]
  const todos = Array.from({ length: 200 }, (_, i) => ({ id: `t${i}`, title: 'Ask about 3b', createdAt: 1, waits: { subjectId: 'm', category: 'exercise' } }))
  const doc = { ...defaultDoc('2027-02-01'), subjects, todos, calendars: [{ id: 'school', name: 'S', color: '#888', visible: true }] } as unknown as Doc
  doc.settings = { ...doc.settings, timezone: 'UTC', reminders: { events: 10, exams: null, handIns: null } }
  let best = Infinity
  for (let i = 0; i < 5; i++) {
    const from = performance.now()
    remindersDue(doc, year, NOW - MIN, NOW)
    best = Math.min(best, performance.now() - from)
  }
  console.log(`reminders ${best.toFixed(1)} ms`)
  // Reading the year again for each one took about 1800 ms, once through is under 100.
  expect(best).toBeLessThan(400)
})
