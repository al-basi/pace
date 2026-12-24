// What people type, and what has to land in the calendar. Today is Tuesday 22 December 2026.

import { describe, expect, it } from 'vitest'
import { eventsFrom, parseQuickAdd, type QuickAddResult } from '../src/core/quickadd'
import { MIN, atTime, dayKey, fmtHHMM, toLocalIso } from '../src/core/time'

const today = '2026-12-22'
const OSLO = 'Europe/Oslo'
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** "2026-12-28 10:00-12:00", "2026-12-27..2026-12-30", "2026-12-28 18:00-19:00 | week Mon ..2027-03-15 x12" */
function when(p: QuickAddResult): string {
  const span = p.lastDate ? `..${p.lastDate}` : ''
  const time = p.allDay ? '' : ` ${fmtHHMM(p.startMin!)}-${fmtHHMM(p.endMin!)}`
  const r = p.repeat
  const repeat = r ? ` | ${r.every > 1 ? `${r.every} ` : ''}${r.unit}${r.weekdays ? ` ${r.weekdays.map((d) => DAYS[d]).join(',')}` : ''} ..${p.dates!.at(-1)} x${p.dates!.length}` : ''
  const list = p.dates && !r ? ` + ${p.dates.slice(1).join(', ')}` : ''
  return `${p.date}${span}${time}${repeat}${list}`
}

type Row = [text: string, title: string, when: string]

