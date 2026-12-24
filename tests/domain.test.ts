import { FIRST_PICTURE } from '../src/core/pictures'
import { describe, expect, it } from 'vitest'
import { keepGuards, makeBackup, readBackup, sanitizeDoc } from '../src/core/backup'
import { DEFAULT_LOOK, DEFAULT_RULES, GRID_COLUMNS, GRID_ROWS, defaultDoc, defaultWidgets } from '../src/core/defaults'
import { demoData } from '../src/core/demo'
import { freeSlots } from '../src/core/freetime'
import { classesHeadline, homeHeadline } from '../src/core/headline'
import { parseIcs } from '../src/core/ical'
import { buildOccurrences } from '../src/core/occurrences'
import { planStudySessions } from '../src/core/planner'
import { normalizeChanges } from '../src/core/proposals'
import { parseQuickAdd } from '../src/core/quickadd'
import { reduce, undoLabel } from '../src/core/reducer'
import { examPace, streak } from '../src/core/stats'
import { categorize, classifyText, defaultRule, findCourseCodes, hasWord, shortTitle, subjectStats, suggestSubjects } from '../src/core/subjects'
import { DAY, HOUR, MIN, atTime, dayKey, toLocalIso, weekdayOf } from '../src/core/time'
import { TOOLS, ToolError, runTool, type ToolContext } from '../src/core/tools'
import type { Doc, Feeds, Proposal, Subject } from '../src/core/types'

const OSLO = 'Europe/Oslo'
// Friday 13 November 2026, 16:40 in Oslo.
const NOW = Date.parse('2026-11-13T15:40:00Z')
const subject = (code: string, extra: Partial<Subject> = {}): Subject => ({ id: 's-' + code, code, name: code, color: '#3D6BFF', deadlines: [], rule: defaultRule(code), ...extra })

describe('subjects and lecture types', () => {
  it('says a class once where room is short', () => {
    const calc = { code: 'MATH2100', name: 'Calculus 3' }
    expect(shortTitle('MATH2100 Calculus 3 - Lecture', calc)).toBe('MATH2100 Lecture')
    expect(shortTitle('Calculus 3 (MATH2100) Lecture', calc)).toBe('MATH2100 Lecture')
    expect(shortTitle('CS 101: Intro to Programming: Lab', { code: 'CS 101', name: 'Intro to Programming' })).toBe('CS 101 Lab')
    expect(shortTitle('COMP2410 Nets - Services – Lecture', { code: 'COMP2410', name: 'Nets – Services' })).toBe('COMP2410 Lecture')
    // Nothing would be left, or it is not the class's own name.
    for (const title of ['MATH2100 Calculus 3', 'Calculus 3 lecture', 'MATH2100 Calculus 30 lecture', 'Review MATH2100: Laplace']) expect(shortTitle(title, calc)).toBe(title)
    expect(shortTitle('Biology lecture', { code: '', name: 'Biology' })).toBe('Biology lecture')
  })

  // Title shapes seen in NTNU timetable exports (TP / 1024) and hand-made calendars.
  const titles: [string, string][] = [
    ['MATH2100 Matematikk 3 - Forelesning', 'lecture'],
    ['MATH2100 Forelesning (F1)', 'lecture'],
    ['Lecture: MATH2100 Calculus 3', 'lecture'],
    ['MATH2100 Matematikk 3 - Øving', 'exercise'],
    ['MATH2100 Øvingsforelesning', 'exercise'],
    ['MATH2100 Regneøving', 'exercise'],
    ['COMP2200 Øvingstime', 'exercise'],
    ['PHYS1250 Fysikk - Lab', 'lab'],
    ['PHYS1250 Laboratorium gr. 4', 'lab'],
    ['COMP2200 Kollokvie', 'seminar'],
    ['MATH2100 Eksamen', 'exam'],
    ['MATH2100 Skriftlig skoleeksamen', 'exam'],
    ['MATH2100 Midterm exam', 'exam'],
    ['MATH2100 Eksamensorakel', 'exercise'],
    ['MATH2100 Eksamensverksted', 'seminar'],
    ['MATH2100 Seminar Prøveeksamen-gjennomgang', 'seminar'],
    ['MATH2100 Exam review', 'other'],
    ['MATH2100 Lectures About the exam', 'lecture'],
    ['MATH2100 Lecture hall A exam', 'exam'],
    ['MATH2100 Practice exam', 'other'],
    ['MATH2100 Lecture: exam preparation', 'lecture'],
    ['MATH2100 Mattelab 4', 'lab'],
    ['MATH2100 Fellesøving Parallell 1', 'exercise'],
    ['MATH2100 Collab with the library', 'other'],
    ['MATH2100', 'other'],
    ['Available slots at the gym', 'other'],
    ['Moving day', 'other']
  ]
  it.each(titles)('classifies "%s" as %s', (title, expected) => {
    expect(classifyText(title)).toBe(expected)
  })

  it('goes by the title, not by the room or the prose in the description', () => {
    const hall = 'MATH2100\nLectures .\nFunctions of several variables, see the exam from last year.\n\nOld exam hall: https://maps.example/?room=1'
    expect(categorize('MATH2100 Lectures', undefined, hall)).toBe('lecture')
    expect(categorize('MATH2100 Course 4', undefined, hall.replace('Lectures .\n', ''))).toBe('other')
    expect(categorize('MATH2100', undefined, 'Type: Lecture\nTeacher: somebody')).toBe('lecture')
  })

  it('matches short words only as whole words', () => {
    expect(hasWord('PHYS1250 Lab', 'lab')).toBe(true)
    expect(hasWord('Collaboration', 'lab')).toBe(false)
    expect(hasWord('math2100 forelesning', 'MATH2100')).toBe(true)
  })

  it('lets a subject rule override the built-in words', () => {
    const s = subject('EXPH0300', { rule: { ...defaultRule('EXPH0300'), lectureWords: ['plenumstime'], excludeWords: ['digital'], countUnlabeled: false } })
    expect(categorize('EXPH0300 Plenumstime', s)).toBe('lecture')
    expect(categorize('EXPH0300 Forelesning (digital)', s)).toBe('other')
    expect(categorize('EXPH0300', s)).toBe('other')
    expect(categorize('EXPH0300', { ...s, rule: { ...s.rule, countUnlabeled: true } })).toBe('lecture')
  })

  it('suggests subjects from course codes in a feed', () => {
    expect(findCourseCodes('MATH2100 og COMP2200, rom R1')).toEqual(['MATH2100', 'COMP2200'])
    const items = [
      { title: 'MATH2100 Matematikk 3 - Forelesning' },
      { title: 'MATH2100 Matematikk 3 - Øving' },
      { title: 'COMP2200 Algoritmer og datastrukturer - Forelesning' },
      { title: 'COMP2200 Algoritmer og datastrukturer - Forelesning' },
      { title: 'PHYS1250 Fysikk - Lab' },
      { title: 'Dentist' }
    ]
    const out = suggestSubjects(items, [subject('COMP2200')])
    expect(out).toEqual([{ code: 'MATH2100', name: 'Matematikk 3', events: 2, lectures: 1 }])
  })
})

