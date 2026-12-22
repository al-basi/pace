// Demo data: a realistic week at a made-up school built around "now", so new users (and the
// screenshots) can see the app with content. The subscribed calendars are
// written as real .ics text and go through the same parser as any other feed.

import type { Calendar, Doc, Feeds, LocalEvent, Note, Subject, Todo } from './types'
import { defaultDoc } from './defaults'
import { expandFeed, overlayKey } from './feed'
import { parseIcs } from './ical'
import { categorize, defaultRule } from './subjects'
import { DAY, HOUR, addDays, atTime, dayKey, startOfWeek, weekdayOf } from './time'
import { newId } from './util'

const compact = (key: string) => key.replace(/-/g, '')
const hm = (s: string) => s.replace(':', '') + '00'

interface Series {
  title: string
  description?: string
  location: string
  /** Offset from Monday, 0-6. */
  day: number
  start: string
  end: string
  interval?: number
}

function vevent(uid: string, s: Series, firstMonday: string, until: string, tz: string): string {
  const date = compact(addDays(firstMonday, s.day))
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTART;TZID=${tz}:${date}T${hm(s.start)}`,
    `DTEND;TZID=${tz}:${date}T${hm(s.end)}`,
    `RRULE:FREQ=WEEKLY;INTERVAL=${s.interval ?? 1};UNTIL=${compact(until)}T225959Z`,
    `SUMMARY:${s.title}`,
    ...(s.description ? [`DESCRIPTION:${s.description}`] : []),
    `LOCATION:${s.location}`,
    'END:VEVENT'
  ].join('\r\n')
}

const TIMETABLE: Series[] = [
  { title: 'MATH2100 Calculus 3 - Lecture', location: 'Hall A', day: 0, start: '10:15', end: '12:00' },
  { title: 'MATH2100 Calculus 3 - Lecture', location: 'Hall A', day: 3, start: '08:15', end: '10:00' },
  { title: 'MATH2100 Calculus 3 - Exercise class', location: 'Room 214', day: 2, start: '14:15', end: '16:00' },
  { title: 'COMP2200 Algorithms and data structures - Lecture', location: 'Hall C', day: 1, start: '12:15', end: '14:00' },
  { title: 'COMP2200 Algorithms and data structures - Lecture', location: 'Hall C', day: 4, start: '10:15', end: '12:00' },
  { title: 'COMP2200 Algorithms and data structures - Exercise class', location: 'Room 105', day: 3, start: '14:15', end: '15:00' },
  { title: 'PHYS1250 Physics - Lecture', location: 'Hall B', day: 2, start: '08:15', end: '10:00' },
  { title: 'PHYS1250 Physics - Lecture', location: 'Hall B', day: 4, start: '12:15', end: '14:00' },
  { title: 'PHYS1250 Physics - Lab', location: 'Lab 3', day: 1, start: '08:15', end: '11:00', interval: 2 },
  { title: 'COMP2410 Computer networks - Lecture', location: 'Hall D', day: 0, start: '14:15', end: '16:00' }
]

const PERSONAL: Series[] = [
  { title: 'Work at the café', location: 'Library café', day: 1, start: '16:00', end: '20:00' },
  { title: 'Work at the café', location: 'Library café', day: 5, start: '10:00', end: '16:00' },
  { title: 'Football practice', location: 'Sports field', day: 2, start: '18:00', end: '19:30' }
]

export function demoIcs(now: number, tz: string): { timetable: string; personal: string } {
  const today = dayKey(now, tz)
  const monday = startOfWeek(today, 1)
  const first = addDays(monday, -10 * 7)
  const until = addDays(monday, 6 * 7)
  const wrap = (name: string, body: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pace//Demo//EN', `X-WR-CALNAME:${name}`, `X-WR-TIMEZONE:${tz}`, ...body, 'END:VCALENDAR'].join('\r\n')
  // One-off appointments land on the next Tuesday and Friday that are still ahead.
  const next = (weekday: number) => addDays(today, ((weekday - weekdayOf(today) + 6) % 7) + 1)
  const doctor = compact(next(2))
  const quiz = compact(next(5))
  return {
    timetable: wrap('Timetable', TIMETABLE.map((s, i) => vevent(`demo-timetable-${i}@pace`, s, first, until, tz))),
    personal: wrap('Personal (Google)', [
      ...PERSONAL.map((s, i) => vevent(`demo-personal-${i}@pace`, s, first, until, tz)),
      ['BEGIN:VEVENT', 'UID:demo-doctor@pace', `DTSTART;TZID=${tz}:${doctor}T143000`, `DTEND;TZID=${tz}:${doctor}T151500`, "SUMMARY:Doctor's appointment", 'LOCATION:Health centre', 'END:VEVENT'].join('\r\n'),
      ['BEGIN:VEVENT', 'UID:demo-quiz@pace', `DTSTART;TZID=${tz}:${quiz}T190000`, `DTEND;TZID=${tz}:${quiz}T220000`, 'SUMMARY:Quiz night with the flat', 'LOCATION:The Anchor', 'END:VEVENT'].join('\r\n')
    ])
  }
}

export function demoData(now: number, tz: string): { doc: Doc; feeds: Feeds } {
  const today = dayKey(now, tz)
  const monday = startOfWeek(today, 1)
  const doc = defaultDoc(today, tz)
  const ics = demoIcs(now, tz)

  const timetable: Calendar = { id: newId(), name: 'Timetable', color: '#64748B', visible: true, kind: 'subscribed', lastFetched: now }
  const google: Calendar = { id: newId(), name: 'Personal (Google)', color: '#16A37B', visible: true, kind: 'subscribed', lastFetched: now }
  const plan: Calendar = { id: newId(), name: 'Study plan', color: '#8B5CF6', visible: true, kind: 'local' }
  const life: Calendar = { id: newId(), name: 'Events', color: '#FF5D8F', visible: true, kind: 'local' }
  doc.calendars = [timetable, google, plan, life]
  const feeds: Feeds = {
    [timetable.id]: { ...parseIcs(ics.timetable), fetchedAt: now },
    [google.id]: { ...parseIcs(ics.personal), fetchedAt: now }
  }

  const at = (dayOffset: number, time: string) => atTime(addDays(today, dayOffset), Number(time.slice(0, 2)) * 60 + Number(time.slice(3)), tz)
  const subject = (code: string, name: string, color: string, examIn: number, examTime: string, deadlines: [string, number][]): Subject => ({
    id: newId(),
    code,
    name,
    color,
    examAt: at(examIn, examTime),
    deadlines: deadlines.map(([title, inDays]) => ({ id: newId(), title, dueAt: at(inDays, '23:59') })),
    rule: defaultRule(code)
  })
  doc.subjects = [
    subject('MATH2100', 'Calculus 3', '#3D6BFF', 19, '09:00', [['Exercise 10', 3]]),
    subject('COMP2200', 'Algorithms and data structures', '#F0B429', 26, '15:00', [['Exercise 9: Shortest paths', 5]]),
    subject('PHYS1250', 'Physics', '#FF5D8F', 31, '09:00', [['Lab report 4', 8]]),
    subject('COMP2410', 'Computer networks', '#16A37B', 38, '09:00', [])
  ]

  // Mark most past lectures as reviewed, leaving a believable backlog per subject.
  const leaveBehind: Record<string, number> = { MATH2100: 3, COMP2200: 2, PHYS1250: 2, COMP2410: 0 }
  const past = expandFeed(feeds[timetable.id], now - 120 * DAY, now, tz)
  for (const s of doc.subjects) {
    const lectures = past.filter((o) => o.summary.includes(s.code) && categorize(o.summary, s) === 'lecture' && o.end <= now)
    const reviewed = lectures.slice(0, Math.max(0, lectures.length - leaveBehind[s.code]))
    for (const o of reviewed) doc.overlays[overlayKey(o.uid, o.rid)] = { done: true, doneAt: Math.min(now, o.end + (1 + (o.start % 3)) * DAY) }
  }

  // A few study sessions already in the plan: two done earlier, one coming up.
  const session = (dayOffset: number, start: string, end: string, s: Subject, title: string, done: boolean): LocalEvent => ({
    id: newId(),
    calendarId: plan.id,
    title,
    start: at(dayOffset, start),
    end: at(dayOffset, end),
    subjectId: s.id,
    category: 'study',
    ...(done ? { done: true, doneAt: at(dayOffset, end) } : {})
  })
  const [calculus, algorithms, physics] = doc.subjects
  doc.events = [
    session(-1, '16:15', '17:45', calculus, 'Review MATH2100: Laplace transforms', true),
    session(-2, '12:15', '13:45', algorithms, 'Review COMP2200: Dynamic programming', true),
    session(-3, '15:00', '16:30', physics, 'Review PHYS1250: Induction', true),
    session(-4, '17:00', '18:00', calculus, 'MATH2100 exercise set 9', true),
    session(-6, '10:00', '11:30', algorithms, 'Review COMP2200: Greedy algorithms', true),
    session(-7, '13:00', '14:30', calculus, 'Review MATH2100: Fourier series', true),
    session(-8, '09:00', '10:30', physics, 'Review PHYS1250: Magnetic fields', true),
    { id: newId(), calendarId: life.id, title: 'Board game night', start: atTime(addDays(monday, 2), 20 * 60, tz), end: atTime(addDays(monday, 2), 23 * 60, tz), location: 'Common room' },
    { id: newId(), calendarId: life.id, title: "Emma's birthday", start: 0, end: 0, allDay: true, date: addDays(monday, 5), endDate: addDays(monday, 6) }
  ]
  doc.focusLog = [-1, -2, -2, -4, -5, -7, -9, -10, -11, -13, -14, -16].map((d, i) => ({ at: at(d, '19:00'), minutes: 25 + (i % 3) * 25 }))
  const todo = (title: string, daysAgo: number, more: Partial<Todo> = {}): Todo => ({ id: newId(), title, createdAt: now - daysAgo * DAY, ...more })
  doc.todos = [
    todo('Book the study room', 2, { dueOn: today }),
    todo('Return library books', 4),
    todo('Buy a birthday present for Emma', 1, { dueOn: addDays(today, 2) }),
    todo('Ask the study assistant about task 3b', 1, { subjectId: calculus.id }),
    todo('Pay the semester fee', 6, { doneAt: now })
  ]
  const habit = (name: string, ...daysAgo: number[]) => ({ id: newId(), name, days: daysAgo.map((n) => addDays(today, -n)).sort() })
  doc.habits = [habit('Walk outside', 0, 1, 3, 4, 5), habit('Read 20 pages', 1, 2, 4), habit('In bed by 23', 2, 3, 6)]
  const note = (text: string, hoursAgo: number, more: Partial<Note> = {}): Note => ({ id: newId(), text, createdAt: now - hoursAgo * HOUR, ...more })
  doc.notes = [
    note('Exam\nAll printed and handwritten aids are allowed. Bring the formula sheet. #exam', 60, { subjectId: calculus.id, pinned: true }),
    note('Laplace turns a differential equation into algebra. Solve for Y(s), then go back with the table.', 26, { subjectId: calculus.id }),
    note('Dijkstra needs edges without negative weights. Otherwise use Bellman-Ford. #exam', 50, { subjectId: algorithms.id }),
    note('Lab report\n[x] Uncertainty in every table\n[ ] Units on the graphs\n[ ] Raw data from Sam', 8, { subjectId: physics.id }),
    note('Cabin trip #weekend\nSam drives. Bring a sleeping bag and coffee.', 30, { showOn: today }),
    note('Good explanation of the Fourier transform: https://www.youtube.com/watch?v=spUNpyF58BY', 75, { subjectId: calculus.id })
  ]
  // A saved view: just the timetable's lectures and exams plus the study plan.
  doc.views = [{ id: newId(), name: 'Study view', calendarIds: [timetable.id, plan.id], categories: ['lecture', 'study', 'exam'] }]
  doc.ui.date = today
  return { doc, feeds }
}