const tables: Record<string, Row[]> = {
  'numbers that are no dates': [
    ['Read sections 2.1-2.4', 'Read sections 2.1-2.4', '2026-12-22'],
    ['Exercises 3.1-3.5 friday', 'Exercises 3.1-3.5', '2026-12-25'],
    ['Do tasks 1-3 and 5.1-5.3', 'Do tasks 1-3 and 5.1-5.3', '2026-12-22'],
    ['Finish 3/4 of report', 'Finish 3/4 of report', '2026-12-22'],
    ['Trip 3/1', 'Trip', '2027-01-03'],
    ['Cabin 27.12-30.12', 'Cabin', '2026-12-27..2026-12-30']
  ],
  'noon and midnight': [
    ['Lunch noon tomorrow', 'Lunch', '2026-12-23 12:00-13:00'],
    ['Midnight run friday', 'Midnight run', '2026-12-25']
  ],
  'days in Norwegian': [
    ['Møte mandag 10-12', 'Møte', '2026-12-28 10:00-12:00'],
    ['Trening i morgen kl 18', 'Trening', '2026-12-23 18:00-19:00'],
    ['Trening imorgen kl.18', 'Trening', '2026-12-23 18:00-19:00'],
    ['Tannlege fredag kl 9.30', 'Tannlege', '2026-12-25 09:30-10:30'],
    ['Jobb lørdag 10-16', 'Jobb', '2026-12-26 10:00-16:00'],
    ['jobb lordag 10-16', 'jobb', '2026-12-26 10:00-16:00'],
    ['Middag i kveld kl 7', 'Middag', '2026-12-22 19:00-20:00'],
    ['Frokost mandag morgen kl 7', 'Frokost', '2026-12-28 07:00-08:00'],
    ['Kino på fredag 20:30', 'Kino', '2026-12-25 20:30-21:30'],
    ['Lunsj med Kari ons 12-13', 'Lunsj med Kari', '2026-12-23 12:00-13:00'],
    ['Legetime i overmorgen 8.15', 'Legetime', '2026-12-24 08:15-09:15'],
    ['Handle i dag', 'Handle', '2026-12-22'],
    ['Møte mellom 10 og 12 mandag', 'Møte', '2026-12-28 10:00-12:00'],
    ['Trening mandag 18', 'Trening', '2026-12-28 18:00-19:00'],
    ['Fri fra jobb mandag', 'Fri fra jobb', '2026-12-28'],
    ['Møte måndag 10-12', 'Møte', '2026-12-28 10:00-12:00']
  ],
  'dates in both languages': [
    ['Eksamen 10. januar kl 09:00', 'Eksamen', '2027-01-10 09:00-10:00'],
    ['Dinner friday 25 dec 18:00', 'Dinner', '2026-12-25 18:00-19:00'],
    ['Middag fredag 25. desember 18-20', 'Middag', '2026-12-25 18:00-20:00'],
    ['Dinner 25 dec 18-20', 'Dinner', '2026-12-25 18:00-20:00'],
    ['Dinner the 25th of december 6pm', 'Dinner', '2026-12-25 18:00-19:00'],
    ['Exam January 10, 2028 9:00', 'Exam', '2028-01-10 09:00-10:00'],
    ['Eksamen 3. mai 2027', 'Eksamen', '2027-05-03'],
    ['Hand in 2027-01-15', 'Hand in', '2027-01-15'],
    ['Rent due 1.2', 'Rent due', '2027-02-01'],
    ['Levere rapport innen 15/1', 'Levere rapport', '2027-01-15'],
    ['Exam 3.1 09:00', 'Exam', '2027-01-03 09:00-10:00'],
    ['Christmas dinner 12/25', 'Christmas dinner', '2026-12-25'],
    ['Dinner friday 25', 'Dinner', '2026-12-25'],
    ['Middag den 25. kl 18', 'Middag', '2026-12-25 18:00-19:00'],
    ['Øving 10. januar', 'Øving', '2027-01-10'],
    ['17. mai', '17. mai', '2027-05-17']
  ],
  'days counted from today': [
    ['Møte neste uke', 'Møte', '2026-12-28'],
    ['Lunch friday next week 12-13', 'Lunch', '2027-01-01 12:00-13:00'],
    ['Møte neste uke onsdag kl 10', 'Møte', '2026-12-30 10:00-11:00'],
    ['Lunch next friday', 'Lunch', '2027-01-01'],
    ['Lunsj neste mandag', 'Lunsj', '2026-12-28'],
    ['Eksamen mandag uke 3 kl 9', 'Eksamen', '2027-01-18 09:00-10:00'],
    ['Ring legen om 3 dager', 'Ring legen', '2026-12-25'],
    ['Ring legen om to uker kl 10', 'Ring legen', '2027-01-05 10:00-11:00'],
    ['Call mum in 3 days', 'Call mum', '2026-12-25'],
    ['Renew pass in a month', 'Renew pass', '2027-01-22'],
    ['Movie tonight 8', 'Movie', '2026-12-22 20:00-21:00']
  ],
  'the past means the next one': [
    ['Yoga tuesday', 'Yoga', '2026-12-22'],
    ['Yoga monday', 'Yoga', '2026-12-28'],
    ['Reise 21.12', 'Reise', '2027-12-21'],
    ['Party 1 january', 'Party', '2027-01-01'],
    ['Skidag 29.2', 'Skidag', '2028-02-29']
  ],
  'clock times': [
    ['Gym mon 6pm', 'Gym', '2026-12-28 18:00-19:00'],
    ['Meeting friday 3-4:30', 'Meeting', '2026-12-25 15:00-16:30'],
    ['Gym friday 6-8', 'Gym', '2026-12-25 18:00-20:00'],
    ['Study group 14-16', 'Study group', '2026-12-22 14:00-16:00'],
    ['Coffee tomorrow at 3', 'Coffee', '2026-12-23 15:00-16:00'],
    ['Meeting friday 3-5', 'Meeting', '2026-12-25 15:00-17:00'],
    ['Jobb i morgen 8-4', 'Jobb', '2026-12-23 08:00-16:00'],
    ['Jobb i morgen 6-14', 'Jobb', '2026-12-23 06:00-14:00'],
    ['Lunch 11-1pm', 'Lunch', '2026-12-22 11:00-13:00'],
    ['Brunch 10-12pm', 'Brunch', '2026-12-22 10:00-12:00'],
    ['Dentist tomorrow 9:30 for 45min', 'Dentist', '2026-12-23 09:30-10:15'],
    ['MATH2100 review 2h at 14', 'MATH2100 review', '2026-12-22 14:00-16:00'],
    ['Lesing i morgen kl 10 i 1,5 timer', 'Lesing', '2026-12-23 10:00-11:30'],
    ['Lab kl 1015-1200', 'Lab', '2026-12-22 10:15-12:00'],
    ['Forelesning mandag 08.15-10.00', 'Forelesning', '2026-12-28 08:15-10:00'],
    ['Dentist monday 9.10', 'Dentist', '2026-12-28 09:10-10:10'],
    ['Møte i morgen kl 10.12', 'Møte', '2026-12-23 10:12-11:12'],
    ['Øving 14-16', 'Øving', '2026-12-22 14:00-16:00'],
    ['14-16 øving fredag', 'øving', '2026-12-25 14:00-16:00'],
    ['Lunch with Kari, friday, 12-13', 'Lunch with Kari', '2026-12-25 12:00-13:00'],
    ['Lunch at noon', 'Lunch', '2026-12-22 12:00-13:00']
  ],
  'across midnight': [
    ['Party fri 22-02', 'Party', '2026-12-25 22:00-26:00'],
    ['Night shift tomorrow 22-6', 'Night shift', '2026-12-23 22:00-30:00'],
    ['Fest lørdag 18-1', 'Fest', '2026-12-26 18:00-25:00'],
    ['Party 24:30', 'Party', '2026-12-23 00:30-01:30'],
    ['Party 22-24:30', 'Party', '2026-12-22 22:00-24:30'],
    ['Late film 23:30', 'Late film', '2026-12-22 23:30-24:00'],
    ['Levere øving 10 innen fredag kl 23:59', 'Levere øving 10', '2026-12-25 23:59-24:00'],
    ['Concert friday 11pm-2am', 'Concert', '2026-12-25 23:00-26:00'],
    ['Quiz 20-24', 'Quiz', '2026-12-22 20:00-24:00']
  ],
  'several days': [
    ['Ski trip 27.12-30.12', 'Ski trip', '2026-12-27..2026-12-30'],
    ['Hyttetur 27. desember til 3. januar', 'Hyttetur', '2026-12-27..2027-01-03'],
    ['Ski trip 27-30 dec', 'Ski trip', '2026-12-27..2026-12-30'],
    ['Ski trip dec 27-30', 'Ski trip', '2026-12-27..2026-12-30'],
    ['Hyttetur 27.-30.12', 'Hyttetur', '2026-12-27..2026-12-30'],
    ['Home for christmas 20.12-28.12', 'Home for christmas', '2026-12-20..2026-12-28'],
    ['Exchange 10 aug - 20 dec 2027', 'Exchange', '2027-08-10..2027-12-20'],
    ['Cabin fri-sun', 'Cabin', '2026-12-25..2026-12-27'],
    ['Hyttetur fredag til søndag', 'Hyttetur', '2026-12-25..2026-12-27'],
    ['Hyttetur fredag 16:00 - søndag 14:00', 'Hyttetur', '2026-12-25 16:00-62:00'],
    ['Hyttetur i helgen', 'Hyttetur', '2026-12-26..2026-12-27'],
    ['Away until friday', 'Away', '2026-12-22..2026-12-25'],
    ['Ski trip friday for 3 days', 'Ski trip', '2026-12-25..2026-12-27'],
    ['Conference 4-6 jan 9-16', 'Conference', '2027-01-04 09:00-16:00 | day ..2027-01-06 x3'],
    ['Jobb man-fre 8-16', 'Jobb', '2026-12-28 08:00-16:00 | day ..2027-01-01 x5'],
    ['Jobb mandag og onsdag 10-16', 'Jobb', '2026-12-23 10:00-16:00 + 2026-12-28']
  ],
  'repeats': [
    ['Yoga every monday 18-19', 'Yoga', '2026-12-28 18:00-19:00 | week Mon ..2027-03-15 x12'],
    ['Yoga hver mandag 18-19', 'Yoga', '2026-12-28 18:00-19:00 | week Mon ..2027-03-15 x12'],
    ['Yoga mondays 18-19', 'Yoga', '2026-12-28 18:00-19:00 | week Mon ..2027-03-15 x12'],
    ['Yoga every monday 18-19 until 1 feb', 'Yoga', '2026-12-28 18:00-19:00 | week Mon ..2027-02-01 x6'],
    ['Yoga hver mandag kl 18 til 1. mai', 'Yoga', '2026-12-28 18:00-19:00 | week Mon ..2027-04-26 x18'],
    ['Yoga hver mandag fra 11. januar til 1. februar', 'Yoga', '2027-01-11 | week Mon ..2027-02-01 x4'],
    ['Gym every mon and wed 7-8 for 2 weeks', 'Gym', '2026-12-23 07:00-08:00 | week Mon,Wed ..2027-01-04 x4'],
    ['Lønn annenhver fredag', 'Lønn', '2026-12-25 | 2 week Fri ..2027-05-28 x12'],
    ['Pills daily 8:00', 'Pills', '2026-12-22 08:00-09:00 | day ..2027-01-18 x28'],
    ['Vitaminer hver dag til 24.12', 'Vitaminer', '2026-12-22 | day ..2026-12-24 x3'],
    ['Standup every weekday 9:00 until 31 dec', 'Standup', '2026-12-22 09:00-10:00 | week Mon,Tue,Wed,Thu,Fri ..2026-12-31 x8'],
    ['Husleie 31.1 hver måned til 1. mai', 'Husleie', '2027-01-31 | month ..2027-04-30 x4'],
    ['Quiz weekly thursday 19:00 3 times', 'Quiz', '2026-12-24 19:00-20:00 | week Thu ..2027-01-07 x3'],
    ['Party every friday 22-02 until 8.1', 'Party', '2026-12-25 22:00-26:00 | week Fri ..2027-01-08 x3']
  ],
  'no date or time where there is none': [
    ['Read chapter 3-5', 'Read chapter 3-5', '2026-12-22'],
    ['Les kapittel 3-5 fredag', 'Les kapittel 3-5', '2026-12-25'],
    ['Read section 3.2', 'Read section 3.2', '2026-12-22'],
    ['Sun cream shopping', 'Sun cream shopping', '2026-12-22'],
    ['May call', 'May call', '2026-12-22'],
    ['Team 4 may call friday', 'Team 4 may call', '2026-12-25'],
    ['MATH2100 øving 3', 'MATH2100 øving 3', '2026-12-22'],
    ['Øving 3-5', 'Øving 3-5', '2026-12-22'],
    ['Read chapter 5', 'Read chapter 5', '2026-12-22'],
    ['Pages 10-20 tomorrow', 'Pages 10-20', '2026-12-23'],
    ['Lunch for 10-12 people', 'Lunch for 10-12 people', '2026-12-22'],
    ['Møte med Tor 14-16', 'Møte med Tor', '2026-12-22 14:00-16:00'],
    ['Kaffe med Jan 12-13', 'Kaffe med Jan', '2026-12-22 12:00-13:00'],
    ['Iron Man 3 friday 20:00', 'Iron Man 3', '2026-12-25 20:00-21:00'],
    ['Study 2h', 'Study 2h', '2026-12-22'],
    ['Swim 100m', 'Swim 100m', '2026-12-22'],
    ['Lekser til fredag', 'Lekser til fredag', '2026-12-22'],
    ['Ring før kl 15', 'Ring før kl 15', '2026-12-22'],
    ['Notes from last monday', 'Notes from last monday', '2026-12-22'],
    ['Daily Mail interview tomorrow 10:00', 'Daily Mail interview', '2026-12-23 10:00-11:00'],
    ['Norway Spain 3-1', 'Norway Spain 3-1', '2026-12-22'],
    ['Shift 22:00-21:00', 'Shift 22:00-21:00', '2026-12-22'],
    ['Thing 31.2', 'Thing 31.2', '2026-12-22'],
    ['Dinner thursday 25 dec', 'Dinner thursday', '2026-12-25'],
    ['Plan 2026-2027', 'Plan 2026-2027', '2026-12-22'],
    ['Help desk 24/7', 'Help desk 24/7', '2026-12-22'],
    ['Ski trip 27.12-30.12 10:00', 'Ski trip 10:00', '2026-12-27..2026-12-30'],
    ['Call back in 2 hours', 'Call back in 2 hours', '2026-12-22']
  ]
}

