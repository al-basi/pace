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

/** When a class's `back`th most recent finished lecture started, so a note can sit inside it. */
function lectureBack(code: string, back: number, today: string, now: number, tz: string): number {
  const slots = TIMETABLE.filter((s) => s.title.startsWith(code) && s.title.endsWith('Lecture'))
  let left = back
  for (let i = 0; i < 90; i++) {
    const day = addDays(today, -i)
    // Monday is 0 in the timetable, 1 in a date.
    for (const s of slots.filter((s) => s.day === (weekdayOf(day) + 6) % 7)) {
      const start = atTime(day, Number(s.start.slice(0, 2)) * 60 + Number(s.start.slice(3)), tz)
      if (start + 2 * HOUR > now) continue
      // A note is written some way into the lecture, never in its first minute.
      if (left-- === 0) return start + (20 + ((back * 17) % 60)) * 60_000
    }
  }
  return now - (back + 1) * DAY
}

export const demoNames: Record<string, string> = { MATH2100: 'Calculus 3', COMP2200: 'Algorithms and data structures', PHYS1250: 'Physics', COMP2410: 'Computer networks' }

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
  const subject = (code: string, color: string, examIn: number, examTime: string, deadlines: [string, number][]): Subject => ({
    id: newId(),
    code,
    name: demoNames[code],
    color,
    examAt: at(examIn, examTime),
    deadlines: deadlines.map(([title, inDays]) => ({ id: newId(), title, dueAt: at(inDays, '23:59') })),
    rule: defaultRule(code)
  })
  doc.subjects = [
    subject('MATH2100', '#3D6BFF', 19, '09:00', [['Exercise 10', 3]]),
    subject('COMP2200', '#F0B429', 26, '15:00', [['Exercise 9: Shortest paths', 5]]),
    subject('PHYS1250', '#FF5D8F', 31, '09:00', [['Lab report 4', 8]]),
    subject('COMP2410', '#16A37B', 38, '09:00', [])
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
  const [, , , networks] = doc.subjects
  doc.todos = [
    todo('Book the study room', 2, { dueOn: today }),
    todo('Send Sam the photos of the setup', 0, { dueOn: today, subjectId: physics.id }),
    todo('Read chapter 9 before Friday', 1, { dueOn: addDays(today, 1), subjectId: algorithms.id }),
    todo('Task 9 with two conditions', 1, { dueOn: addDays(today, 1), subjectId: calculus.id }),
    todo('Buy a birthday present for Emma', 1, { dueOn: addDays(today, 2) }),
    todo('Install Wireshark at home', 5, { dueOn: addDays(today, 4), subjectId: networks.id }),
    todo('Make a formula sheet', 12, { dueOn: addDays(today, 9), subjectId: physics.id }),
    todo('Return library books', 4),
    todo('Ask the study assistant about task 3b', 1, { subjectId: calculus.id }),
    todo('Pay the semester fee', 6, { doneAt: now })
  ]
  const habit = (name: string, ...daysAgo: number[]) => ({ id: newId(), name, days: daysAgo.map((n) => addDays(today, -n)).sort() })
  doc.habits = [habit('Walk outside', 0, 1, 3, 4, 5), habit('Read 20 pages', 1, 2, 4), habit('In bed by 23', 2, 3, 6)]
  // A term of notes: some written in a lecture, some on the bus. Lengths differ on purpose,
  // so the list has both one-liners and notes with a few lines under them.
  const note = (text: string, hoursAgo: number, more: Partial<Note> = {}): Note => ({ id: newId(), text, createdAt: now - hoursAgo * HOUR, ...more })
  const inLecture = (s: Subject, back: number, text: string, more: Partial<Note> = {}): Note => ({ id: newId(), text, subjectId: s.id, createdAt: lectureBack(s.code, back, today, now, tz), ...more })

  // Two plans the student keeps: a note whose first line is a heading is a page. The to-dos that
  // point at one are its steps, and the notes that point at one are what has been written about it.
  // One plan is months off and one is this month, so the desk shows both kinds of distance.
  const exchange = note(
    '# Exchange next autumn\nLisbon or Vienna. The point is the lab, not the weather.\n\n## What decides it\n- Lisbon: Nora\u2019s sister is there, cheap, the course list is thin\n- Vienna: better for the project line, dearer, and a flat is hard to find\n- Either way their term starts two weeks before ours, so the summer is short\n\n## Money\nThe grant covers about half. Flights are the cheap part. The deposit is not.',
    30 * 24
  )
  const flat = note('# Flat with Jonas\nFrom August, two rooms, under 9000 together, and close enough to walk.\nJonas writes to the ones on Hallvard Street, I take the rest.', 11 * 24)
  doc.todos.push(
    { id: newId(), title: 'Talk to the adviser', createdAt: now - 34 * DAY, doneAt: now - 12 * DAY, pageId: exchange.id },
    { id: newId(), title: 'Read both course lists properly', createdAt: now - 20 * DAY, dueOn: addDays(today, 5), pageId: exchange.id },
    { id: newId(), title: 'Ask whether the language test is needed', createdAt: now - 18 * DAY, pageId: exchange.id },
    { id: newId(), title: 'Renew the passport', createdAt: now - 17 * DAY, pageId: exchange.id },
    { id: newId(), title: 'Hand in the application', createdAt: now - 16 * DAY, dueOn: addDays(today, 40), pageId: exchange.id },
    { id: newId(), title: 'Write to the three on Birch Street', createdAt: now - 10 * DAY, doneAt: now - 6 * DAY, pageId: flat.id },
    { id: newId(), title: 'Viewing on Hallvard Street, 17:30', createdAt: now - 4 * DAY, dueOn: addDays(today, 1), pageId: flat.id },
    { id: newId(), title: 'Ask what the deposit is', createdAt: now - 3 * DAY, pageId: flat.id },
    { id: newId(), title: 'Set aside 6000 before June', createdAt: now - 3 * DAY, dueOn: addDays(today, 160), pageId: flat.id }
  )
  doc.notes = [
    exchange,
    flat,
    note('Holm will be one of the two names from the department. Mira did Porto last year.', 50, { pageId: exchange.id }),
    note('The board meets in February and applications close on the first.', 8 * 24, { pageId: exchange.id }),
    note('Rent is about 450 a month there, flights 1400 if they are booked in March.', 20 * 24, { pageId: exchange.id }),
    note('Jonas can pay his half from May. Before that it is on me.', 2 * 24, { pageId: flat.id }),
    note(
      'Exam: what he said to look at\nDahl went through it at the end of the lecture. All printed and handwritten aids are allowed, and he will not ask for proofs.\n- Stokes and the divergence theorem, always one of each\n- One Laplace task with a step function\n- Lagrange multipliers, most people forget the case where the gradient is zero\nBring the formula sheet, the yellow one. #exam',
      60,
      { subjectId: calculus.id, pinned: true, showOn: today }
    ),
    inLecture(
      algorithms,
      0,
      'Shortest paths\nDijkstra needs edges without negative weights. The moment one weight is below zero, a node that is already finished can still get a better path, and it never looks back.\nBellman-Ford takes negative weights and finds negative cycles, but costs O(VE).\n[x] Draw the example with five nodes again\n[ ] Do task 3 from last year with a heap\nShe said twice that this one comes on the exam. #exam'
    ),
    note('Lab report 4\n[x] Uncertainty in every table\n[ ] Units on the graphs\n[ ] Raw data from Sam\n[ ] One paragraph on why the spring constant is too low', 20, { subjectId: physics.id, pinned: true }),
    note('Ask Ida if the study group can meet at 3 instead', 3),
    note('TCP slow start is not slow. It doubles every round trip.', 27, { subjectId: networks.id }),
    inLecture(calculus, 0, 'Laplace turns a differential equation into algebra. Solve for Y(s), then go back with the table.'),
    note('Cabin trip #weekend\nSam drives, we leave Friday at 4. Bring a sleeping bag, coffee and the good head torch.\nSplit the food on the way: about 200 each.', 29),
    inLecture(algorithms, 1, 'Minimum spanning tree: Prim grows one tree, Kruskal joins many'),
    inLecture(networks, 0, 'Subnet masks\n/24 leaves 256 addresses, two of them taken. Each step down halves it: /25 is 128, /26 is 64.\nQuick way: 256 minus the last number of the mask is the block size.'),
    inLecture(physics, 1, 'Damping\nUnder, over and critical. Critical is the one that comes to rest fastest without swinging past. That is what a door closer does.'),
    inLecture(calculus, 1, 'Stokes in one sentence: the curl through a surface is the same as going around its edge.\nThe surface can be any surface with that edge, so choose the flat one. #exam'),
    inLecture(algorithms, 2, 'Heaps\nInsert and take out are both O(log n). Building one from a list is O(n), not O(n log n), because most nodes sit near the bottom.\nA priority queue is a heap with a nicer name.'),
    note('Book: The Pragmatic Programmer. Jonas has it.', 8 * 24),
    inLecture(physics, 2, 'Resonance happens when you push at the natural frequency. The bridge in the film was more complicated than that, he said.'),
    inLecture(networks, 1, 'Three-way handshake\nSYN, SYN-ACK, ACK. The numbers start at a random place so that old packets are not mistaken for new ones.\nWireshark filter: tcp.flags.syn == 1'),
    inLecture(calculus, 2, 'Good explanation of the Fourier transform\nhttps://www.youtube.com/watch?v=spUNpyF58BY\nFrom minute 7 it clicks.'),
    note('Wifi password at the reading room is on the back of the door', 11 * 24),
    inLecture(algorithms, 3, 'Breadth first gives the shortest path when every edge counts the same. Depth first gives you cycles and topological order.'),
    inLecture(calculus, 3, 'Lagrange multipliers\nGradient of f is parallel to the gradient of g where the best point is.\n[x] Task 4\n[x] Task 7\n[ ] Task 9, the one with two conditions'),
    inLecture(algorithms, 4, 'Dynamic programming: write the recursion first, then ask in which order the answers are needed. The table is only the last step. #exam'),
    inLecture(physics, 3, 'Moment of inertia for a rod: 1/12 around the middle, 1/3 around the end'),
    inLecture(networks, 2, 'DNS goes root, .no, example.edu, and then the answer is kept for as long as the TTL says'),
    inLecture(calculus, 4, 'Cylinder coordinates: do not forget the extra r. Lost 4 points on it in the midterm. #exam'),
    note('Present for Mum\nShe talked about the blue mug from the shop by the bridge. Or a massage, but ask Emma first.', 18 * 24),
    inLecture(physics, 4, 'Angular momentum is kept, so the skater spins faster when she pulls her arms in. The energy goes up too. It comes from her muscles.'),
    inLecture(algorithms, 5, 'Hash tables: keep it under 70 percent full'),
    inLecture(networks, 3, 'OSI in the order she wants it\nPhysical, link, network, transport, session, presentation, application. Only name the ones the internet really uses: link, network, transport, application. #exam'),
    inLecture(calculus, 5, 'The gradient points the steepest way up and stands at a right angle to the level curve'),
    inLecture(algorithms, 6, 'Quicksort is O(n\u00b2) on a sorted list if the first element is the pivot. Pick a random one.'),
    inLecture(physics, 5, 'Work is the area under the force curve. He draws this every single time, so it will be asked. #exam'),
    note('Running shoes: size 43 was too small, take 43.5', 29 * 24),
    inLecture(networks, 4, 'UDP when late is worse than lost: calls, games, live video'),
    inLecture(calculus, 6, 'Chain rule with many variables: draw the tree, multiply along the branches, add the branches'),
    inLecture(algorithms, 7, 'Red-black trees\nRules: the root is black, no two reds in a row, the same number of blacks on every way down.\nYou do not have to know the rotations by heart, only why the height stays under 2 log n.'),
    inLecture(physics, 6, 'Free body diagram first. Always. Then choose the axes along the slope.'),
    note('Locker 214, floor 2. The code is the year Grandad was born.', 55 * 24),
    inLecture(calculus, 7, 'Office hours: Dahl, room 1236, Wednesdays from 2. Bring the task half done, he is kinder then.')
  ]
  // A saved view: just the timetable's lectures and exams plus the study plan.
  doc.views = [{ id: newId(), name: 'Study view', calendarIds: [timetable.id, plan.id], categories: ['lecture', 'study', 'exam'] }]
  doc.ui.date = today
  return { doc, feeds }
}