describe('lecture backlog', () => {
  const { doc, feeds } = demoData(NOW, OSLO)
  const occ = buildOccurrences(doc, feeds, { from: NOW - 200 * DAY, to: NOW + 200 * DAY, includeHidden: true })
  const m3 = doc.subjects.find((s) => s.code === 'MATH2100')!

  it('counts only lectures, and only held ones as debt', () => {
    const st = subjectStats(m3, occ, NOW)
    // 17 Monday and 16 Thursday lectures; the exercise class is not counted.
    expect(st.total).toBe(33)
    expect(st.held).toBe(st.reviewed + st.backlog.length)
    expect(st.backlog).toHaveLength(3)
    expect(st.backlog.every((o) => o.category === 'lecture' && o.end <= NOW && !o.done)).toBe(true)
    expect(occ.some((o) => o.subjectId === m3.id && o.category === 'exercise')).toBe(true)
  })

  it('treats held lectures as reviewed when the subject says attending is enough', () => {
    const st = subjectStats({ ...m3, autoAttend: true }, occ, NOW)
    expect(st.backlog).toHaveLength(0)
    expect(st.reviewed).toBe(st.held)
  })

  it('never marks anything done by itself', () => {
    const fresh = { ...doc, overlays: {} }
    const list = buildOccurrences(fresh, feeds, { from: NOW - 200 * DAY, to: NOW, includeHidden: true })
    expect(list.filter((o) => o.source === 'feed' && o.done)).toHaveLength(0)
  })

  it('keeps check-offs when the feed is fetched again', () => {
    const cal = doc.calendars.find((c) => c.name === 'Timetable')!
    const before = subjectStats(m3, occ, NOW).reviewed
    // A refresh replaces the parsed feed wholesale; overlays live in the document.
    const refetched: Feeds = { ...feeds, [cal.id]: { ...feeds[cal.id], events: feeds[cal.id].events.map((e) => ({ ...e })), fetchedAt: NOW + 1 } }
    const after = buildOccurrences(doc, refetched, { from: NOW - 200 * DAY, to: NOW + 200 * DAY, includeHidden: true })
    expect(subjectStats(m3, after, NOW).reviewed).toBe(before)
    expect(before).toBeGreaterThan(10)
  })

  it('reviews the linked lecture when a study session is ticked off, and back again', () => {
    const lecture = subjectStats(m3, occ, NOW).backlog[0]
    const plan = doc.calendars.find((c) => c.name === 'Study plan')!
    let d = reduce(doc, { type: 'event/add', event: { id: 'sess', calendarId: plan.id, title: 'Review', start: NOW + HOUR, end: NOW + 2 * HOUR, linkedLectureKeys: [lecture.key] } })
    d = reduce(d, { type: 'done/set', key: 'l:sess', done: true, at: NOW })
    expect(d.overlays[lecture.key.slice(2)]).toEqual({ done: true, doneAt: NOW })
    const rebuilt = buildOccurrences(d, feeds, { from: NOW - 200 * DAY, to: NOW + 200 * DAY, includeHidden: true })
    expect(subjectStats(m3, rebuilt, NOW).backlog).toHaveLength(2)
    d = reduce(d, { type: 'done/set', key: 'l:sess', done: false, at: NOW })
    expect(d.overlays[lecture.key.slice(2)]).toBeUndefined()
  })

  it('reports exam pace', () => {
    const st = subjectStats(m3, occ, NOW)
    const pace = examPace(m3, st, NOW, OSLO, doc.rules)!
    expect(pace.daysLeft).toBe(19)
    expect(pace.status).toBe('behind')
    expect(examPace({ ...m3, examAt: NOW + DAY }, st, NOW, OSLO, doc.rules)!.status).toBe('atRisk')
    expect(examPace(m3, { ...st, reviewed: st.total, backlog: [] }, NOW, OSLO, doc.rules)!.status).toBe('done')
  })
})

describe('free time', () => {
  const rules = { ...DEFAULT_RULES, earliestStart: '08:00', latestEnd: '18:00', bufferMinutes: 15, daysOff: [0] }
  const day = '2026-11-16'
  const t = (hhmm: string, d = day) => atTime(d, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)), OSLO)
  const show = (slots: { start: number; end: number }[]) => slots.map((s) => `${toLocalIso(s.start, OSLO).slice(5, 16)}-${toLocalIso(s.end, OSLO).slice(11, 16)}`)

  it('carves appointments and their buffer out of the allowed hours', () => {
    const slots = freeSlots({ busy: [{ start: t('10:15'), end: t('12:00') }, { start: t('14:15'), end: t('16:00') }], from: t('00:00'), to: t('00:00', '2026-11-17'), rules, tz: OSLO, minMinutes: 60 })
    expect(show(slots)).toEqual(['11-16T08:00-10:00', '11-16T12:15-14:00', '11-16T16:15-18:00'])
  })

  it('skips days off, short gaps and time that has passed', () => {
    const slots = freeSlots({ busy: [{ start: t('09:00', '2026-11-14'), end: t('17:30', '2026-11-14') }], from: t('00:00', '2026-11-13'), to: t('00:00', '2026-11-17'), rules, tz: OSLO, minMinutes: 60, now: NOW })
    // Friday after 16:40, Saturday only before 08:45 (too short), Sunday off, Monday free.
    expect(show(slots)).toEqual(['11-13T16:40-18:00', '11-16T08:00-18:00'])
  })
})

