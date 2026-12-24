import { describe, expect, it } from 'vitest'
import { expandFeed } from '../src/core/feed'
import { parseDuration, parseIcs, writeIcs } from '../src/core/ical'
import { expandRRule, parseRRule } from '../src/core/recur'
import { addDays, addMonths, dayKey, dayStart, fmtTime, isoWeek, parseLocalIso, startOfWeek, toLocalIso, zonedParts, zonedToUtc } from '../src/core/time'

const OSLO = 'Europe/Oslo'
const utc = (s: string) => Date.parse(s)

describe('time zones', () => {
  it('converts wall time to instants on both sides of DST', () => {
    expect(zonedToUtc({ y: 2026, m: 1, d: 15, h: 10, mi: 15, s: 0 }, OSLO)).toBe(utc('2026-01-15T09:15:00Z'))
    expect(zonedToUtc({ y: 2026, m: 7, d: 15, h: 10, mi: 15, s: 0 }, OSLO)).toBe(utc('2026-07-15T08:15:00Z'))
  })

  it('handles the skipped and the repeated hour', () => {
    // 29 March 2026: 02:00 -> 03:00. 02:30 does not exist and lands after the jump.
    expect(zonedToUtc({ y: 2026, m: 3, d: 29, h: 2, mi: 30, s: 0 }, OSLO)).toBe(utc('2026-03-29T01:30:00Z'))
    // 25 October 2026: 03:00 -> 02:00. 02:30 happens twice; the first one wins.
    expect(zonedToUtc({ y: 2026, m: 10, d: 25, h: 2, mi: 30, s: 0 }, OSLO)).toBe(utc('2026-10-25T00:30:00Z'))
  })

  it('round-trips through zonedParts', () => {
    const t = utc('2026-10-25T12:00:00Z')
    expect(zonedToUtc(zonedParts(t, OSLO), OSLO)).toBe(t)
    expect(zonedParts(t, OSLO).h).toBe(13)
  })

  it('knows that DST days are not 24 hours long', () => {
    expect(dayStart('2026-03-30', OSLO) - dayStart('2026-03-29', OSLO)).toBe(23 * 3600_000)
    expect(dayStart('2026-10-26', OSLO) - dayStart('2026-10-25', OSLO)).toBe(25 * 3600_000)
  })

  it('does day arithmetic on keys', () => {
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02')
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(startOfWeek('2026-11-15', 1)).toBe('2026-11-09') // a Sunday
    expect(startOfWeek('2026-11-15', 0)).toBe('2026-11-15')
    expect(isoWeek('2026-11-13')).toBe(46)
    expect(isoWeek('2027-01-01')).toBe(53)
    expect(dayKey(utc('2026-11-13T23:30:00Z'), OSLO)).toBe('2026-11-14')
  })

  it('parses and formats local ISO strings', () => {
    expect(parseLocalIso('2026-11-16T10:15', OSLO)).toBe(utc('2026-11-16T09:15:00Z'))
    expect(parseLocalIso('2026-11-16T10:15:00+01:00', OSLO)).toBe(utc('2026-11-16T09:15:00Z'))
    expect(parseLocalIso('2026-11-16T10:15:00Z', OSLO)).toBe(utc('2026-11-16T10:15:00Z'))
    expect(parseLocalIso('2026-11-16', OSLO)).toBe(utc('2026-11-15T23:00:00Z'))
    expect(parseLocalIso('next tuesday', OSLO)).toBeNaN()
    expect(toLocalIso(utc('2026-07-01T08:00:00Z'), OSLO)).toBe('2026-07-01T10:00:00+02:00')
    expect(fmtTime(utc('2026-07-01T13:30:00Z'), OSLO, true)).toBe('3:30pm')
  })
})

