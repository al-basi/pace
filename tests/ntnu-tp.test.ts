import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { defaultDoc } from '../src/core/defaults'
import { parseIcs } from '../src/core/ical'
import { buildOccurrences } from '../src/core/occurrences'
import { classifyText, defaultRule, subjectStats, suggestSubjects } from '../src/core/subjects'
import { fmtTime } from '../src/core/time'
import type { Doc, Feeds } from '../src/core/types'

// A real course feed from NTNU's timetable system (TP, the source behind 1024),
// fetched 13 November 2026 for TDT4120, autumn 2026.
const text = readFileSync(join(__dirname, 'fixtures', 'tp-TDT4120-26h.ics'), 'utf8')
const OSLO = 'Europe/Oslo'

describe('real NTNU timetable feed', () => {
  const feed = parseIcs(text)
  const base = defaultDoc('2026-11-13')
  const doc: Doc = {
    ...base,
    calendars: [{ id: 'tp', name: '1024 NTNU', color: '#64748B', visible: true, kind: 'subscribed' }],
    subjects: [{ id: 's1', code: 'TDT4120', name: 'Algoritmer og datastrukturer', color: '#F0B429', deadlines: [], rule: defaultRule('TDT4120') }]
  }
  const feeds: Feeds = { tp: feed }
  const occ = buildOccurrences(doc, feeds, { from: Date.parse('2026-08-01T00:00:00Z'), to: Date.parse('2027-01-01T00:00:00Z') })

  it('reads every event and flattens line breaks in titles', () => {
    expect(feed.name).toBe('TDT4120_26h')
    expect(feed.events).toHaveLength(99)
    expect(new Set(occ.map((o) => o.title))).toEqual(
      new Set(['TDT4120 Forelesning', 'TDT4120 Øvingsforelesning', 'TDT4120 Øvingsveiledning Mandag', 'TDT4120 Øvingsveiledning Tirsdag', 'TDT4120 Øvingsveiledning Onsdag', 'TDT4120 Øvingsveiledning Torsdag', 'TDT4120 Øvingsveiledning Fredag'])
    )
  })

  it('counts only "Forelesning" as lectures', () => {
    const by = (cat: string) => occ.filter((o) => o.category === cat).length
    expect(occ.every((o) => o.subjectId === 's1')).toBe(true)
    expect(by('lecture')).toBe(14)
    expect(by('exercise')).toBe(85) // 14 Øvingsforelesning + 71 Øvingsveiledning
    expect(by('other')).toBe(0)
    const stats = subjectStats(doc.subjects[0], occ, Date.parse('2026-11-13T16:00:00Z'))
    expect(stats.total).toBe(14)
    expect(stats.held).toBe(stats.backlog.length)
  })

  it('keeps lectures at the same local time across the October clock change', () => {
    const lectures = occ.filter((o) => o.category === 'lecture')
    const times = new Set(lectures.map((o) => `${fmtTime(o.start, OSLO)}-${fmtTime(o.end, OSLO)}`))
    expect(times).toEqual(new Set(['12:15-15:00']))
    expect(lectures.some((o) => o.start < Date.parse('2026-10-25T01:00:00Z'))).toBe(true)
    expect(lectures.some((o) => o.start > Date.parse('2026-10-25T01:00:00Z'))).toBe(true)
  })

  it('suggests the subject from the course code', () => {
    expect(suggestSubjects(feed.events.map((e) => ({ title: e.summary, description: e.description })), [])).toMatchObject([{ code: 'TDT4120', events: 99, lectures: 14 }])
  })

  // Titles seen in other real TP course feeds the same day.
  it.each([
    ['TFY4107 Forelesning', 'lecture'],
    ['TFY4107 Øving', 'exercise'],
    ['TFY4107 Lab MTENERG', 'lab'],
    ['TDT4160 1-Laboratorieøvelse', 'lab'],
    ['EXPH0300 Forelesningsparallell 1 Trondheim', 'lecture'],
    ['EXPH0300 Seminargruppe 12 Trondheim', 'seminar']
  ])('classifies "%s" as %s', (title, expected) => {
    expect(classifyText(title)).toBe(expected)
  })
})