describe('quick add', () => {
  const today = '2026-11-13' // Friday
  it('reads the example from the brief', () => {
    expect(parseQuickAdd('Math exercise fri 14-16', today)).toEqual({ title: 'Math exercise', date: '2026-11-13', allDay: false, startMin: 840, endMin: 960 })
  })
  const cases: [string, Partial<ReturnType<typeof parseQuickAdd>>][] = [
    ['Dentist tomorrow 9:30 for 45min', { title: 'Dentist', date: '2026-11-14', startMin: 570, endMin: 615 }],
    ['Hand in report 25.11', { title: 'Hand in report', date: '2026-11-25', allDay: true }],
    ['Lunch with Kari next monday 12-13', { title: 'Lunch with Kari', date: '2026-11-16', startMin: 720, endMin: 780 }],
    ['Gym mon 6pm', { title: 'Gym', date: '2026-11-16', startMin: 1080, endMin: 1140 }],
    ['Study group 2-4pm wednesday #events', { title: 'Study group', date: '2026-11-18', startMin: 840, endMin: 960, calendarHint: 'events' }],
    ['Math 3 exercise 25 nov 10:15-12:00', { title: 'Math 3 exercise', date: '2026-11-25', startMin: 615, endMin: 720 }],
    ['Exam 3.1 09:00', { title: 'Exam', date: '2027-01-03', startMin: 540 }],
    ['MATH2100 review 2h at 14', { title: 'MATH2100 review', date: today, startMin: 840, endMin: 960 }],
    ['Read chapter 5', { title: 'Read chapter 5', date: today, allDay: true }]
  ]
  it.each(cases)('parses "%s"', (text, expected) => {
    expect(parseQuickAdd(text, today)).toMatchObject(expected!)
  })
  it('returns nothing for empty input', () => {
    expect(parseQuickAdd('   ', today)).toBeNull()
  })
})

describe('proposals', () => {
  const base = () => {
    const { doc, feeds } = demoData(NOW, OSLO)
    return { doc, feeds }
  }

  it('refuses to touch subscribed calendars', () => {
    const { doc, feeds } = base()
    const feedKey = buildOccurrences(doc, feeds, { from: NOW, to: NOW + 7 * DAY }).find((o) => o.source === 'feed')!.key
    const { changes, errors } = normalizeChanges(
      [
        { op: 'create_event', calendar: 'Timetable', title: 'x', start: '2026-11-16T10:00', end: '2026-11-16T11:00' },
        { op: 'delete_event', event_id: feedKey },
        { op: 'update_event', event_id: feedKey, title: 'renamed' },
        { op: 'create_calendar', name: 'Timetable' },
        { op: 'format_disk' }
      ],
      doc
    )
    expect(changes).toHaveLength(0)
    expect(errors).toHaveLength(5)
    expect(errors[0]).toMatch(/read-only/)
  })

  it('validates times and creates missing calendars as an explicit step', () => {
    const { doc } = base()
    const { changes, errors } = normalizeChanges(
      [
        { op: 'create_event', calendar: 'Exam prep', title: 'Revision', start: '2026-11-16T10:00', end: '2026-11-16T11:30', subject: 'PHYS1250' },
        { op: 'create_event', calendar: 'Exam prep', title: 'Backwards', start: '2026-11-16T12:00', end: '2026-11-16T11:00' },
        { op: 'create_event', title: 'No times' }
      ],
      doc
    )
    expect(errors).toHaveLength(2)
    expect(changes.map((c) => c.op)).toEqual(['create_calendar', 'create_event'])
    expect(changes[1]).toMatchObject({ start: Date.parse('2026-11-16T09:00:00Z'), subjectId: doc.subjects.find((s) => s.code === 'PHYS1250')!.id })
  })

  it('changes nothing until accepted, applies only what was accepted, and can be partly rejected', () => {
    const { doc } = base()
    const existing = doc.events[0]
    const { changes } = normalizeChanges(
      [
        { op: 'create_event', calendar: 'Exam prep', title: 'A', start: '2026-11-16T10:00', end: '2026-11-16T11:30' },
        { op: 'create_event', calendar: 'Exam prep', title: 'B', start: '2026-11-17T10:00', end: '2026-11-17T11:30' },
        { op: 'update_event', event_id: existing.id, start: '2026-11-18T10:00', end: '2026-11-18T11:30' },
        { op: 'delete_event', event_id: doc.events[1].id }
      ],
      doc
    )
    const proposal: Proposal = { id: 'p1', createdAt: NOW, source: 'mcp', rationale: 'test', changes, status: 'pending' }
    const pending = reduce(doc, { type: 'proposal/add', proposal })
    expect(pending.events).toEqual(doc.events)
    expect(pending.calendars).toEqual(doc.calendars)

    const [, a, b, upd, del] = changes
    const edited = reduce(pending, { type: 'proposal/editChange', proposalId: 'p1', changeId: a.id, start: NOW + DAY, end: NOW + DAY + HOUR })
    const partly = reduce(edited, { type: 'proposal/resolve', proposalId: 'p1', accept: [a.id, upd.id], reject: [b.id], at: NOW })
    expect(partly.calendars.some((c) => c.name === 'Exam prep' && c.kind === 'local')).toBe(true)
    expect(partly.events.filter((e) => e.title === 'A')).toMatchObject([{ start: NOW + DAY, end: NOW + DAY + HOUR }])
    expect(partly.events.some((e) => e.title === 'B')).toBe(false)
    expect(partly.events.find((e) => e.id === existing.id)!.start).toBe(Date.parse('2026-11-18T09:00:00Z'))
    expect(partly.events.some((e) => e.id === doc.events[1].id)).toBe(true)
    expect(partly.proposals[0].status).toBe('pending')

    const done = reduce(partly, { type: 'proposal/resolve', proposalId: 'p1', accept: [del.id], reject: [], at: NOW })
    expect(done.events.some((e) => e.id === doc.events[1].id)).toBe(false)
    expect(done.proposals[0].status).toBe('partial')
    expect(undoLabel({ type: 'proposal/resolve', proposalId: 'p1', accept: [del.id], reject: [], at: NOW })).toBe('Proposal applied')
  })

  it('drops the calendar step when every event for it is rejected', () => {
    const { doc } = base()
    const { changes } = normalizeChanges([{ op: 'create_event', calendar: 'Exam prep', title: 'A', start: '2026-11-16T10:00', end: '2026-11-16T11:30' }], doc)
    const p: Proposal = { id: 'p2', createdAt: NOW, source: 'mcp', rationale: '', changes, status: 'pending' }
    const out = reduce(reduce(doc, { type: 'proposal/add', proposal: p }), { type: 'proposal/resolve', proposalId: 'p2', accept: [], reject: [changes[1].id], at: NOW })
    expect(out.calendars).toEqual(doc.calendars)
    expect(out.proposals[0].status).toBe('rejected')
  })
})