describe('iCalendar parsing', () => {
  const ICS = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'X-WR-CALNAME:Timeplan',
    'X-WR-TIMEZONE:Europe/Oslo',
    'BEGIN:VEVENT',
    'UID:abc-1',
    'DTSTART;TZID=Europe/Oslo:20261109T101500',
    'DTEND;TZID=Europe/Oslo:20261109T120000',
    'SUMMARY:MATH2100 Matematikk 3 - Forelesning\\, uke 46',
    'DESCRIPTION:Line one\\nLine two with a long text that is folded over severa',
    ' l lines by the producer',
    'LOCATION;LANGUAGE=nb:R1\\; Main building',
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'DESCRIPTION:Reminder',
    'END:VALARM',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:abc-2',
    'DTSTART;VALUE=DATE:20261224',
    'DTEND;VALUE=DATE:20261227',
    'SUMMARY:Juleferie',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:abc-3',
    'DTSTART:20261110T130000Z',
    'DURATION:PT1H30M',
    'SUMMARY:UTC event',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:abc-4',
    'DTSTART;TZID="W. Europe Standard Time":20261111T090000',
    'DTEND;TZID="W. Europe Standard Time":20261111T100000',
    'SUMMARY:From Outlook',
    'END:VEVENT',
    'this line is garbage',
    'END:VCALENDAR'
  ].join('\r\n')

  it('reads names, folded lines, escapes and parameters', () => {
    const feed = parseIcs(ICS)
    expect(feed.name).toBe('Timeplan')
    expect(feed.timezone).toBe(OSLO)
    expect(feed.events).toHaveLength(4)
    const [a] = feed.events
    expect(a.summary).toBe('MATH2100 Matematikk 3 - Forelesning, uke 46')
    expect(a.description).toBe('Line one\nLine two with a long text that is folded over several lines by the producer')
    expect(a.location).toBe('R1; Main building')
    expect(a.start).toMatchObject({ y: 2026, m: 11, d: 9, h: 10, mi: 15, tz: OSLO, isDate: false })
  })

  it('places timed, all-day, UTC and Windows-zone events correctly', () => {
    const occ = expandFeed(parseIcs(ICS), utc('2026-11-01T00:00:00Z'), utc('2027-01-01T00:00:00Z'), OSLO)
    const by = Object.fromEntries(occ.map((o) => [o.uid, o]))
    expect(by['abc-1'].start).toBe(utc('2026-11-09T09:15:00Z'))
    expect(by['abc-1'].end).toBe(utc('2026-11-09T11:00:00Z'))
    expect(by['abc-2'].allDay).toBe(true)
    expect(by['abc-2'].start).toBe(dayStart('2026-12-24', OSLO))
    expect(by['abc-2'].end).toBe(dayStart('2026-12-27', OSLO))
    expect(by['abc-3'].end - by['abc-3'].start).toBe(90 * 60_000)
    expect(by['abc-4'].start).toBe(utc('2026-11-11T08:00:00Z'))
  })

  it('rejects things that are not calendars and survives junk', () => {
    expect(() => parseIcs('<html>Sign in</html>')).toThrow(/iCalendar/)
    expect(parseIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:no start\nEND:VEVENT\nEND:VCALENDAR').events).toHaveLength(0)
  })

  it('parses durations', () => {
    expect(parseDuration('PT1H30M')).toBe(90 * 60_000)
    expect(parseDuration('P1W')).toBe(7 * 86_400_000)
    expect(parseDuration('nope')).toBeNull()
  })

  it('writes calendars it can read back', () => {
    const start = utc('2026-11-16T09:15:00Z')
    const text = writeIcs('Study plan', [{ id: 'x1', title: 'Review; algebra, part 2', start, end: start + 3600_000, notes: 'a\nb' }], start)
    const [ev] = parseIcs(text).events
    expect(ev.summary).toBe('Review; algebra, part 2')
    expect(ev.description).toBe('a\nb')
    expect(expandFeed(parseIcs(text), start - 1, start + 1, OSLO)[0].start).toBe(start)
  })
})

