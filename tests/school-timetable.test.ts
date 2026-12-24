import { describe, expect, it } from 'vitest'
import { readBackup, makeBackup } from '../src/core/backup'
import { defaultDoc } from '../src/core/defaults'
import { keepIds } from '../src/core/feed-ids'
import { parseIcs } from '../src/core/ical'
import { buildOccurrences } from '../src/core/occurrences'
import { reduce } from '../src/core/reducer'
import { defaultRule } from '../src/core/subjects'
import { takeOver } from '../src/core/take-over'
import { activitiesOf, codesOf, readCodes, schoolOfHost, timetableLinks } from '../src/core/timetable'
import type { Calendar, Doc, Subject } from '../src/core/types'
import { fetchAll, normalizeUrl } from '../src/main/feeds'

let asked = 0
/** A file as TP writes it: other ids each time, and titles on two lines. */
const tp = (events: [title: string, start: string, room?: string][]) =>
  ['BEGIN:VCALENDAR', 'PRODID:-//UiO//TP', ...events.flatMap(([title, start, room], i) => ['BEGIN:VEVENT', `UID:${i}x${++asked}`, `DTSTART:${start}00Z`, `DTEND:${start.slice(0, 9)}${Number(start.slice(9, 11)) + 1}${start.slice(11)}00Z`, `LOCATION:${room ?? 'Hall A'}`, `SUMMARY:${title}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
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
    expect(readCodes('hello there')).toEqual([])
  })
  it('knows the school from its Canvas', () => {
    expect(schoolOfHost('uio.instructure.com')?.id).toBe('uio')
    expect(schoolOfHost('canvas.uib.no')?.id).toBe('uib')
    expect(schoolOfHost('studio.example.edu')).toBeUndefined()
  })
  it('one term that fails fails them all, so the last copy stays', async () => {
    const ask = (async (url: string) => (url.includes('27v') ? new Response('', { status: 500 }) : new Response(tp([['A100 Lecture', '20261005T0800']])))) as unknown as typeof fetch
    await expect(fetchAll(timetableLinks('uio', ['A100'], '2026-12-24'), 1, undefined, ask)).rejects.toThrow('500')
    expect((await fetchAll(timetableLinks('uio', ['A100'], '2026-10-01'), 1, undefined, ask)).events).toHaveLength(1)
  })
  it('takes the address of a TimeEdit page', () => {
    expect(normalizeUrl('https://cloud.timeedit.net/school/web/public/ri1Q7.html')).toBe('https://cloud.timeedit.net/school/web/public/ri1Q7.ics')
    expect(normalizeUrl('https://example.edu/ri1Q7.html')).toBe('https://example.edu/ri1Q7.html')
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
  })
})

describe('what the student goes to', () => {
  const feed = read([['A100 Lecture 1', '20261005T0800'], ['A100 Lecture 2', '20261006T0800'], ['A100 Group 1 design', '20261007T0800'], ['A100 Group 12 web', '20261008T0800'], ['A100 Lab', '20261009T0800'], ['B200 Group 1', '20261009T1000']])
  const shown = (c: Calendar) => activitiesOf(c, feed).filter((a) => a.shown).map((a) => a.title)
  const range = { from: Date.parse('2026-10-01'), to: Date.parse('2026-11-01') }

  it('leaves numbered groups until one is chosen, and shows the rest', () => {
    expect(shown(cal('s', { school: 'uio' }))).toEqual(['A100 Lecture 1', 'A100 Lecture 2', 'A100 Lab', 'B200 Group 1'])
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
  const old = (title: string, start: string, uid: string) => `BEGIN:VEVENT\nUID:${uid}\nSUMMARY:${title}\nDTSTART:${start}00Z\nEND:VEVENT`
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
    // As a backup it counts for nothing, until it is shown again or stands alone.
    const all = (d: Doc) => buildOccurrences(d, { ...feeds, new: fresh }, { from: now - 5e8, to: now + 5e8, includeHidden: true }).filter((o) => o.category === 'lecture').length
    expect(all(next)).toBe(1)
    expect(all(reduce(next, { type: 'calendar/update', id: 'link', patch: { visible: true } }))).toBe(2)
    expect(all(reduce(next, { type: 'calendar/remove', id: 'new' }))).toBe(1)
    expect(next.views[0].calendarIds).toEqual(['new'])
    expect(next.overlays['l1::']).toEqual(doc.overlays['l1::'])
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
})