describe('built-in planner', () => {
  const { doc, feeds } = demoData(NOW, OSLO)
  const occ = buildOccurrences(doc, feeds, { from: NOW - 200 * DAY, to: NOW + 200 * DAY, includeHidden: true })
  const from = atTime('2026-11-16', 0, OSLO)
  const to = atTime('2026-11-23', 0, OSLO)
  const plan = planStudySessions({ doc, occurrences: occ, from, to, now: NOW })
  const sessions = plan.changes.flatMap((c) => (c.op === 'create_event' ? [c] : []))

  it('plans every unreviewed lecture once, linked to its lecture', () => {
    expect(plan.placed).toBe(7)
    expect(plan.unplaced).toBe(0)
    expect(new Set(sessions.flatMap((s) => s.linkedLectureKeys)).size).toBe(7)
    expect(sessions.every((s) => s.calendar === 'Study plan' && s.category === 'study' && s.subjectId)).toBe(true)
    expect(plan.rationale).toMatch(/Planned 7 review sessions/)
  })

  it('follows the planning rules', () => {
    const busy = occ.filter((o) => !o.allDay && o.end > from && o.start < to)
    const perDay = new Map<string, number>()
    for (const s of sessions) {
      const day = dayKey(s.start, OSLO)
      perDay.set(day, (perDay.get(day) ?? 0) + (s.end - s.start) / MIN)
      expect(doc.rules.daysOff).not.toContain(weekdayOf(day))
      expect(s.start).toBeGreaterThanOrEqual(atTime(day, 8 * 60, OSLO))
      expect(s.end).toBeLessThanOrEqual(atTime(day, 20 * 60, OSLO))
      expect(s.end - s.start).toBe(doc.rules.lectureMinutes * MIN)
      // Buffer around every appointment.
      for (const b of busy) expect(s.end <= b.start - 15 * MIN || s.start >= b.end + 15 * MIN).toBe(true)
      // Break between sessions.
      for (const other of sessions) if (other !== s) expect(s.end <= other.start - 15 * MIN || s.start >= other.end + 15 * MIN).toBe(true)
    }
    for (const minutes of perDay.values()) expect(minutes).toBeLessThanOrEqual(doc.rules.maxStudyHoursPerDay * 60)
    // Spread out rather than stacked on one day.
    expect(perDay.size).toBeGreaterThanOrEqual(4)
  })

  it('starts with the nearest exam and honours a limit', () => {
    const three = planStudySessions({ doc, occurrences: occ, from, to, now: NOW, limit: 3 })
    const codes = three.changes.flatMap((c) => (c.op === 'create_event' ? [doc.subjects.find((s) => s.id === c.subjectId)!.code] : []))
    expect(codes).toEqual(['MATH2100', 'COMP2200', 'PHYS1250'])
  })

  it('does not plan a lecture that already has an open session', () => {
    const key = sessions[0].linkedLectureKeys![0]
    const planCal = doc.calendars.find((c) => c.name === 'Study plan')!
    const withSession: Doc = { ...doc, events: [...doc.events, { id: 'open', calendarId: planCal.id, title: 'Review', start: NOW + DAY, end: NOW + DAY + HOUR, linkedLectureKeys: [key] }] }
    const again = planStudySessions({ doc: withSession, occurrences: buildOccurrences(withSession, feeds, { from: NOW - 200 * DAY, to: NOW + 200 * DAY, includeHidden: true }), from, to, now: NOW })
    expect(again.placed).toBe(6)
  })

  it('tells lectures that are planned already from none to catch up on', () => {
    const at = { from: NOW - 200 * DAY, to: NOW + 200 * DAY, includeHidden: true }
    const waiting: Doc = { ...doc, proposals: [{ id: 'p', createdAt: NOW, source: 'planner', rationale: '', status: 'pending', changes: sessions }] }
    const ticked: Doc = { ...doc, subjects: doc.subjects.map((s) => ({ ...s, autoAttend: true })) }
    const says = (d: Doc) => planStudySessions({ doc: d, occurrences: buildOccurrences(d, feeds, at), from, to, now: NOW }).rationale
    expect(says(waiting)).toMatch(/planned already/)
    expect(says(ticked)).toMatch(/no unreviewed lectures/)
  })

  it('says so when the rules leave no room', () => {
    const tight: Doc = { ...doc, rules: { ...doc.rules, daysOff: [0, 1, 2, 3, 4, 5, 6] } }
    const none = planStudySessions({ doc: tight, occurrences: occ, from, to, now: NOW })
    expect(none.changes).toHaveLength(0)
    expect(none.rationale).toMatch(/No free time/)
  })
})