describe('recurrence rules', () => {
  const fake = (s: string) => Date.parse(s + 'Z')
  const days = (list: number[]) => list.map((t) => new Date(t).toISOString().slice(0, 10))
  const all = { from: -Infinity, to: fake('2030-01-01T00:00:00') }

  it('expands weekly rules with BYDAY, INTERVAL and COUNT', () => {
    const r = parseRRule('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;COUNT=5')!
    expect(days(expandRRule(r, fake('2026-11-09T10:15:00'), all))).toEqual(['2026-11-09', '2026-11-12', '2026-11-23', '2026-11-26', '2026-12-07'])
  })

  it('respects UNTIL and WKST', () => {
    const r = parseRRule('FREQ=WEEKLY;UNTIL=20261124;BYDAY=TU')!
    expect(days(expandRRule(r, fake('2026-11-03T12:15:00'), all))).toEqual(['2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24'])
    // RFC 5545 example: WKST changes which weeks an every-other-week rule hits.
    const mo = parseRRule('FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=MO')!
    const su = parseRRule('FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=SU')!
    expect(days(expandRRule(mo, fake('1997-08-05T09:00:00'), all))).toEqual(['1997-08-05', '1997-08-10', '1997-08-19', '1997-08-24'])
    expect(days(expandRRule(su, fake('1997-08-05T09:00:00'), all))).toEqual(['1997-08-05', '1997-08-17', '1997-08-19', '1997-08-31'])
  })

  it('expands monthly rules', () => {
    expect(days(expandRRule(parseRRule('FREQ=MONTHLY;BYDAY=1FR;COUNT=3')!, fake('2026-09-04T09:00:00'), all))).toEqual(['2026-09-04', '2026-10-02', '2026-11-06'])
    expect(days(expandRRule(parseRRule('FREQ=MONTHLY;BYDAY=-1MO;COUNT=2')!, fake('2026-09-28T09:00:00'), all))).toEqual(['2026-09-28', '2026-10-26'])
    // The 31st only exists in some months.
    expect(days(expandRRule(parseRRule('FREQ=MONTHLY;COUNT=3')!, fake('2026-01-31T09:00:00'), all))).toEqual(['2026-01-31', '2026-03-31', '2026-05-31'])
    expect(days(expandRRule(parseRRule('FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=2')!, fake('2026-01-31T09:00:00'), all))).toEqual(['2026-01-31', '2026-02-28'])
    expect(days(expandRRule(parseRRule('FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=2')!, fake('2026-10-30T09:00:00'), all))).toEqual(['2026-10-30', '2026-11-30'])
  })

  it('expands daily and yearly rules', () => {
    expect(days(expandRRule(parseRRule('FREQ=DAILY;INTERVAL=3;COUNT=3')!, fake('2026-11-09T08:00:00'), all))).toEqual(['2026-11-09', '2026-11-12', '2026-11-15'])
    expect(days(expandRRule(parseRRule('FREQ=YEARLY;COUNT=3')!, fake('2024-02-29T00:00:00'), { from: -Infinity, to: fake('2040-01-01T00:00:00') }))).toEqual(['2024-02-29', '2028-02-29', '2032-02-29'])
    expect(days(expandRRule(parseRRule('FREQ=YEARLY;BYMONTH=5;BYDAY=3SU;COUNT=2')!, fake('2026-05-17T00:00:00'), all))).toEqual(['2026-05-17', '2027-05-16'])
  })

  it('finds instances far from DTSTART without walking the whole series', () => {
    const r = parseRRule('FREQ=DAILY')!
    const out = expandRRule(r, fake('2001-01-01T07:00:00'), { from: fake('2026-11-09T00:00:00'), to: fake('2026-11-11T00:00:00') })
    expect(days(out)).toEqual(['2026-11-09', '2026-11-10'])
  })

  it('ignores rules it cannot understand', () => {
    expect(parseRRule('FREQ=SECONDLY')).toBeNull()
    expect(parseRRule('')).toBeNull()
  })
})