for (const [name, rows] of Object.entries(tables))
  describe(`quick add: ${name}`, () => {
    it.each(rows)('%s', (text, title, expected) => {
      const p = parseQuickAdd(text, today)!
      expect([p.title, when(p)]).toEqual([title, expected])
    })
  })

describe('quick add: where it is typed', () => {
  it('belongs to the open day unless it names another one', () => {
    const at = (text: string) => when(parseQuickAdd(text, today, 60, { day: '2027-01-10' })!)
    expect(at('Swim 10-11')).toBe('2027-01-10 10:00-11:00')
    expect(at('Swim tomorrow 10-11')).toBe('2026-12-23 10:00-11:00')
    expect(at('Swim every monday')).toBe('2027-01-11 | week Mon ..2027-03-29 x12')
  })

  it('uses the clock: a weekday that is over means next week, and "in 2 hours" is a time', () => {
    const at = (text: string) => when(parseQuickAdd(text, today, 60, { now: 23 * 60 })!)
    expect(at('Gym tuesday 8-9')).toBe('2026-12-29 08:00-09:00')
    expect(at('Party tue 22-02')).toBe('2026-12-22 22:00-26:00')
    expect(at('Pills daily 8:00 for 3 days')).toBe('2026-12-23 08:00-09:00 | day ..2026-12-25 x3')
    expect(at('Call back in 2 hours')).toBe('2026-12-23 01:00-02:00')
    expect(at('Ring om 30 min')).toBe('2026-12-22 23:30-24:00')
  })

  it('reads #calendar only when there is such a calendar', () => {
    const calendars = [{ name: 'Study plan' }, { name: 'Events' }]
    expect(parseQuickAdd('Swim 10-11 #events', today, 60, { calendars })).toMatchObject({ title: 'Swim', calendarHint: 'events' })
    expect(parseQuickAdd('Swim #studyplan 10-11', today, 60, { calendars })).toMatchObject({ title: 'Swim', calendarHint: 'studyplan' })
    expect(parseQuickAdd('Fix issue #12', today, 60, { calendars })).toEqual({ title: 'Fix issue #12', date: today, allDay: true })
  })

  it('says nothing about nothing', () => {
    expect(parseQuickAdd('   ', today)).toBeNull()
    expect(parseQuickAdd('#events', today)).toBeNull()
  })
})

