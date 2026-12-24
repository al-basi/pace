import { describe, expect, it } from 'vitest'
import { readBackup, makeBackup } from '../src/core/backup'
import { defaultDoc } from '../src/core/defaults'
import { keepIds } from '../src/core/feed-ids'
import { parseIcs } from '../src/core/ical'
import { isMoment } from '../src/core/moments'
import { allCopies, buildOccurrences } from '../src/core/occurrences'
import { backlogQueue } from '../src/core/planner'
import { reduce } from '../src/core/reducer'
import { defaultRule } from '../src/core/subjects'
import { giveBack, sameIn, takeOver } from '../src/core/take-over'
import { activitiesOf, codesOf, readCodes, schoolOfHost, timetableLinks, unchosen } from '../src/core/timetable'
import type { Calendar, Doc, Subject } from '../src/core/types'
import { shownIn } from '../src/core/views'
import { fetchSchool, normalizeUrl } from '../src/main/feeds'

let asked = 0
/** A file as TP writes it: other ids each time, and titles on two lines. */
const tp = (events: [title: string, start: string, room?: string][]) =>
  ['BEGIN:VCALENDAR', 'PRODID:-//UiO//TP', ...events.flatMap(([title, start, room], i) => ['BEGIN:VEVENT', `UID:${i}x${++asked}`, `DTSTART:${start}00Z`, `DTEND:${start.slice(0, 9)}${String(Number(start.slice(9, 11)) + 1).padStart(2, '0')}${start.slice(11)}00Z`, `LOCATION:${room ?? 'Hall A'}`, `SUMMARY:${title}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
const read = (events: Parameters<typeof tp>[0]) => ({ ...parseIcs(tp(events)), fetchedAt: 1 })

const cal = (id: string, more: Partial<Calendar> = {}): Calendar => ({ id, name: id, color: '#64748B', visible: true, kind: 'subscribed', ...more })
const subject = (code: string, more: Partial<Subject> = {}): Subject => ({ id: code, code, name: '', color: '#64748B', deadlines: [], rule: defaultRule(code), ...more })

describe('what the school is asked', () => {
  const terms = (day: string) => timetableLinks('uio', ['A100'], day).map((l) => new URL(l).searchParams.get('sem'))
  it('asks for the terms that matter now, and for the next one before it begins', () => {
    expect(terms('2026-10-01')).toEqual(['26h'])
    expect(terms('2026-12-24')).toEqual(['26h', '27v'])
    expect(terms('2027-01-20')).toEqual(['26h', '27v'])
    expect(terms('2027-03-20')).toEqual(['27v'])
    expect(terms('2027-06-10')).toEqual(['27v', '27h'])
  })
  it('asks about the classes, and not about what is no class at the school', () => {
    const codes = codesOf([subject('MATH2100'), subject('CS 101'), subject('Gym'), subject('OLD1000', { archived: true })])
    expect(codes).toEqual(['MATH2100', 'CS101'])
    expect(new URL(timetableLinks('uib', codes, '2026-10-01')[0]).searchParams.getAll('id[]')).toEqual(['CS101', 'MATH2100'])
    expect(timetableLinks('uib', [], '2026-10-01')).toEqual([])
    expect(timetableLinks('elsewhere', codes, '2026-10-01')).toEqual([])
  })
  it('reads codes as people type them', () => {
    expect(readCodes('math2100, comp 2200; inf-1400')).toEqual(['MATH2100', 'COMP2200', 'INF-1400'])
    expect(readCodes('MATH2100 COMP2200\nMATH2100')).toEqual(['MATH2100', 'COMP2200'])
    expect(readCodes('TDT 4100 TDT4110 inf-1400')).toEqual(['TDT4100', 'TDT4110', 'INF-1400'])
    expect(readCodes('hello there')).toEqual([])
  })
  it('knows the school from its Canvas', () => {
    expect(schoolOfHost('uio.instructure.com')?.id).toBe('uio')
    expect(schoolOfHost('canvas.uib.no')?.id).toBe('uib')
    expect(schoolOfHost('studio.example.edu')).toBeUndefined()
  })
  it('takes the address of a TimeEdit page', () => {
    expect(normalizeUrl('https://cloud.timeedit.net/school/web/public/ri1Q7.html')).toBe('https://cloud.timeedit.net/school/web/public/ri1Q7.ics')
    expect(normalizeUrl('https://example.edu/ri1Q7.html')).toBe('https://example.edu/ri1Q7.html')
  })
})

describe('asking the school', () => {
  /** A school that answers for the terms given, and says anything else to the others. */
  const school = (terms: Record<string, Parameters<typeof tp>[0]>, no = 400) => {
    const asked: string[] = []
    const ask = (async (url: string) => {
      const [sem, codes] = [new URL(url).searchParams.get('sem')!, new URL(url).searchParams.getAll('id[]')]
      asked.push(sem)
      return terms[sem] ? new Response(tp(terms[sem].filter(([title]) => codes.some((c) => title.startsWith(c))))) : new Response('', { status: no })
    }) as unknown as typeof fetch
    return { ask, asked }
  }
  const [a, b] = [subject('A100'), subject('B200')]
  const autumn: Parameters<typeof tp>[0] = [['A100 Lecture', '20261005T0800'], ['B200 Lecture', '20261006T0800']]
  const spring: Parameters<typeof tp>[0] = [['A100 Lecture', '20270118T0800'], ['B200 Lecture', '20270119T0800']]
  const titles = (f: { events: { summary: string; start: { m: number } }[] }) => f.events.map((e) => `${e.summary.slice(0, 4)}/${e.start.m}`).sort()

  it('a term that is over is refused, and keeps what it had while the new one updates', async () => {
    const before = await fetchSchool('uio', [a, b], '2026-12-24', 1, undefined, school({ '26h': autumn, '27v': spring }).ask)
    expect(titles(before)).toEqual(['A100/1', 'A100/10', 'B200/1', 'B200/10'])
    const { ask, asked } = school({ '27v': [...spring, ['A100 Lecture', '20270125T0800']] })
    const after = await fetchSchool('uio', [a, b], '2027-01-10', 2, before, ask)
    expect(asked.sort()).toEqual(['26h', '27v'])
    expect(titles(after)).toEqual(['A100/1', 'A100/1', 'A100/10', 'B200/1', 'B200/10'])
    // Long after, it is not even asked about, and is still there.
    expect(titles(await fetchSchool('uio', [a, b], '2027-03-20', 3, after, ask))).toEqual(titles(after))
    expect(after.events.filter((e) => before.events.some((x) => x.uid === e.uid))).toHaveLength(4)
  })
  it('a term that is not out yet does not stop the one that is on', async () => {
    expect(titles(await fetchSchool('uio', [a], '2027-06-10', 1, undefined, school({ '27v': spring }, 403).ask))).toEqual(['A100/1'])
  })
  it('a school that says no to all of it, or is down, changes nothing', async () => {
    await expect(fetchSchool('uio', [a], '2026-10-01', 1, undefined, school({}).ask)).rejects.toThrow('not put out')
    await expect(fetchSchool('uio', [a], '2026-12-24', 1, undefined, school({ '26h': autumn }, 500).ask)).rejects.toThrow('500')
  })
  it('an archived class keeps its lectures, also the last one, and a deleted class goes', async () => {
    const { ask, asked } = school({ '26h': autumn })
    const before = await fetchSchool('uio', [a, b], '2026-10-01', 1, undefined, ask)
    const old = { ...a, archived: true }
    expect(await fetchSchool('uio', [old, b], '2026-10-01', 2, before, ask).then(titles)).toEqual(titles(before))
    asked.length = 0
    expect(await fetchSchool('uio', [old, { ...b, archived: true }], '2026-10-01', 2, before, ask).then(titles)).toEqual(titles(before))
    expect(asked).toEqual([])
    expect(await fetchSchool('uio', [b], '2026-10-01', 2, before, ask).then(titles)).toEqual(['B200/10'])
  })
  it('what stands in two terms is there once', async () => {
    const both = await fetchSchool('uio', [a], '2026-12-24', 1, undefined, school({ '26h': autumn, '27v': autumn }).ask)
    expect(both.events).toHaveLength(1)
  })
})

describe('ids that change every time', () => {
  const week: Parameters<typeof tp>[0] = [['A100 Lecture 1 \\nLecture', '20261005T0800'], ['A100 Lecture 1 \\nLecture', '20261007T0800'], ['A100 Lecture 1 \\nLecture', '20261012T0800']]
  const ids = (f: ReturnType<typeof read>) => f.events.map((e) => e.uid)

  it('stay the same from one time to the next, also without the last copy', () => {
    expect(ids(read(week))).toEqual(ids(read(week)))
    expect(new Set(ids(read(week))).size).toBe(3)
  })
  it('tell two groups in the same hour apart, whatever order they come in', () => {
    const two: typeof week = [['A100 Lab', '20261005T0800', 'Room 1'], ['A100 Lab', '20261005T0800', 'Room 2']]
    expect(new Set(ids(read(two))).size).toBe(2)
    expect(ids(read([...two].reverse())).sort()).toEqual(ids(read(two)).sort())
  })
  it('follow a lecture that gets another room, or another day in its week', () => {
    const last = read(week)
    expect(ids(keepIds(read([['A100 Lecture 1 \\nLecture', '20261005T0800', 'Hall B'], ...week.slice(1)]), last))).toEqual(ids(last))
    expect(ids(keepIds(read([...week.slice(0, 2), ['A100 Lecture 1 \\nLecture', '20261015T1200']]), last))).toEqual(ids(last))
  })
  it('follow a lecture that gets the topic of the day in its title, or loses it', () => {
    const [plain, topic] = [read([['A100 Lectures', '20261005T0800'], ['A100 Lectures', '20261007T0800']]), read([['A100 Lectures \\nLoops and lists', '20261005T0800', 'Hall B'], ['A100 Lectures', '20261007T0800']])]
    expect(ids(keepIds(topic, plain))).toEqual(ids(plain))
    expect(ids(keepIds(plain, topic))).toEqual(ids(topic))
    // Another group in its hour is another group.
    const [one, two] = [read([['A100 Group 1', '20261005T0800']]), read([['A100 Group 12', '20261005T0800']])]
    expect(ids(keepIds(two, one))).toEqual(ids(two))
  })
  it('do not take over from a lecture in another week', () => {
    const last = read(week)
    const next = keepIds(read([...week.slice(0, 2), ['A100 Lecture 1 \\nLecture', '20261019T0800']]), last)
    expect(ids(last)).not.toContain(next.events[2].uid)
  })
  it('are settled for any other calendar that does the same', () => {
    const other = (uid: string, start: string) => ({ ...parseIcs(`BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:${uid}\nSUMMARY:Choir\nDTSTART:${start}\nEND:VEVENT\nEND:VCALENDAR`), fetchedAt: 1 })
    expect(keepIds(other('two', '20261005T080000Z'), other('one', '20261005T080000Z')).events[0].uid).toBe('one')
    // With ids that mean something, a new one is a new event.
    expect(keepIds(other('two', '20261006T080000Z'), other('one', '20261005T080000Z')).events[0].uid).toBe('two')
  })
  it('titles are not said twice', () => {
    const title = (s: string) => read([[s, '20261005T0800']]).events[0].summary
    expect(title('A100 Lecture 1 \\nLecture')).toBe('A100 Lecture 1')
    expect(title('A100 Extra \\nFriday Python')).toBe('A100 Extra Friday Python')
    // "2" is in the code and "Sem" in "Seminar", and neither says which group it is.
    expect(title('MAT1002 Seminar \\nSem 2')).toBe('MAT1002 Seminar Sem 2')
  })
  it('keep the topic of the day when the title has its words already', () => {
    const [topic, kind] = read([['LAW1 Course 5 in contract law and tort law \\nTort law', '20261005T0800'], ['A100 Lecture 1 \\nLecture', '20261006T0800']]).events
    expect([topic.summary, topic.description]).toEqual(['LAW1 Course 5 in contract law and tort law', 'Tort law'])
    expect(kind.description).toBeUndefined()
  })
})

describe('what the student goes to', () => {
  const feed = read([['A100 Lecture 1', '20261005T0800'], ['A100 Lecture 2', '20261006T0800'], ['A100 Group 1 design', '20261007T0800'], ['A100 Group 12 web', '20261008T0800'], ['A100 Lab', '20261009T0800'], ['B200 Group 1', '20261009T1000']])
  const shown = (c: Calendar) => activitiesOf(c, feed).filter((a) => a.shown).map((a) => a.title)
  const range = { from: Date.parse('2026-10-01'), to: Date.parse('2026-11-01') }

  it('leaves numbered groups until one is chosen, and shows the rest', () => {
    expect(shown(cal('s', { school: 'uio' }))).toEqual(['A100 Lecture 1', 'A100 Lecture 2', 'A100 Lab', 'B200 Group 1'])
  })
  it('asks only about groups side by side, and says for which classes until it is answered', () => {
    const row = read([['A100 Lab 1', '20261005T0800'], ['A100 Lab 2', '20261012T0800'], ['A100 Exam part 1', '20261207T0800'], ['A100 Exam part 2', '20261208T0800'], ['B200 Seminar 1', '20261005T0800'], ['B200 Seminar 2', '20261006T0800']])
    expect(activitiesOf(cal('s', { school: 'uio' }), row).filter((a) => !a.shown).map((a) => a.title)).toEqual(['B200 Seminar 1', 'B200 Seminar 2'])
    expect(unchosen(cal('s', { school: 'uio' }), row)).toEqual(['B200'])
    expect(unchosen(cal('s', { school: 'uio', shown: { 'B200 Seminar 1': false } }), row)).toEqual([])
    expect(unchosen(cal('s', { url: 'https://example.edu/a.ics' }), row)).toEqual([])
  })
  it('a choice counts both ways, and survives a backup', () => {
    const doc: Doc = { ...defaultDoc('2026-10-01'), calendars: [cal('s', { school: 'uio', shown: { 'A100 Group 12 web': true, 'A100 Lecture 2': false } })] }
    const feeds = { s: feed }
    const titles = (d: Doc) => buildOccurrences(d, feeds, range).map((o) => o.title)
    expect(titles(doc)).toEqual(['A100 Lecture 1', 'A100 Group 12 web', 'A100 Lab', 'B200 Group 1'])
    expect(titles(readBackup(JSON.stringify(makeBackup(doc, feeds, 1)), '2026-10-01').doc)).toEqual(titles(doc))
  })
  it('takes the topic of the day as a part of the lecture, whichever is shorter', () => {
    const topics = read([...['05', '06', '07', '08'].map((d): [string, string] => ['A100 Lectures', `202610${d}T0800`]), ['A100 Lectures \\nLoops and lists', '20261012T0800'], ['A100 Lectures 2', '20261013T0800']])
    expect(activitiesOf(cal('s', { school: 'uio' }), topics).map((a) => [a.title, a.events])).toEqual([['A100 Lectures', 5], ['A100 Lectures 2', 1]])
    const doc: Doc = { ...defaultDoc('2026-10-01'), calendars: [cal('s', { school: 'uio', shown: { 'A100 Lectures': false } })] }
    expect(buildOccurrences(doc, { s: topics }, range).map((o) => o.title)).toEqual(['A100 Lectures 2'])
  })
  it('a calendar from a link shows everything, as before', () => {
    expect(shown(cal('s', { url: 'https://example.edu/a.ics' }))).toHaveLength(6)
  })
})

describe('taking over from an older copy', () => {
  const old = (title: string, start: string, uid: string) => `BEGIN:VEVENT\nUID:${uid}\nSUMMARY:${title}\nDTSTART:${start}00Z\nDURATION:PT1H\nEND:VEVENT`
  const file = (...events: string[]) => ({ ...parseIcs(`BEGIN:VCALENDAR\n${events.join('\n')}\nEND:VCALENDAR`), fetchedAt: 1 })
  const now = Date.parse('2026-10-06')
  const feeds = {
    link: file(old('A100 Maths - Lecture', '20261005T0800', 'l1'), old('A100 Maths - Lab', '20261005T0800', 'l2')),
    private: file(old('Dentist', '20261005T0800', 'p1'))
  }
  const doc: Doc = { ...defaultDoc('2026-10-06'), calendars: [cal('link', { url: 'https://example.edu/a.ics' }), cal('private')], overlays: { 'l1::': { done: true, note: 'Bring the sheet' }, 'p1::': { note: 'Ask about it' } }, views: [{ id: 'v', name: 'Study', calendarIds: ['link'], categories: null }] }
  const fresh = read([['A100 Lab', '20261005T0800'], ['A100 Lecture 1 \\nLecture', '20261005T0800']])

  it('hides the old one, keeps it, and brings the ticks and notes', () => {
    const instead = takeOver(doc, feeds, fresh, now)
    expect(instead.calendars).toEqual(['link'])
    const next = reduce(doc, { type: 'calendar/add', calendar: cal('new', { school: 'uio' }), instead })
    expect(next.calendars.map((c) => [c.id, c.visible])).toEqual([['link', false], ['private', true], ['new', true]])
    const seen = buildOccurrences(next, { ...feeds, new: fresh }, { from: now - 5e8, to: now + 5e8 })
    expect(seen.find((o) => o.title === 'A100 Lecture 1')).toMatchObject({ done: true, notes: 'Bring the sheet' })
    expect(seen.find((o) => o.title === 'A100 Lab')?.done).toBe(false)
    // The lecture counts once, also when the backup is shown again.
    const all = (d: Doc) => buildOccurrences(d, { ...feeds, new: fresh }, { from: now - 5e8, to: now + 5e8, includeHidden: true }).filter((o) => o.category === 'lecture').length
    expect(all(next)).toBe(1)
    expect(all(reduce(next, { type: 'calendar/update', id: 'link', patch: { visible: true } }))).toBe(1)
    expect(next.views[0].calendarIds).toEqual(['new'])
    expect(next.overlays['l1::']).toEqual(doc.overlays['l1::'])
  })
  it('comes back when the timetable is removed, with what was put on that since', () => {
    const session = { id: 'e', calendarId: 'own', title: 'Review', start: now, end: now + 1, linkedLectureKeys: ['f:l1::'] }
    const all = { ...feeds, new: fresh }
    const next = reduce({ ...doc, events: [session] }, { type: 'calendar/add', calendar: cal('new', { school: 'uio' }), instead: takeOver(doc, feeds, fresh, now) })
    const lab = buildOccurrences(next, all, { from: now - 5e8, to: now + 5e8 }).find((o) => o.title === 'A100 Lab')!
    const ticked = reduce(next, { type: 'done/set', key: lab.key, done: true, at: now })
    const back = reduce(ticked, { type: 'calendar/remove', id: 'new', back: giveBack(ticked, all, 'new', now) })
    expect(back.calendars.map((c) => [c.id, c.visible, c.replacedBy])).toEqual([['link', true, undefined], ['private', true, undefined]])
    const seen = buildOccurrences(back, feeds, { from: now - 5e8, to: now + 5e8 })
    expect(seen.filter((o) => o.calendarId === 'link').map((o) => [o.title, o.done, o.notes ?? '']).sort()).toEqual([['A100 Maths - Lab', true, ''], ['A100 Maths - Lecture', true, 'Bring the sheet']])
    expect(back.events[0].linkedLectureKeys).toEqual(['f:l1::'])
    expect(back.views[0].calendarIds).toEqual(['link'])
  })
  it('a study session still goes with its lecture', () => {
    const session = { id: 'e', calendarId: 'own', title: 'Review', start: now, end: now + 1, linkedLectureKeys: ['f:l1::'] }
    const next = reduce({ ...doc, events: [session] }, { type: 'calendar/add', calendar: cal('new', { school: 'uio' }), instead: takeOver(doc, feeds, fresh, now) })
    const lecture = buildOccurrences(next, { new: fresh }, { from: now - 5e8, to: now + 5e8 }).find((o) => o.title === 'A100 Lecture 1')!
    expect(next.events[0].linkedLectureKeys).toEqual([lecture.key])
  })
  it('leaves a calendar with other classes alone', () => {
    expect(takeOver(doc, feeds, read([['C300 Lecture', '20261005T0800']]), now).calendars).toEqual([])
  })

  describe('when the older one has more in it', () => {
    const mixed = file(old('A100 Maths - Lecture', '20261005T0800', 'l1'), old('Choir', '20261005T1600', 'c1'), old('B200 Physics - Lecture', '20261006T0800', 'b1'))
    const all = { link: mixed, new: fresh }
    const next = reduce({ ...doc, subjects: [subject('A100')] }, { type: 'calendar/add', calendar: cal('new', { school: 'uio' }), instead: takeOver(doc, { link: mixed }, fresh, now) })
    const titles = (d: Doc, view: Doc['views'][number] | null = null) => buildOccurrences(d, all, { from: now - 5e8, to: now + 5e8, includeHidden: true }).filter(shownIn(view, d)).map((o) => o.title)
    const off = (d: Doc, id: string) => reduce(d, { type: 'calendar/update', id, patch: { visible: false } })

    it('that stays, and only what stands there twice goes', () => {
      expect(titles(next)).toEqual(['A100 Lab', 'A100 Lecture 1', 'Choir', 'B200 Physics - Lecture'])
      expect(next.overlays[Object.keys(next.overlays).find((k) => !doc.overlays[k])!]).toEqual({ done: true, note: 'Bring the sheet' })
    })
    it('a lecture in both shows when either calendar does, and counts once', () => {
      expect(titles(off(next, 'new'))).toEqual(['A100 Lecture 1', 'Choir', 'B200 Physics - Lecture'])
      expect(titles(off(next, 'link'))).toEqual(['A100 Lab', 'A100 Lecture 1'])
      expect(titles(next, { id: 'v', name: 'V', calendarIds: ['link'], categories: null })).toEqual(['A100 Lecture 1', 'Choir', 'B200 Physics - Lecture'])
      expect(buildOccurrences(off(next, 'new'), all, { from: now - 5e8, to: now + 5e8 }).map((o) => o.title)).toEqual(['A100 Lecture 1', 'Choir', 'B200 Physics - Lecture'])
    })
    it('what is only near a lecture is never taken for it', () => {
      const canvas = file(old('Homework 3 [A100]', '20261005T0800', 'h1'), old('A100 Lab 2', '20261005T0800', 'g2'))
      const d = { ...doc, overlays: {}, calendars: [cal('link'), cal('new', { school: 'uio' })] }
      const seen = (chosen: Record<string, boolean>) => buildOccurrences({ ...d, calendars: [cal('link'), cal('new', { school: 'uio', shown: chosen })] }, { link: canvas, new: read([['A100 Lab 1', '20261005T0800'], ['A100 Lecture', '20261005T0800']]) }, { from: now - 5e8, to: now + 5e8 }).map((o) => o.title).sort()
      expect(seen({ 'A100 Lab 1': true })).toEqual(['A100 Lab 1', 'A100 Lab 2', 'A100 Lecture', 'Homework 3 [A100]'])
    })
    it('a group that is left out of one calendar still shows from the other', () => {
      const groups = read([['A100 Lab 1', '20261005T0800'], ['A100 Lab 2', '20261005T0800'], ['A100 Lab 3', '20261005T0800']])
      const own = file(old('A100 Maths - Lab', '20261005T0800', 'l1'), old('Choir', '20261005T1600', 'c1'))
      const d = { ...doc, overlays: {}, calendars: [cal('link'), cal('new', { school: 'uio' })] }
      expect(buildOccurrences(d, { link: own, new: groups }, { from: now - 5e8, to: now + 5e8 }).map((o) => o.title)).toEqual(['A100 Maths - Lab', 'Choir'])
    })
    it('three calendars with one lecture show it once, and a class that looks in one of them finds it', () => {
      const one = (id: string) => file(old('A100 Maths - Lecture', '20261005T0800', id))
      const d = { ...doc, overlays: { 'c1::': { done: true } }, calendars: [cal('a'), cal('b'), cal('c')], subjects: [{ ...subject('A100'), rule: { ...defaultRule('A100'), calendarIds: ['b'] } }] }
      const seen = buildOccurrences(d, { a: one('a1'), b: one('b1'), c: one('c1') }, { from: now - 5e8, to: now + 5e8 })
      expect(seen).toHaveLength(1)
      // The tick is on the copy in the third.
      expect(seen[0]).toMatchObject({ calendarId: 'a', copies: [{ calendarId: 'b' }, { calendarId: 'c' }], done: true, subjectId: d.subjects[0].id })
    })
    it('all of it is back when the timetable is removed', () => {
      const back = reduce(next, { type: 'calendar/remove', id: 'new', back: giveBack(next, all, 'new', now) })
      expect(titles(back)).toEqual(['A100 Maths - Lecture', 'Choir', 'B200 Physics - Lecture'])
    })
  })
  describe('a lecture that two calendars have', () => {
    const at = '20261005T0800'
    const one = (title: string, uid: string, room = '') => old(`A100 ${title}`, at, uid).replace('END:VEVENT', room ? `LOCATION:${room}\nEND:VEVENT` : 'END:VEVENT')
    const range = { from: now - 5e8, to: now + 5e8 }
    const two = { a: file(one('Lecture', 'a1')), b: file(one('Lecture', 'b1')) }
    const has = (overlays: Doc['overlays'], more: Partial<Doc> = {}): Doc => ({ ...doc, views: [], calendars: [cal('a'), cal('b')], overlays, ...more })
    const only = (d: Doc, f: Record<string, ReturnType<typeof file>> = two) => {
      const seen = buildOccurrences(d, f, range)
      expect(seen).toHaveLength(1)
      return seen[0]
    }
    const remove = (d: Doc, id: string) => reduce(d, { type: 'calendar/remove', id, back: giveBack(d, two, id, now) })

    it('is the same only when nothing says otherwise', () => {
      const count = (x: string, y: string, rooms = ['', '']) => buildOccurrences(has({}), { a: file(one(x, 'a1', rooms[0])), b: file(one(y, 'b1', rooms[1])) }, range).length
      for (const [x, y] of [['Lecture', 'Forelesning'], ['Lecture 4', 'Lecture'], ['Maths - Lab 2', 'Lab group 02']]) expect([x, y, count(x, y)]).toEqual([x, y, 1])
      for (const [x, y] of [['Lecture', 'Lecture English'], ['Lab Section 003', 'Lab Section 004'], ['Lab group 101', 'Lab group 102'], ['Tutorial T1', 'Tutorial T2'], ['Lab 2a', 'Lab 2b'], ['Exam', 'Exam retake'], ['Lecture', 'Lab'], ['Lab', 'Lab 2'], ['Reading circle', 'Lecture']]) expect([x, y, count(x, y)]).toEqual([x, y, 2])
      // The room settles it, when it is one.
      expect(count('Lecture', 'Calculus', ['North building R7', 'R7'])).toBe(1)
      expect(count('Lab', 'Lab 2', ['North building', 'North building R7'])).toBe(2)
      expect(count('Lecture', 'Lecture English', ['Zoom', 'Zoom'])).toBe(2)
      expect(count('Lab 1', 'Lab 2', ['R7', 'R7'])).toBe(2)
      expect(count('Lab GroupA', 'Lab GroupB')).toBe(2)
      for (const [x, y] of [['TBA', 'TBA'], ['Webex', 'Webex'], ['Building 2', 'Building 2'], ['Building 2', 'Building 2 Room 104']]) expect([x, y, count('Lecture', 'Lecture English', [x, y])]).toEqual([x, y, 2])
    })
    it('knows the name of the class wherever it stands', () => {
      const count = (x: string, y: string) => buildOccurrences(has({}, { subjects: [subject('A100', { name: 'Calculus 3' })] }), { a: file(one(x, 'a1')), b: file(one(y, 'b1')) }, range).length
      for (const x of ['Calculus 3 Lecture', 'Lecture Calculus 3', 'Calculus 3: Lecture']) expect([x, count(x, 'Lecture')]).toEqual([x, 1])
      expect(count('Calculus 3 Lab 3', 'Lab 4')).toBe(2)
    })
    it('has the kind that any copy says', () => {
      const f = { a: file(one('Digital assessment', 'a1', 'R7')), b: file(one('Final exam', 'b1', 'R7')) }
      expect(only(has({}), f)).toMatchObject({ title: 'A100 Digital assessment', category: 'exam' })
    })
    it('a session unticks its lecture in both', () => {
      const session = { id: 'e', calendarId: 'own', title: 'Review', start: now, end: now + 1, done: true, linkedLectureKeys: ['f:b1::'] }
      const d = has({ 'a1::': { done: true }, 'b1::': { done: true } }, { events: [session], todos: [{ id: 't', title: 'Review', createdAt: 1, doneAt: 1, eventId: 'e' }] })
      const also = allCopies(d, two, ['f:b1::'], now)
      expect(also).toEqual(['f:a1::', 'f:b1::'])
      expect(only(reduce(d, { type: 'done/set', key: 'l:e', also, done: false, at: now })).done).toBe(false)
      expect(only(reduce(d, { type: 'todo/done', id: 't', also, done: false, at: now })).done).toBe(false)
    })
    it('goes with the one of the same title, and three have to agree', () => {
      const seen = buildOccurrences(has({}, { calendars: [cal('a', { visible: false }), cal('b')] }), { a: file(one('Lecture', 'a1'), one('Lecture English', 'a2')), b: file(one('Lecture English', 'b1')) }, range)
      expect(seen.map((o) => o.title)).toEqual(['A100 Lecture English'])
      const labs = { a: file(one('Lab', 'a1', 'R7')), b: file(one('Lab 2', 'b1', 'R7')), c: file(one('Lab 3', 'c1', 'R7')) }
      expect(buildOccurrences(has({}, { calendars: [cal('a'), cal('b'), cal('c')] }), labs, range).map((o) => o.title)).toEqual(['A100 Lab', 'A100 Lab 3'])
    })
    it('shows what was put on any copy, and one click changes them all', () => {
      const d = has({ 'a1::': { note: 'Bring the sheet' }, 'b1::': { done: true } })
      const o = only(d)
      expect(o).toMatchObject({ key: 'f:a1::', copies: [{ calendarId: 'b', key: 'f:b1::', title: 'A100 Lecture' }], done: true, notes: 'Bring the sheet' })
      const open = reduce(d, { type: 'done/set', key: o.key, also: o.copies!.map((c) => c.key), done: false, at: now })
      expect(only(open)).toMatchObject({ key: 'f:a1::', done: false, notes: 'Bring the sheet' })
      const bare = reduce(open, { type: 'overlay/set', key: 'a1::', also: ['b1::'], patch: { note: undefined } })
      expect(bare.overlays).toEqual({})
    })
    it('keeps the newest note when either calendar is removed', () => {
      const d = reduce(has({ 'a1::': { note: 'Old', done: true }, 'b1::': { note: 'Old', done: true } }), { type: 'overlay/set', key: 'a1::', also: ['b1::'], patch: { note: 'New', done: false } })
      for (const id of ['a', 'b']) expect(only(remove(d, id))).toMatchObject({ done: false, notes: 'New' })
      // Notes from before calendars shared: the one that stays keeps its own, and gets what it lacks.
      expect(only(remove(has({ 'a1::': { note: 'A' }, 'b1::': { note: 'B', done: true } }), 'b'))).toMatchObject({ done: true, notes: 'A' })
    })
    it('a backup brings nothing old back, and gets everything new', () => {
      const d = has({ 'a1::': { note: 'Old', done: true }, 'b1::': { note: 'New' } }, { calendars: [cal('a', { visible: false, replacedBy: 'b' }), cal('b', { school: 'uio' })] })
      expect(only(remove(d, 'a'))).toMatchObject({ done: false, notes: 'New' })
      expect(only(remove(d, 'b'))).toMatchObject({ calendarId: 'a', done: false, notes: 'New' })
    })
    it('a session for one copy is a session for the lecture', () => {
      const session = { id: 'e', calendarId: 'own', title: 'Review', start: now + 1, end: now + 2, linkedLectureKeys: ['f:b1::'] }
      const d = has({}, { events: [session], subjects: [subject('A100')], settings: { ...doc.settings, termStart: '2026-08-01' } })
      expect(backlogQueue(d, buildOccurrences(d, two, range), now)).toEqual([])
      expect(backlogQueue({ ...d, events: [] }, buildOccurrences(d, two, range), now)).toHaveLength(1)
    })
    it('a to-do that waits for either copy finds it', () => {
      const f = { a: file(one('Lecture', 'a1')), b: file(one('Maths - Lecture', 'b1')) }
      const o = only(has({}), f)
      expect(['a', 'b'].map((calendarId) => isMoment({ calendarId, title: calendarId === 'a' ? 'A100 Lecture' : 'A100 Maths - Lecture' }, o))).toEqual([true, true])
      expect(isMoment({ calendarId: 'b', title: 'A100 Lecture' }, o)).toBe(false)
    })
    it('what waits for the next event of a calendar waits in the one that takes over', () => {
      const todo = { id: 't', title: 'Ask', createdAt: 1, waits: { calendarId: 'link', title: 'A100 Maths - Lecture' } }
      const d = { ...doc, todos: [todo] }
      const next = reduce(d, { type: 'calendar/add', calendar: cal('new', { school: 'uio' }), instead: takeOver(d, feeds, fresh, now) })
      expect(next.todos[0].waits).toEqual({ calendarId: 'new', title: 'A100 Lecture 1' })
      expect(reduce(next, { type: 'calendar/remove', id: 'new', back: giveBack(next, { ...feeds, new: fresh }, 'new', now) }).todos[0].waits).toEqual({ calendarId: 'link', title: 'A100 Maths - Lecture' })
    })
  })
  it('a calendar added later knows the one that has its lectures', () => {
    const has = { ...doc, calendars: [cal('new', { school: 'uio' })] }
    expect(sameIn(has, { new: fresh }, feeds.link, now).map((c) => c.id)).toEqual(['new'])
    expect(sameIn(has, { new: fresh }, feeds.private, now)).toEqual([])
  })
})