describe('feed expansion', () => {
  const wrap = (...events: string[][]) => parseIcs(['BEGIN:VCALENDAR', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\n'))
  const local = (o: { start: number }) => toLocalIso(o.start, OSLO).slice(0, 16)

  it('keeps a weekly lecture at the same wall time across the DST change', () => {
    const feed = wrap(['UID:lec', 'DTSTART;TZID=Europe/Oslo:20261012T101500', 'DTEND;TZID=Europe/Oslo:20261012T120000', 'RRULE:FREQ=WEEKLY;COUNT=4', 'SUMMARY:Forelesning'])
    const occ = expandFeed(feed, utc('2026-10-01T00:00:00Z'), utc('2026-12-01T00:00:00Z'), OSLO)
    expect(occ.map(local)).toEqual(['2026-10-12T10:15', '2026-10-19T10:15', '2026-10-26T10:15', '2026-11-02T10:15'])
    // 25 October is the switch from UTC+2 to UTC+1.
    expect(occ[1].start).toBe(utc('2026-10-19T08:15:00Z'))
    expect(occ[2].start).toBe(utc('2026-10-26T09:15:00Z'))
    expect(occ.every((o) => o.end - o.start === 105 * 60_000)).toBe(true)
  })

  it('applies EXDATE and RECURRENCE-ID overrides, and gives instances stable ids', () => {
    const feed = wrap(
      ['UID:lec', 'DTSTART;TZID=Europe/Oslo:20261102T101500', 'DTEND;TZID=Europe/Oslo:20261102T120000', 'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE;TZID=Europe/Oslo:20261109T101500', 'SUMMARY:Forelesning'],
      ['UID:lec', 'RECURRENCE-ID;TZID=Europe/Oslo:20261116T101500', 'DTSTART;TZID=Europe/Oslo:20261117T141500', 'DTEND;TZID=Europe/Oslo:20261117T160000', 'SUMMARY:Forelesning (flyttet)']
    )
    const occ = expandFeed(feed, utc('2026-11-01T00:00:00Z'), utc('2026-12-01T00:00:00Z'), OSLO)
    expect(occ.map(local)).toEqual(['2026-11-02T10:15', '2026-11-17T14:15', '2026-11-23T10:15'])
    expect(occ[1].summary).toBe('Forelesning (flyttet)')
    // The moved lecture keeps the id of the slot it was moved from.
    expect(occ.map((o) => o.rid)).toEqual(['20261102T091500Z', '20261116T091500Z', '20261123T091500Z'])
  })

  it('shows an instance that was moved into the window from outside it', () => {
    const feed = wrap(
      ['UID:lec', 'DTSTART;TZID=Europe/Oslo:20261102T101500', 'DTEND;TZID=Europe/Oslo:20261102T120000', 'RRULE:FREQ=WEEKLY;COUNT=8', 'SUMMARY:Forelesning'],
      ['UID:lec', 'RECURRENCE-ID;TZID=Europe/Oslo:20261214T101500', 'DTSTART;TZID=Europe/Oslo:20261105T101500', 'DTEND;TZID=Europe/Oslo:20261105T120000', 'SUMMARY:Ekstra']
    )
    const week = expandFeed(feed, utc('2026-11-04T00:00:00Z'), utc('2026-11-06T00:00:00Z'), OSLO)
    expect(week.map((o) => o.summary)).toEqual(['Ekstra'])
  })

  it('drops cancelled instances and expands all-day series', () => {
    const feed = wrap(
      ['UID:d', 'DTSTART;VALUE=DATE:20261109', 'RRULE:FREQ=DAILY;COUNT=3', 'SUMMARY:Reading days'],
      ['UID:d', 'RECURRENCE-ID;VALUE=DATE:20261110', 'DTSTART;VALUE=DATE:20261110', 'STATUS:CANCELLED', 'SUMMARY:Reading days']
    )
    const occ = expandFeed(feed, utc('2026-11-01T00:00:00Z'), utc('2026-12-01T00:00:00Z'), OSLO)
    expect(occ.map((o) => dayKey(o.start, OSLO))).toEqual(['2026-11-09', '2026-11-11'])
    expect(occ[0].allDay).toBe(true)
    expect(occ[0].end).toBe(dayStart('2026-11-10', OSLO))
  })

  it('reads UNTIL in UTC against the real instant', () => {
    // 10:15 Oslo is 09:15Z, so an UNTIL of 09:00Z on the 16th excludes that day.
    const feed = wrap(['UID:u', 'DTSTART;TZID=Europe/Oslo:20261102T101500', 'DURATION:PT1H', 'RRULE:FREQ=WEEKLY;UNTIL=20261116T090000Z', 'SUMMARY:x'])
    expect(expandFeed(feed, utc('2026-11-01T00:00:00Z'), utc('2026-12-01T00:00:00Z'), OSLO)).toHaveLength(2)
  })
})

describe('calendars from other programs', () => {
  const file = (...lines: string[]) => parseIcs(['BEGIN:VCALENDAR', ...lines, 'END:VCALENDAR'].join('\n'))
  const event = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT']
  const starts = (feed: ReturnType<typeof file>, tz = OSLO) => expandFeed(feed, utc('2026-01-01T00:00:00Z'), utc('2026-12-31T00:00:00Z'), tz).map((o) => toLocalIso(o.start, tz).slice(0, 16))
  const zone = (id: string, winter: string, summer: string) => ['BEGIN:VTIMEZONE', `TZID:${id}`, 'BEGIN:STANDARD', 'DTSTART:16010101T020000', `TZOFFSETFROM:${summer}`, `TZOFFSETTO:${winter}`, 'RRULE:FREQ=YEARLY;BYDAY=1SU;BYMONTH=11', 'END:STANDARD', 'BEGIN:DAYLIGHT', 'DTSTART:16010101T020000', `TZOFFSETFROM:${winter}`, `TZOFFSETTO:${summer}`, 'RRULE:FREQ=YEARLY;BYDAY=2SU;BYMONTH=3', 'END:DAYLIGHT', 'END:VTIMEZONE']

  it('are read in the zone they describe, whatever they call it', () => {
    const at = (id: string, day: string) => event(`UID:${day}`, `DTSTART;TZID="${id}":${day}T100000`)
    expect(starts(file(...zone('Customized Time Zone', '-0500', '-0400'), ...at('Customized Time Zone', '20260112'), ...at('Customized Time Zone', '20260713')))).toEqual(['2026-01-12T16:00', '2026-07-13T16:00'])
    expect(starts(file(...at('/freeassociation.sourceforge.net/America/New_York', '20260112'), ...at('Singapore Standard Time', '20260113')))).toEqual(['2026-01-12T16:00', '2026-01-13T03:00'])
  })
  it('keep the hour of their own when they say too little about their zone', () => {
    const zoneOf = (id: string, ...parts: string[]) => ['X-WR-TIMEZONE:Europe/Oslo', 'BEGIN:VTIMEZONE', `TZID:${id}`, ...parts, 'END:VTIMEZONE']
    const [std, dst] = [['BEGIN:STANDARD', 'DTSTART:20261025T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'END:STANDARD'], ['BEGIN:DAYLIGHT', 'DTSTART:20260329T020000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'END:DAYLIGHT']]
    const both = event('UID:a', 'DTSTART;TZID=Campus:20260907T101500').concat(event('UID:b', 'DTSTART;TZID=Campus:20261109T101500'))
    for (const parts of [std, [...std, ...dst]]) expect(starts(file(...zoneOf('Campus', ...parts), ...both))).toEqual(['2026-09-07T10:15', '2026-11-09T10:15'])
  })
  it('take the day out of an all-day series that is written as a time in UTC', () => {
    const days = event('UID:d', 'DTSTART;VALUE=DATE:20260112', 'RRULE:FREQ=DAILY;COUNT=4', 'EXDATE:20260113T000000Z')
    const gone = event('UID:d', 'RECURRENCE-ID:20260113T230000Z', 'DTSTART;VALUE=DATE:20260114', 'STATUS:CANCELLED')
    expect(starts(file(...days, ...gone)).map((s) => s.slice(8, 10))).toEqual(['12', '15'])
  })
  it('change only the one time of a series, also when its date in UTC is the next day', () => {
    const series = event('UID:s', 'DTSTART;TZID=America/New_York:20260112T200000', 'RRULE:FREQ=DAILY;COUNT=4')
    const gone = event('UID:s', 'RECURRENCE-ID:20260114T010000Z', 'DTSTART:20260114T010000Z', 'STATUS:CANCELLED')
    expect(starts(file(...series, ...gone), 'America/New_York')).toEqual(['2026-01-12T20:00', '2026-01-14T20:00', '2026-01-15T20:00'])
  })
  it('tell two events with one id apart, and skip a date there is not', () => {
    const feed = file(...event('UID:same', 'DTSTART:20260112T100000Z'), ...event('UID:same', 'DTSTART:20260113T100000Z'), ...event('UID:no', 'DTSTART:20260231T100000Z'))
    expect(feed.events.map((e) => e.start.d)).toEqual([12, 13])
    expect(new Set(feed.events.map((e) => e.uid)).size).toBe(2)
  })
  it('repeat on a day of every month when a yearly rule names no month', () => {
    expect(starts(file(...event('UID:m', 'DTSTART:20260101T100000Z', 'RRULE:FREQ=YEARLY;BYMONTHDAY=1;COUNT=3')))).toEqual(['2026-01-01T11:00', '2026-02-01T11:00', '2026-03-01T11:00'])
  })
  it('get an emoji back whole', () => {
    for (let n = 55; n < 75; n++) {
      const title = `${'a'.repeat(n)}\u{1F600} done`
      expect(parseIcs(writeIcs('x', [{ uid: '1', title, start: 0, end: 3_600_000, allDay: false }] as never, 0)).events[0].summary).toBe(title)
    }
  })
})

it('reads summer time south of the equator from the dates, when the file has no rule', () => {
  const file = ['BEGIN:VCALENDAR', 'X-WR-TIMEZONE:America/Santiago', 'BEGIN:VTIMEZONE', 'TZID:Campus', 'BEGIN:STANDARD', 'DTSTART:20260405T000000', 'TZOFFSETFROM:-0300', 'TZOFFSETTO:-0400', 'END:STANDARD', 'BEGIN:DAYLIGHT', 'DTSTART:20260906T000000', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0300', 'END:DAYLIGHT', 'END:VTIMEZONE', 'BEGIN:VEVENT', 'UID:a', 'DTSTART;TZID=Campus:20260615T100000', 'SUMMARY:x', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  expect(parseIcs(file).events[0].start.tz).toBe('America/Santiago')
})