describe('quick add: what is saved', () => {
  const save = (text: string, from = today) => eventsFrom(parseQuickAdd(text, from)!, 'cal', OSLO)

  it('saves one event without a series', () => {
    const [e, ...rest] = save('Party fri 22-02')
    expect(rest).toEqual([])
    expect(e.seriesId).toBeUndefined()
    expect([toLocalIso(e.start, OSLO), toLocalIso(e.end, OSLO)]).toEqual(['2026-12-25T22:00:00+01:00', '2026-12-26T02:00:00+01:00'])
  })

  it('saves several days as one all-day event with an exclusive end', () => {
    expect(save('Ski trip 27.12-30.12')).toMatchObject([{ allDay: true, date: '2026-12-27', endDate: '2026-12-31' }])
  })

  it('saves a repeat as copies that share a series and keep their clock time over the clock change', () => {
    const list = save('Yoga every monday 18-19 until 1 may')
    expect(list).toHaveLength(18)
    expect(new Set(list.map((e) => e.seriesId)).size).toBe(1)
    expect(list[0].seriesId).toBeTruthy()
    expect(new Set(list.map((e) => e.id)).size).toBe(18)
    for (const e of list) expect(e.start).toBe(atTime(dayKey(e.start, OSLO), 18 * 60, OSLO))
  })

  it('never ends an event before it starts, not even in the hour the clock skips', () => {
    const [skipped] = save('Night watch 28.3 02:15-03:00')
    expect(skipped.end - skipped.start).toBe(45 * MIN)
    const texts = Object.values(tables).flat().map((r) => r[0])
    for (const text of texts)
      for (const from of [today, '2026-12-31', '2027-03-28', '2027-10-31', '2028-02-29'])
        for (const e of save(text, from)) {
          if (e.allDay) expect(e.endDate! > e.date!, `${text} on ${from}`).toBe(true)
          else expect(e.end, `${text} on ${from}`).toBeGreaterThan(e.start)
        }
  })
})