describe('assistant tools', () => {
  const setup = () => {
    const { doc, feeds } = demoData(NOW, OSLO)
    const proposals: Proposal[] = []
    const ctx: ToolContext = { doc, feeds, now: NOW, source: 'test', addProposal: (p) => (proposals.push(p), 'pending') }
    return { doc, feeds, ctx, proposals }
  }

  it('offers no tool that writes directly', () => {
    expect(TOOLS.map((t) => t.name)).toEqual(['list_calendars', 'list_events', 'list_subjects', 'get_lecture_backlog', 'get_planning_rules', 'find_free_time', 'get_canvas', 'get_notes', 'propose_changes', 'ask_user'])
  })

  it('reads open to-dos and notes, for one class or by words', () => {
    const { ctx, doc } = setup()
    type Out = { todos: { todo_id: string; title: string; due?: string; subject?: string }[]; notes: { text: string; subject?: string }[] }
    const all = runTool('get_notes', {}, ctx) as Out
    expect(all.todos.map((x) => x.todo_id)).toEqual(doc.todos.filter((x) => !x.doneAt).map((x) => x.id))
    expect(all.notes).toHaveLength(doc.notes.length)
    const code = all.notes.find((n) => n.subject)!.subject!
    const one = runTool('get_notes', { subject: code.toLowerCase() }, ctx) as Out
    expect(one.notes.length).toBeGreaterThan(0)
    expect([...one.notes, ...one.todos].every((x) => x.subject === code)).toBe(true)
    expect((runTool('get_notes', { search: 'LIBRARY books' }, ctx) as Out).todos.map((x) => x.title)).toEqual(['Return library books'])
    expect(() => runTool('get_notes', { subject: 'Nope' }, ctx)).toThrow(ToolError)
  })

  it('says nothing of the notes when they are private', () => {
    const { ctx, doc } = setup()
    const closed = { ...ctx, doc: { ...doc, settings: { ...doc.settings, shareNotes: false } } }
    for (const args of [{}, { search: doc.notes[0].text.split(' ')[0] }]) {
      const out = runTool('get_notes', args, closed) as { todos: unknown[]; notes: unknown[]; notes_private?: string }
      expect(out.notes).toEqual([])
      expect(out.notes_private).toBeTruthy()
    }
    expect((runTool('get_notes', {}, closed) as { todos: unknown[] }).todos.length).toBeGreaterThan(0)
    const everything = JSON.stringify(TOOLS.filter((x) => !['propose_changes', 'ask_user', 'find_free_time', 'list_events'].includes(x.name)).map((x) => runTool(x.name, {}, closed)))
    for (const n of doc.notes) expect(everything).not.toContain(JSON.stringify(n.text).slice(1, 40))
  })

  it('keeps the notes on events private too', () => {
    const { ctx, doc, feeds } = setup()
    const lecture = buildOccurrences(doc, feeds, { from: NOW - 7 * DAY, to: NOW + 7 * DAY }).find((o) => o.source === 'feed')!
    const event = doc.events.find((e) => !e.allDay && e.start > NOW - 7 * DAY && e.start < NOW + 7 * DAY)!
    const written: Doc = {
      ...doc,
      events: doc.events.map((e) => (e === event ? { ...e, notes: 'secret on mine' } : e)),
      overlays: { ...doc.overlays, [lecture.key.slice(2)]: { ...doc.overlays[lecture.key.slice(2)], note: 'secret on a lecture' } }
    }
    const list = (shareNotes: boolean) => JSON.stringify(runTool('list_events', { from: dayKey(NOW - 7 * DAY, OSLO), to: dayKey(NOW + 7 * DAY, OSLO) }, { ...ctx, doc: { ...written, settings: { ...written.settings, shareNotes } } }))
    expect(list(true)).toContain('secret on mine')
    expect(list(true)).toContain('secret on a lecture')
    expect(list(false)).not.toContain('secret')
    // So it does not write over them without knowing.
    expect(list(false)).toContain('"notes_private":true')
  })

  it('suggests to-dos and notes, and changes nothing until they are accepted', () => {
    const { ctx, doc, proposals } = setup()
    const before = JSON.stringify(doc)
    const open = doc.todos.find((x) => !x.doneAt && !x.eventId)!
    const s = doc.subjects[0]
    const res = runTool(
      'propose_changes',
      {
        rationale: 'As asked.',
        changes: [
          { op: 'create_todo', title: 'Buy a calculator', due: '2026-11-20', subject: s.code },
          { op: 'create_note', text: 'Room is locked\nUse the back door' },
          { op: 'update_todo', todo_id: open.id, done: true },
          { op: 'create_todo', title: 'Bad day', due: '2026-02-31' },
          { op: 'create_todo', title: ' ' },
          { op: 'create_note', text: '' },
          { op: 'update_todo', todo_id: 'gone', done: true },
          { op: 'update_todo', todo_id: open.id, done: false }
        ]
      },
      ctx
    ) as { changes_shown_to_user: number; skipped: string[] }
    expect(res.changes_shown_to_user).toBe(3)
    expect(res.skipped).toHaveLength(5)
    expect(JSON.stringify(doc)).toBe(before)

    const filed = reduce(doc, { type: 'proposal/add', proposal: proposals[0] })
    const ids = proposals[0].changes.map((c) => c.id)
    const next = reduce(filed, { type: 'proposal/resolve', proposalId: proposals[0].id, accept: ids.slice(0, 1).concat(ids[2]), reject: [ids[1]], at: NOW })
    expect(next.todos.find((x) => x.title === 'Buy a calculator')).toMatchObject({ dueOn: '2026-11-20', subjectId: s.id, createdAt: NOW })
    expect(next.todos.find((x) => x.id === open.id)!.doneAt).toBe(NOW)
    expect(next.notes).toEqual(doc.notes)
    expect(next.proposals.at(-1)!.status).toBe('partial')
    expect(sanitizeDoc(JSON.parse(JSON.stringify(next)), '2026-11-13').proposals.at(-1)).toEqual(next.proposals.at(-1))
  })

  it('moves a to-do to another day, or to none, and ticks the event it was planned for', () => {
    const { doc } = setup()
    const event = doc.events[0]
    const planned: Doc = { ...doc, todos: [{ id: 'a', title: 'Read', createdAt: NOW, dueOn: '2026-11-20', eventId: event.id }] }
    const apply = (change: object) => {
      const { changes, errors } = normalizeChanges([{ op: 'update_todo', todo_id: 'a', ...change }], planned)
      expect(errors).toEqual([])
      const p: Proposal = { id: 'p', createdAt: NOW, source: 'test', rationale: '', changes, status: 'pending' }
      return reduce({ ...planned, proposals: [p] }, { type: 'proposal/resolve', proposalId: 'p', accept: changes.map((c) => c.id), reject: [], at: NOW })
    }
    expect(apply({ due: '2026-11-25' }).todos[0].dueOn).toBe('2026-11-25')
    expect(apply({ due: '' }).todos[0]).not.toHaveProperty('dueOn')
    expect(apply({ title: 'Read twice' }).todos[0]).toMatchObject({ title: 'Read twice', dueOn: '2026-11-20' })
    const done = apply({ done: true })
    expect([done.todos[0].doneAt, done.events[0].done]).toEqual([NOW, true])
  })

  it('lists events in local time and marks what is editable', () => {
    const { ctx } = setup()
    const res = runTool('list_events', { from: '2026-11-16', to: '2026-11-17' }, ctx) as { events: { title: string; start: string; editable: boolean; subject?: string; category: string }[] }
    const lecture = res.events.find((e) => e.title.startsWith('MATH2100'))!
    expect(lecture).toMatchObject({ start: '2026-11-16T10:15', editable: false, subject: 'MATH2100', category: 'lecture', weekday: 'Monday' })
  })

  it('reports backlog, rules and free time', () => {
    const { ctx } = setup()
    const backlog = runTool('get_lecture_backlog', { subject: 'math2100' }, ctx) as { backlog: number; unreviewed_lectures: { key: string }[] }[]
    expect(backlog[0].backlog).toBe(3)
    expect(backlog[0].unreviewed_lectures[0].key).toMatch(/^f:demo-timetable/)
    expect(runTool('get_planning_rules', {}, ctx)).toMatchObject({ now: '2026-11-13T16:40', today: 'Friday', days_off: ['Sunday'], default_minutes_per_lecture: 90 })
    const free = runTool('find_free_time', { from: '2026-11-17', to: '2026-11-18' }, ctx) as { slots: { start: string; end: string }[] }
    // Tuesday: lecture 12:15-14:00, doctor 14:30-15:15, work 16:00-20:00, each with a 15 minute buffer.
    expect(free.slots).toEqual([{ day: '2026-11-17', weekday: 'Tuesday', start: '2026-11-17T08:00', end: '2026-11-17T12:00', minutes: 240 }])
    const short = runTool('find_free_time', { from: '2026-11-17', to: '2026-11-18', min_minutes: 15 }, ctx) as { slots: { start: string; end: string }[] }
    expect(short.slots.map((s) => `${s.start.slice(11)}-${s.end.slice(11)}`)).toEqual(['08:00-12:00', '15:30-15:45'])
  })

  it('files proposals without changing the document', () => {
    const { ctx, doc, proposals } = setup()
    const before = JSON.stringify(doc)
    const res = runTool('propose_changes', { rationale: 'Monday: one session.', changes: [{ op: 'create_event', title: 'Review', start: '2026-11-16T16:30', end: '2026-11-16T18:00', subject: 'MATH2100' }, { op: 'delete_event', event_id: 'f:whatever' }] }, ctx) as { changes_shown_to_user: number; skipped: string[] }
    expect(JSON.stringify(doc)).toBe(before)
    expect(res.changes_shown_to_user).toBe(1)
    expect(res.skipped).toHaveLength(1)
    expect(proposals).toHaveLength(1)
    expect(proposals[0]).toMatchObject({ status: 'pending', source: 'test', rationale: 'Monday: one session.' })
  })

  it('answers bad input with readable errors', () => {
    const { ctx } = setup()
    expect(() => runTool('list_events', { from: 'monday', to: 'friday' }, ctx)).toThrow(ToolError)
    expect(() => runTool('propose_changes', { changes: [{ op: 'delete_event', event_id: 'f:x' }], rationale: '' }, ctx)).toThrow(/Nothing could be proposed/)
    expect(() => runTool('run_shell', {}, ctx)).toThrow(/Unknown tool/)
    expect(runTool('ask_user', { question: 'When is your shift?' }, ctx)).toMatchObject({ message: expect.stringMatching(/no chat window/) })
  })
})

