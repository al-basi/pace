// What must survive: saved files, restored copies, and changes to whole-day events.

import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeBackup, readBackup } from '../src/core/backup'
import { defaultDoc } from '../src/core/defaults'
import { parseIcs } from '../src/core/ical'
import { buildOccurrences } from '../src/core/occurrences'
import { normalizeChanges, previewEvent } from '../src/core/proposals'
import { reduce } from '../src/core/reducer'
import { suggestSubjects } from '../src/core/subjects'
import { addDays, atTime } from '../src/core/time'
import type { Doc, LocalEvent, Subject } from '../src/core/types'
import { Store } from '../src/main/store'

const today = '2026-12-22'
const tz = 'Europe/Oslo'
const subject: Subject = { id: 's', code: 'MATH2100', name: 'Maths', color: '#112233', rule: { match: ['MATH2100'], calendarIds: [], lectureWords: [], excludeWords: [], countUnlabeled: true }, deadlines: [] }
const base = (): Doc => ({ ...defaultDoc(today), calendars: [{ id: 'a', name: 'A', color: '#112233', visible: true, kind: 'local' }], subjects: [subject] })
const trip = (over: Partial<LocalEvent> = {}): LocalEvent => ({ id: 'trip', calendarId: 'a', title: 'Trip', start: 0, end: 0, allDay: true, date: '2026-12-27', endDate: '2026-12-30', ...over })

describe('whole-day events', () => {
  const doc = { ...base(), events: [trip()] }
  const suggest = (change: object) => {
    const { changes, errors } = normalizeChanges([{ op: 'update_event', event_id: 'trip', ...change }], doc)
    expect(errors).toEqual([])
    return previewEvent(changes[0], doc)
  }

  it('moves by days when the assistant gives a new start, and keeps its length', () => {
    expect(suggest({ start: '2027-01-02T00:00' })).toMatchObject({ allDay: true, date: '2027-01-02', endDate: '2027-01-05' })
    expect(suggest({ start: '2027-01-02T00:00', end: '2027-01-03T00:00' })).toMatchObject({ date: '2027-01-02', endDate: '2027-01-03' })
    expect(suggest({ title: 'Ski trip' })).toMatchObject({ title: 'Ski trip', date: '2026-12-27', endDate: '2026-12-30' })
  })

  it('"this and later" of a whole-day series keeps the earlier ones', () => {
    const events = [0, 1, 2, 3].map((k) => trip({ id: `t${k}`, seriesId: 'S', date: addDays('2026-12-27', 7 * k), endDate: addDays('2026-12-28', 7 * k) }))
    const left = reduce({ ...doc, events }, { type: 'event/removeSeries', seriesId: 'S', from: 't2' }).events
    expect(left.map((e) => e.id)).toEqual(['t0', 't1'])
  })
})

describe('no class', () => {
  it('beats the class rules and survives saving', () => {
    const at = atTime(today, 600, tz)
    const event = { id: 'e', calendarId: 'a', title: 'MATH2100 party', start: at, end: at + 1 }
    const classOf = (doc: Doc) => buildOccurrences(doc, {}, { from: at - 1, to: at + 2, includeHidden: true })[0].subjectId
    expect(classOf({ ...base(), events: [event] })).toBe('s')
    const saved = readBackup(JSON.stringify({ ...base(), events: [{ ...event, subjectId: null }] }), today).doc
    expect(saved.events[0].subjectId).toBeNull()
    expect(classOf(saved)).toBeUndefined()
  })
})

describe('calendar files', () => {
  const file = '\uFEFFBEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART:20270111T090000Z\r\nDTEND:20270111T110000Z\r\nRRULE:FREQ=WEEKLY;COUNT=14\r\nSUMMARY:MATH2100 Forelesning\r\nEND:VEVENT\r\nEND:VCALENDAR'
  it('reads a file with a byte order mark, and sees a class in one weekly entry', () => {
    const { events } = parseIcs(file)
    expect(events).toHaveLength(1)
    const items = events.map((e) => ({ title: e.summary, repeats: !!e.rrule }))
    expect(suggestSubjects(items, []).map((s) => s.code)).toEqual(['MATH2100'])
    expect(suggestSubjects([{ title: items[0].title }], [])).toEqual([])
  })
})

describe('the copy made before a restore', () => {
  let dir = ''
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('holds the subscribed calendars too, and can be read back after a crash', () => {
    dir = mkdtempSync(join(tmpdir(), 'chroniq-test-'))
    const store = new Store(dir)
    const doc = { ...base(), events: [trip()] }
    const feeds = { f: { events: parseIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:a\nDTSTART:20270111T090000Z\nSUMMARY:x\nEND:VEVENT\nEND:VCALENDAR').events, fetchedAt: 1 } }
    store.snapshot('before-restore-1', makeBackup(doc, feeds, 1))
    const folder = join(dir, 'data', 'snapshots')
    const copy = readBackup(readFileSync(join(folder, readdirSync(folder)[0]), 'utf8'), today)
    expect(copy.feeds.f.events).toHaveLength(1)
    expect(copy.doc.events).toHaveLength(1)
    // No data file at all: the copy is what the app starts from.
    expect(new Store(dir).load(today).doc.events[0].title).toBe('Trip')
  })
})