describe('reducer', () => {
  it('only lets local calendars hold events', () => {
    const { doc } = demoData(NOW, OSLO)
    const feedCal = doc.calendars.find((c) => c.kind === 'subscribed')!
    const out = reduce(doc, { type: 'event/add', event: { id: 'x', calendarId: feedCal.id, title: 'x', start: NOW, end: NOW + HOUR } })
    expect(out.events).toEqual(doc.events)
    expect(reduce(doc, { type: 'event/update', id: doc.events[0].id, patch: { calendarId: feedCal.id } }).events).toEqual(doc.events)
  })

  it('removes a calendar with its events and keeps overlays tidy', () => {
    const { doc } = demoData(NOW, OSLO)
    const plan = doc.calendars.find((c) => c.name === 'Study plan')!
    const out = reduce(doc, { type: 'calendar/remove', id: plan.id })
    expect(out.events.every((e) => e.calendarId !== plan.id)).toBe(true)
    let d = reduce(doc, { type: 'overlay/set', key: 'uid::rid', patch: { note: 'bring calculator' } })
    expect(d.overlays['uid::rid']).toEqual({ note: 'bring calculator' })
    d = reduce(d, { type: 'overlay/set', key: 'uid::rid', patch: { note: '' } })
    expect('uid::rid' in d.overlays).toBe(false)
  })

  it('counts streaks', () => {
    const days = new Set(['2026-11-13', '2026-11-12', '2026-11-11', '2026-11-08', '2026-11-07', '2026-11-06', '2026-11-05'])
    expect(streak(days, '2026-11-13')).toEqual({ current: 3, best: 4, todayDone: true })
    expect(streak(days, '2026-11-14')).toEqual({ current: 3, best: 4, todayDone: false })
    expect(streak(days, '2026-11-16').current).toBe(0)
  })
})

describe('backup and damaged data', () => {
  const today = '2026-11-13'

  it('round-trips a full backup', () => {
    const { doc, feeds } = demoData(NOW, OSLO)
    const restored = readBackup(JSON.stringify(makeBackup(doc, feeds, NOW)), today)
    expect(restored.doc).toEqual(JSON.parse(JSON.stringify(doc)))
    expect(restored.feeds).toEqual(JSON.parse(JSON.stringify(feeds)))
  })

  it('never opens what the assistant may do any wider than it is today', () => {
    const doc = defaultDoc(today)
    // An old file knows nothing of the two settings that hold the assistant back.
    const { shareNotes: _a, reviewChanges: _b, ...before } = doc.settings
    const old = readBackup(JSON.stringify({ ...doc, settings: before }), today).doc
    const open = { ...doc.settings, shareNotes: true, reviewChanges: false }
    const strict = { ...doc.settings, shareNotes: false, reviewChanges: true }
    expect(keepGuards({ ...old, settings: open }, { ...old, settings: strict }).settings).toMatchObject({ shareNotes: false, reviewChanges: true })
    expect(keepGuards(old, { ...old, settings: strict }).settings.shareNotes).toBe(false)
    expect(keepGuards({ ...old, settings: strict }, { ...old, settings: open }).settings).toMatchObject({ shareNotes: false, reviewChanges: true })
    expect(keepGuards({ ...old, settings: open }, { ...old, settings: open }).settings).toEqual(open)
  })
  it('never lets a backup open Canvas to the assistant again', () => {
    const base = defaultDoc(today)
    const said = (assistant?: boolean) => ({ ...base, canvas: { ...base.canvas, ...(assistant === undefined ? {} : { assistant }) } })
    const after = (then?: boolean, now?: boolean) => keepGuards(said(then), said(now)).canvas.assistant
    expect([after(true, false), after(undefined, false), after(false, true), after(true, true)]).toEqual([false, false, false, true])
    // Never asked on this computer: the choice is made here, not in the file.
    expect(after(true)).toBeUndefined()
  })
  it('rejects files that are not backups, with a message', () => {
    expect(() => readBackup('{ not json', today)).toThrow(/not valid JSON/)
    expect(() => readBackup('[1,2,3]', today)).toThrow(/Not a Pace data file/)
    expect(() => readBackup('{"hello":"world"}', today)).toThrow(/Not a Pace data file/)
  })

  it('keeps the good parts of a damaged document', () => {
    const good = defaultDoc(today)
    const calId = good.calendars[0].id
    const damaged = {
      calendars: [...good.calendars, null, { name: 'no id' }, { id: 'c9', name: 'Odd', color: 'red', kind: 'weird' }],
      events: [
        { id: 'e1', calendarId: calId, title: 'Fine', start: NOW, end: NOW + HOUR },
        { id: 'e2', calendarId: 'missing-calendar', title: 'Orphan', start: NOW, end: NOW + HOUR },
        { id: 'e3', calendarId: calId, title: 'No times' },
        'garbage'
      ],
      subjects: [{ id: 's1', code: 'MATH2100' }, 42],
      overlays: { 'uid::': { done: true }, bad: 'x' },
      widgets: [{ id: 'w1', type: 'agenda' }, { id: 'w2', type: 'crypto-miner' }],
      settings: { theme: 'neon', timezone: 'Mars/Olympus', weekStart: 0, dayStartHour: 30 },
      rules: { earliestStart: 'early', maxStudyHoursPerDay: 'lots', daysOff: [0, 9, 'x'] },
      ui: { view: 'year', date: 'yesterday' }
    }
    const doc = sanitizeDoc(damaged, today)
    expect(doc.calendars.map((c) => c.name)).toEqual(['Personal', 'Study plan', 'Odd'])
    expect(doc.calendars[2]).toMatchObject({ color: '#3D6BFF', kind: 'local' })
    expect(doc.events.map((e) => e.id)).toEqual(['e1'])
    expect(doc.subjects).toHaveLength(1)
    expect(doc.subjects[0].rule.match).toEqual(['MATH2100'])
    expect(doc.overlays).toEqual({ 'uid::': { done: true } })
    expect(doc.widgets.map((w) => w.type)).toEqual(['agenda'])
    expect(doc.settings).toMatchObject({ theme: 'dark', look: DEFAULT_LOOK, timezone: OSLO, weekStart: 0, dayStartHour: 7, reviewChanges: true })
    expect(doc.rules).toMatchObject({ earliestStart: '08:00', maxStudyHoursPerDay: 4, daysOff: [0] })
    expect(doc.ui).toMatchObject({ view: 'week', date: today })
  })

  it('reads a feed it parsed itself', () => {
    const feed = parseIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:a\nDTSTART:20261116T090000Z\nSUMMARY:x\nEND:VEVENT\nEND:VCALENDAR')
    expect(readBackup(JSON.stringify({ doc: defaultDoc(today), feeds: { c1: feed, c2: 'broken' } }), today).feeds).toEqual({ c1: feed })
  })
})

describe('repeat, views and layout', () => {
  it('adds repeats as one step and removes a series from a date on', () => {
    const { doc } = demoData(NOW, OSLO)
    const plan = doc.calendars.find((c) => c.name === 'Study plan')!
    const first = { id: 'r0', calendarId: plan.id, title: 'Gym', start: NOW, end: NOW + HOUR }
    let d = reduce(doc, { type: 'event/add', event: first })
    const copies = [1, 2, 3].map((k) => ({ ...first, id: `r${k}`, start: NOW + k * 7 * DAY, end: NOW + k * 7 * DAY + HOUR, seriesId: 'S' }))
    d = reduce(d, { type: 'event/addMany', events: copies, series: { eventId: 'r0', seriesId: 'S' } })
    expect(d.events.filter((e) => e.seriesId === 'S').map((e) => e.id)).toEqual(['r0', 'r1', 'r2', 'r3'])
    expect(undoLabel({ type: 'event/addMany', events: copies })).toBe('Events added')
    const later = reduce(d, { type: 'event/removeSeries', seriesId: 'S', from: 'r2' })
    expect(later.events.filter((e) => e.seriesId === 'S').map((e) => e.id)).toEqual(['r0', 'r1'])
    expect(reduce(d, { type: 'event/removeSeries', seriesId: 'S' }).events.some((e) => e.seriesId === 'S')).toBe(false)
    // Copies aimed at a subscribed calendar are refused.
    const feedCal = doc.calendars.find((c) => c.kind === 'subscribed')!
    expect(reduce(doc, { type: 'event/addMany', events: [{ ...first, id: 'x', calendarId: feedCal.id }] })).toBe(doc)
  })

  it('keeps saved views consistent when calendars and views go away', () => {
    const { doc } = demoData(NOW, OSLO)
    const view = doc.views[0]
    expect(view).toMatchObject({ name: 'Study view', categories: ['lecture', 'study', 'exam'] })
    const active = reduce(doc, { type: 'ui/update', patch: { viewId: view.id } })
    const removedCal = reduce(active, { type: 'calendar/remove', id: view.calendarIds![0] })
    expect(removedCal.views[0].calendarIds).toEqual([view.calendarIds![1]])
    const removedView = reduce(active, { type: 'view/remove', id: view.id })
    expect(removedView.views).toHaveLength(0)
    expect(removedView.ui.viewId).toBeNull()
  })

  it('resizes a widget and puts the starting layout back', () => {
    const { doc } = demoData(NOW, OSLO)
    const w = doc.widgets[1]
    expect(w).toMatchObject({ type: 'calWeek', w: 6, h: 3 })
    const d = reduce(doc, { type: 'widget/layout', id: w.id, patch: { w: 12, h: 5 } })
    expect(d.widgets[1]).toMatchObject({ w: 12, h: 5 })
    expect(reduce(d, { type: 'widget/reset' }).widgets.map((x) => [x.type, x.w, x.h])).toEqual(defaultWidgets().map((x) => [x.type, x.w, x.h]))
  })

  it('fills the 12 by 6 home grid exactly with the starting layout', () => {
    expect(defaultWidgets().reduce((sum, w) => sum + w.w! * w.h!, 0)).toBe(GRID_COLUMNS * GRID_ROWS)
  })

  it('reads old data: widgets get sizes, colours and views get defaults', () => {
    const old = { calendars: [{ id: 'c1', name: 'Mine', color: '#112233', kind: 'local' }], widgets: [{ id: 'w1', type: 'agenda', config: {} }], settings: { palette: 'lilac', accent: 'blue' }, views: [{ id: 'v1', name: 'V', calendarIds: ['c1', 'gone'], categories: ['lecture', 'nonsense'] }], ui: { viewId: 'v1', screen: 'dashboard' } }
    const doc = sanitizeDoc(old, '2026-11-13')
    expect(doc.widgets[0]).toMatchObject({ type: 'agenda', w: 3, h: 4 })
    expect(doc.settings).toMatchObject({ accent: '#FFD79A', look: DEFAULT_LOOK, chatModels: {} })
    expect(doc.views).toEqual([{ id: 'v1', name: 'V', calendarIds: ['c1'], categories: ['lecture'] }])
    expect(doc.ui).toMatchObject({ viewId: 'v1', screen: 'dashboard' })
  })

  it('gives an untouched old layout the new one, and leaves an arranged one alone', () => {
    const at = (types: string[]) => sanitizeDoc({ settings: { theme: 'light', accent: '#0297DE' }, widgets: types.map((type, i) => ({ id: `w${i}`, type, config: {}, w: 4, h: 3 })) }, '2026-11-13')
    const untouched = at(['calWeek', 'agenda', 'examStatus', 'lectureProgress', 'backlog', 'deadlines', 'studyLoad', 'streak', 'focus'])
    expect(untouched.widgets.map((w) => w.type)).toEqual(defaultWidgets().map((w) => w.type))
    expect(untouched.settings.theme).toBe('dark')
    expect(at(['note', 'agenda']).widgets.map((w) => w.type)).toEqual(['note', 'agenda'])
  })

  it('reads which picture was chosen, also the way it was saved before', () => {
    const read = (picture: unknown) => sanitizeDoc({ settings: { look: { picture } } }, '2026-11-13').settings.look.picture
    expect(read('rainy-station')).toBe('rainy-station')
    expect(read('own')).toBe('own:background')
    expect(read('own:my-dog')).toBe('own:my-dog')
    // It came with the app before.
    expect(read('default')).toBe(FIRST_PICTURE)
    for (const bad of ['own:../../secret', 'C:\\x.jpg', '', 7, null]) expect(read(bad)).toBe(FIRST_PICTURE)
  })

  it('keeps the look the user chose and repairs values out of range', () => {
    const saved = { settings: { theme: 'light', accent: '#112233', look: { scene: 'night', picture: 'own', blur: 999, tint: 70, corners: 4 } }, ui: { screen: 'classes', dockOpen: true } }
    const doc = sanitizeDoc(saved, '2026-11-13')
    expect(doc.settings).toMatchObject({ theme: 'light', accent: '#112233', look: { scene: 'night', picture: 'own:background', blur: DEFAULT_LOOK.blur, tint: 70, corners: 4 } })
    expect(doc.ui).toMatchObject({ screen: 'classes', dockOpen: true })
  })

  it('sums up the day in one sentence', () => {
    const subject = { id: 's', code: 'MA', name: '', color: '#000000', deadlines: [{ id: 'd', title: 'Exercise 2', dueAt: NOW + DAY }], rule: defaultRule('MA') }
    const occ = (start: number, done = false) => ({ key: String(start), source: 'local' as const, calendarId: 'c', title: 'Gym', label: 'Gym', start, end: start + HOUR, allDay: false, done, category: 'other' as const, color: '#000000' })
    expect(homeHeadline([occ(NOW + HOUR), occ(NOW - 3 * HOUR), occ(NOW + HOUR, true)], [subject], NOW, OSLO)).toEqual({ fact: 'One left today.', next: 'Exercise 2 is due tomorrow.' })
    expect(homeHeadline([], [], NOW, OSLO)).toEqual({ fact: 'Nothing left today.', next: 'The calendar is clear.' })
    // Trouble comes first: an exam that is close, then what is late.
    const late = { ...subject, deadlines: [...subject.deadlines, { id: 'late', title: 'Exercise 1', dueAt: NOW - HOUR }] }
    expect(homeHeadline([], [late], NOW, OSLO).next).toBe('Exercise 1 is overdue.')
    expect(classesHeadline([late], NOW, OSLO).next).toBe('Exercise 1 is overdue.')
    expect(homeHeadline([], [late, { ...late, id: 'other' }], NOW, OSLO).next).toBe('Two hand-ins are overdue.')
    expect(homeHeadline([], [{ ...late, examAt: NOW + 24 * HOUR }], NOW, OSLO).next).toBe('The MA exam is tomorrow.')
    expect(homeHeadline([], [{ ...late, examAt: NOW + HOUR }], NOW, OSLO)).toEqual({ fact: 'Exam day.', next: 'MA is today.' })
  })

  it('lets the assistant move events into a calendar that does not exist yet', () => {
    const { doc } = demoData(NOW, OSLO)
    const [a, b] = doc.events
    const { changes, errors } = normalizeChanges(
      [
        { op: 'update_event', event_id: a.id, calendar: 'Maths' },
        { op: 'update_event', event_id: b.id, calendar: 'Maths' },
        { op: 'update_event', event_id: a.id, calendar: 'Timetable' }
      ],
      doc
    )
    expect(errors).toHaveLength(1)
    expect(changes.map((c) => c.op)).toEqual(['create_calendar', 'update_event', 'update_event'])
    const p: Proposal = { id: 'pm', createdAt: NOW, source: 'mcp', rationale: '', changes, status: 'pending' }
    const pending = reduce(doc, { type: 'proposal/add', proposal: p })
    const out = reduce(pending, { type: 'proposal/resolve', proposalId: 'pm', accept: [changes[1].id], reject: [changes[2].id], at: NOW })
    const maths = out.calendars.find((c) => c.name === 'Maths')!
    expect(maths.kind).toBe('local')
    expect(out.events.find((e) => e.id === a.id)!.calendarId).toBe(maths.id)
    expect(out.events.find((e) => e.id === b.id)!.calendarId).toBe(b.calendarId)
    expect(out.events.find((e) => e.id === a.id)!.start).toBe(a.start)
    expect(out.proposals[0].status).toBe('partial')
  })
})
