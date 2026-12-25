// Plain-text event entry, in English and Norwegian: "Math exercise fri 14-16",
// "Tannlege i morgen kl 9.30", "Yoga every monday 18-19 until 1 may", "Ski trip 27.12-30.12".
//
// RULES is a table read from top to bottom. Each rule looks for one kind of
// phrase, notes what it means and takes the phrase out of the text. What no
// rule is sure about stays in the title, so nothing typed is lost or guessed at.

import { addDays, addMonths, atTime, dayKeyOf, diffDays, isoWeek, parseDayKey, startOfWeek, weekdayOf, MIN } from './time'
import type { LocalEvent } from './types'
import { newId } from './util'

export interface QuickRepeat {
  unit: 'day' | 'week' | 'month' | 'year'
  /** 2 = every other. */
  every: number
  /** 0 = Sunday, in week order. Only with unit 'week'. */
  weekdays?: number[]
}

export interface QuickAddResult {
  title: string
  /** The (first) day it is on. */
  date: string
  allDay: boolean
  /** Minutes from local midnight; present when not all-day. An end past 1440 is on the next day. */
  startMin?: number
  endMin?: number
  /** Last day of an all-day event that lasts several days. */
  lastDate?: string
  /** Every day it is on, when that is more than one. */
  dates?: string[]
  repeat?: QuickRepeat
  /** Text after '#', to be matched against calendar names. */
  calendarHint?: string
}

export interface QuickAddOptions {
  /** The day it belongs to when the text names none. Words like "tomorrow" still count from today. */
  day?: string
  /** Minutes since midnight. Lets "in 2 hours" be a time and "monday 8-9" mean next week once it is over. */
  now?: number
  /** With these given, a '#word' that matches none of them stays in the title. */
  calendars?: { name: string }[]
}

// ---- Words ------------------------------------------------------------------

const WEEKDAYS = [
  'sunday sun søndag søndagen søn sondag sundag',
  'monday mon mandag mandagen man måndag',
  'tuesday tues tue tirsdag tirsdagen tirs tir tysdag',
  'wednesday weds wed onsdag onsdagen ons',
  'thursday thurs thur thu torsdag torsdagen tors tor',
  'friday fri fredag fredagen fre',
  'saturday sat lørdag lørdagen lør lordag laurdag'
]
const PLURAL_DAYS = ['sundays søndager', 'mondays mandager', 'tuesdays tirsdager', 'wednesdays onsdager', 'thursdays torsdager', 'fridays fredager', 'saturdays lørdager']
const MONTHS = [
  'january januar jan', 'february februar feb', 'march mars mar', 'april apr', 'may mai', 'june juni jun',
  'july juli jul', 'august aug', 'september sept sep', 'october oktober oct okt', 'november nov', 'december desember dec des'
]
const NEAR = ['today|tonight|i dag|idag|i kveld|ikveld', 'tomorrow|tmrw|tmr|i morgen|imorgen|i morgon|i morra|imorra', 'the day after tomorrow|day after tomorrow|i overmorgen|overmorgen']
const NUMBERS = ['', 'a an one en ett ei', 'two to', 'three tre', 'four fire', 'five fem', 'six seks', 'seven sju syv', 'eight åtte', 'nine ni', 'ten ti']
const UNITS: [QuickRepeat['unit'], string][] = [
  ['day', 'days|day|dager|dag'],
  ['week', 'weeks|week|uker|uke|veke'],
  ['month', 'months|month|måneder|måned|månad'],
  ['year', 'years|year|år']
]
const ADVERBS: [QuickRepeat['unit'], string][] = [
  ['day', 'daily|daglig'],
  ['week', 'weekly|ukentlig'],
  ['month', 'monthly|månedlig'],
  ['year', 'yearly|annually|årlig']
]
const PARTS: ['morning' | 'afternoon' | 'evening', string][] = [
  ['morning', 'morning|morgenen|morgen|formiddagen|formiddag|tidlig'],
  ['afternoon', 'afternoon|ettermiddagen|ettermiddag'],
  ['evening', 'evening|night|kvelden|kveld|natt']
]

/** These are ordinary words too: "sun cream", "fri fra jobb", "møte med Tor". */
const DOUBTFUL_DAYS = /^(sun|sat|fri|man|tor)$/i
/** A date or time after one of these is not when the event is: "lekser til fredag", "ring før kl 15". */
const NOT_THEN = 'to|til|until|till|for|before|før|after|etter|since|siden|last|forrige|sist|than'
/** A number after one of these belongs to it: "chapter 3-5", "rom 10". */
const COUNTED = /(?:^|\s)(?:chapters?|ch|kapittel|kapitler|kap|pages?|pp?|sider?|s|sections?|seksjon|parts?|del|tasks?|oppgaver?|oppg|problems?|questions?|spørsmål|units?|version|versjon|v|rooms?|rom|weeks?|uker?|teams?|level|nivå|number|no|nr|sets?|sett|episodes?|ep|season|sesong|slides?|grade|ages?|steps?|steg|kr|nok|usd)\.?\s*$/i
/** The same, but "øving 14-16" is a time all the same. */
const COUNTED_IF_LOW = /(?:^|\s)(?:exercises?|ex|øving|øvinger|øvelse|lectures?|forelesning|lab|quiz|assignments?|groups?|gruppe|day|dag)\s*$/i
/** A number before one of these counts them: "10-12 people". */
const COUNTS = /^\s*(?:%|(?:people|persons?|personer|pers|guests|gjester|students|studenter|pages?|sider?|kr|nok|kg|km|m|x|stk|times|ganger|problems|exercises|questions|oppgaver|øvinger|chapters?|kapitler|hours?|hrs?|h|timer?|min|mins|minutes|minutter|days?|dager?|weeks?|uker?|months?|måneder|years?|år|points|poeng|studiepoeng)(?![\p{L}\p{N}]))/iu

const oneOf = (words: string[]) => words.flatMap((w) => w.split(' ')).sort((a, b) => b.length - a.length).join('|')
const placeOf = (list: string[], word: string) => list.findIndex((w) => w.split(' ').includes(word.toLowerCase().replace('.', '')))
const kindOf = <K extends string>(list: [K, string][], word: string): K => list.find(([, words]) => words.split('|').includes(word.toLowerCase()))![0]
const numberOf = (s: string) => (/^\d/.test(s) ? parseFloat(s.replace(',', '.')) : placeOf(NUMBERS, s))

// ---- Pieces the rules are built from. None of them captures anything. ---------

/** Left in the text where a phrase was taken out, so later rules can see that a day or time stood there. */
const MARK = '\uE000'
const TO = '(?:\\s*[-–—]\\s*|\\s+(?:to|til og med|til|until|till|through|t\\.?o\\.?m\\.?)\\s+)'
const ON = '(?:(?:on|by|from|på|den|fra|innen|this|coming|denne|førstkommende|the|nå)\\s+)*'
const MONTH = `(?:${oneOf(MONTHS)})(?!\\s+(?:be|call|have|need|not|take|come|go)(?!\\p{L}))\\.?`
/** Not in "25 dec 18-20", and not the Jan of "kaffe med Jan 12-13". */
const MONTH_FIRST = `(?<!(?:\\d\\.?|(?<!\\p{L})(?:with|med|and|og|hos))\\s)${MONTH}`
const DATE =
  `(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[./]\\d{1,2}(?:[./](?:\\d{4}|\\d{2}))?\\.?` +
  `|\\d{1,2}(?:st|nd|rd|th|\\.)?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+20\\d{2})?` +
  `|${MONTH_FIRST}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+20\\d{2})?)`
const WEEKDAY = `(?:${oneOf(WEEKDAYS)})\\.?`
const listOf = (day: string) => `${day}(?:(?:\\s*[,/&+]\\s*|\\s+(?:and|og)\\s+|\\s+)${day})*`
const SOON = `(?:${NEAR.join('|')})`
const DAY = `(?:(?:${WEEKDAY},?\\s+)?${DATE}|${WEEKDAY}|${SOON})`
const NUMBER = `(?:\\d{1,3}|${oneOf(NUMBERS.slice(1))})`
const UNIT = `(?:${UNITS.map(([, w]) => w).join('|')})`
const EVERY = '(?:every|each|hver|hvert|kvar)'
const EVERY_OTHER = '(?:every\\s+(?:other|second)|annenhver|annethvert|hver\\s+(?:andre|annen))'
const PART = `(?:${PARTS.map(([, w]) => w).join('|')})`
const CLOCK = '(?:\\d{4}|\\d{1,2}(?:[:.]\\d{2})?(?:\\s?[ap]\\.?m\\.?)?|noon|midnight|midnatt)'
const KL = '(?:kl(?:okk(?:a|en))?\\.?\\s*)'

// ---- Days ---------------------------------------------------------------------

type DayRef = { m: number; d: number; y?: number; weekday?: number } | { weekday: number } | { ahead: number }

function readDay(text: string): DayRef | null {
  const near = NEAR.findIndex((w) => w.split('|').includes(text.toLowerCase()))
  if (near >= 0) return { ahead: near }
  const lead = new RegExp(`^(${WEEKDAY})(?:,?\\s+|$)`, 'iu').exec(text)
  const weekday = lead ? placeOf(WEEKDAYS, lead[1]) : undefined
  const rest = lead ? text.slice(lead[0].length) : text
  if (!rest) return weekday === undefined ? null : { weekday }
  const date = (y: string | undefined, m: number, d: number): DayRef => ({ m, d, ...(y ? { y: y.length === 2 ? 2000 + Number(y) : Number(y) } : {}), ...(weekday !== undefined ? { weekday } : {}) })
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rest)
  if (m) return date(m[1], Number(m[2]), Number(m[3]))
  m = /^(\d{1,2})([./])(\d{1,2})(?:[./](\d{4}|\d{2}))?\.?$/.exec(rest)
  if (m) {
    // "12/25" has no other reading than the American one; "24/7" is not a day.
    if (rest === '24/7') return null
    return m[2] === '/' && Number(m[3]) > 12 ? date(m[4], Number(m[1]), Number(m[3])) : date(m[4], Number(m[3]), Number(m[1]))
  }
  const name = /\p{L}{3,}/u.exec(rest.replace(/\d+(?:st|nd|rd|th)|\bof\b/gi, ''))
  const [d, y] = rest.match(/\d+/g) ?? []
  return name && d ? date(y, placeOf(MONTHS, name[0]) + 1, Number(d)) : null
}

function realDay(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d))
  return m >= 1 && m <= 12 && d >= 1 && t.getUTCDate() === d ? dayKeyOf({ y, m, d }) : null
}

/** The first day `ref` can mean from `from` on. A date that no longer is, or a weekday that does not fit it, is null. */
function dayOn(ref: DayRef, from: string, today: string): string | null {
  if ('ahead' in ref) return addDays(today, ref.ahead)
  if (!('m' in ref)) return addDays(from, (ref.weekday - weekdayOf(from) + 7) % 7)
  const start = parseDayKey(from).y
  // Eight years reach the next 29 February.
  for (let y = ref.y ?? start; y <= (ref.y ?? start + 8); y++) {
    const key = realDay(y, ref.m, ref.d)
    if (key && (ref.y || key >= from)) return ref.weekday === undefined || weekdayOf(key) === ref.weekday ? key : null
  }
  return null
}

/** From one day to another. The end is found first, so a trip that is already under way keeps its start. */
function spanOf(a: DayRef, b: DayRef, today: string): [string, string] | null {
  let first: string | null
  let last: string | null
  if ('m' in a && 'm' in b && !a.y) {
    last = dayOn(b, today, today)
    const y = last ? parseDayKey(last).y : 0
    first = last && [y, y - 1].map((year) => dayOn({ ...a, y: year }, last!, today)).find((k) => k && k <= last!) || null
  } else {
    first = dayOn(a, today, today)
    last = first && dayOn(b, first, today)
  }
  // Nearly a year means the days were typed the wrong way round.
  return first && last && last > first && diffDays(first, last) < 300 ? [first, last] : null
}

function mondayOfWeek(n: number, today: string): string | null {
  const { y } = parseDayKey(today)
  for (const year of [y, y + 1]) {
    const monday = addDays(startOfWeek(`${year}-01-04`, 1), 7 * (n - 1))
    if (isoWeek(monday) === n && addDays(monday, 6) >= today) return monday
  }
  return null
}

// ---- Clock times ----------------------------------------------------------------

type DayPart = 'morning' | 'afternoon' | 'evening'
interface Clock {
  h: number
  min: number
  half?: 'a' | 'p'
  /** Could be either half of the day: "3" or "3:30", but not "03", "15" or "3pm". */
  loose: boolean
  bare: boolean
}

function readClock(text: string, afterKl: boolean): Clock | null {
  if (/^noon$/i.test(text)) return { h: 12, min: 0, loose: false, bare: false }
  if (/^mid/i.test(text)) return { h: 24, min: 0, loose: false, bare: false }
  const m = /^(\d{1,2})(?:[:.](\d{2}))?\s?(?:([ap])\.?m\.?)?$/i.exec(text) ?? (afterKl ? /^(\d{2})(\d{2})$/.exec(text) : null)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2] ?? 0)
  const half = m[3]?.toLowerCase() as Clock['half']
  if (h > (half ? 12 : 24) || min > 59 || (half && !h)) return null
  return { h, min, half, loose: !half && h > 0 && h <= 12 && m[1][0] !== '0', bare: !m[2] && !half }
}

/** Minutes from midnight. "kl 3" is read as the 24-hour clock it belongs to; "at 3" is an afternoon. */
function minutesOf(c: Clock, part: DayPart | undefined, afterKl: boolean): number {
  let h = c.h
  if (c.half) h = (h % 12) + (c.half === 'p' ? 12 : 0)
  else if (c.loose && part === 'evening') h += h < 5 ? 24 : 12
  else if (c.loose && part === 'afternoon') h = (h % 12) + 12
  else if (c.loose && c.bare && h < 7 && !part && !afterKl) h += 12
  return h * 60 + c.min
}

/** Start and end, or null when they make no sense together ("22:00-21:00", a score of 3-1). */
function hoursOf(from: Clock, to: Clock, part: DayPart | undefined, afterKl: boolean): [number, number] | null {
  // "2-4pm" is an afternoon, "11-1pm" is not.
  if (to.half && from.loose && from.h % 12 <= to.h % 12) from = { ...from, half: to.half }
  // "3-5" is an afternoon, "6-14" was written on a 24-hour clock.
  const afternoon = !part && !afterKl && from.loose && from.bare && from.h < 7 && to.loose && to.h > from.h && to.h < 12 ? 720 : 0
  let start = minutesOf(from, part, true) + afternoon
  let end = minutesOf(to, part, true) + afternoon
  const over = start >= 1440 ? 1440 : 0
  start -= over
  if (end >= over) end -= over
  if (end <= start) end += to.loose && start >= 360 && (start < 780 || from.half === 'p') && end + 720 > start ? 720 : 1440
  return end - start <= 16 * 60 ? [start + over, end + over] : null
}

// ---- The rules ------------------------------------------------------------------

/** What the rules have found so far. */
interface Facts {
  calendar?: string
  repeat?: QuickRepeat
  /** End of a repeat: a day, a number of times, or a length. */
  until?: DayRef
  times?: number
  lasts?: { n: number; unit: QuickRepeat['unit'] }
  date?: string
  last?: string
  weekdays?: number[]
  /** Monday of the week the weekdays are in. */
  week?: string
  part?: DayPart
  start?: number
  end?: number
}

interface Match {
  /** Capture groups; [0] is the whole phrase. */
  m: RegExpExecArray
  before: string
  after: string
  f: Facts
  today: string
  opts: QuickAddOptions
}

interface Rule {
  like: string
  re: RegExp
  when?(f: Facts): boolean
  /** Notes what the phrase means, or returns false to leave it in the title. */
  read(x: Match): boolean | void
}

/** A phrase standing on its own between spaces, with any punctuation that ends it. */
const phrase = (source: string) => new RegExp(`(?<!\\S)(?:${source})[.,;!?]*(?=\\s|$)`, 'giu')
const then = (source: string) => phrase(`(?<!(?<!\\S)(?:${NOT_THEN})\\s)(?:${source})`)

const noDay = (f: Facts) => !f.date && !f.weekdays && !f.week
const noTime = (f: Facts) => f.start === undefined && (!f.last || !!f.repeat)

/** Followed by a time, a date, a tag or nothing: what a doubtful word needs to count as a day. */
const atEdge = (after: string) => new RegExp(`^\\s*(?:$|[\\d#${MARK}]|(?:(?:${KL}|at|from|fra|until|til)\\s*\\d|(?:every|hver|${PART})(?!\\p{L})))`, 'iu').test(after)
const isCounted = (x: Match, first: number) => COUNTED.test(x.before) || (first < 8 && COUNTED_IF_LOW.test(x.before)) || COUNTS.test(x.after)

/** "2.1" after "section", and "3/4 of the report". */
function isNumbered(x: Match, date: string): boolean {
  const m = /^(\d{1,2})([./])\d{1,2}$/.exec(date)
  return !!m && (isCounted(x, Number(m[1])) || (m[2] === '/' && /^\s+(?:of|av)\s/i.test(x.after)))
}

/** "10.12" is a time when it follows "kl", leads into another time, or stands beside a day it does not fall on. */
function isClockAnyway(x: Match, text: string, day: string): boolean {
  if (!/^\d{1,2}\.\d{2}$/.test(text) || !readClock(text, false)) return false
  if (/(?:^|\s)(?:kl\.?|at|@)\s*$/i.test(x.before) || new RegExp(`^${TO}\\d`, 'iu').test(x.after)) return true
  for (const [word] of `${x.before} ${x.after}`.matchAll(phrase(`${WEEKDAY}|${SOON}`))) {
    const ref = readDay(word.replace(/[.,;!?]+$/, ''))
    if (!ref || DOUBTFUL_DAYS.test(word)) continue
    return 'ahead' in ref ? dayOn(ref, x.today, x.today) !== day : 'weekday' in ref && ref.weekday !== weekdayOf(day)
  }
  return false
}

const setSpan = (x: Match, a: DayRef | null, b: DayRef | null): boolean => {
  const span = a && b && spanOf(a, b, x.today)
  if (!span) return false
  ;[x.f.date, x.f.last] = span
  return true
}

const weekdaysIn = (text: string, names = WEEKDAYS) => [...new Set(text.split(/[\s,/&+]+/).map((w) => placeOf(names, w)).filter((d) => d >= 0))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))

const DAY_PART: Rule = {
  like: 'friday evening, om kvelden',
  re: phrase(`(?:(?<=${MARK}\\s)|(?:in the|this|om|på|i)\\s+)(${PART})`),
  read: ({ m, f }) => {
    f.part = kindOf(PARTS, m[1])
  }
}

const RULES: Rule[] = [
  {
    like: '#events',
    re: phrase('#([\\p{L}\\p{N}_-]+)'),
    read: ({ m, f, opts }) => {
      if (opts.calendars && !findCalendar(m[1], opts.calendars)) return false
      f.calendar = m[1]
    }
  },

  // ---- Repeats ----
  {
    like: 'every monday, hver mandag og onsdag, annenhver fredag',
    re: phrase(`(?:(?:on|på)\\s+)?(?:(${EVERY_OTHER})|${EVERY})\\s+(${listOf(WEEKDAY)})`),
    read: ({ m, f }) => {
      f.repeat = { unit: 'week', every: m[1] ? 2 : 1 }
      f.weekdays = weekdaysIn(m[2])
    }
  },
  {
    like: 'mondays, på mandager og onsdager',
    re: phrase(`(?:(?:on|på)\\s+)?(${listOf(`(?:${oneOf(PLURAL_DAYS)})`)})`),
    when: (f) => !f.repeat,
    read: ({ m, f }) => {
      f.repeat = { unit: 'week', every: 1 }
      f.weekdays = weekdaysIn(m[1], PLURAL_DAYS)
    }
  },
  {
    like: 'every weekday, hverdager',
    re: phrase(`(?:(?:on|på)\\s+)?(?:${EVERY}\\s+(?:weekday|hverdag|ukedag)|weekdays|hverdager|ukedager)`),
    when: (f) => !f.repeat,
    read: ({ f }) => {
      f.repeat = { unit: 'week', every: 1 }
      f.weekdays = [1, 2, 3, 4, 5]
    }
  },
  {
    like: 'every week, every other week, hver 14. dag, hver måned',
    re: phrase(`(?:(${EVERY_OTHER})|${EVERY}(?:\\s+(\\d{1,2})(?:nd|rd|th|\\.)?)?)\\s+(${UNIT})`),
    when: (f) => !f.repeat,
    read: ({ m, f }) => {
      if (m[2] === '0') return false
      f.repeat = { unit: kindOf(UNITS, m[3]), every: m[1] ? 2 : Number(m[2] ?? 1) }
    }
  },
  {
    like: 'every morning, hver kveld',
    re: phrase(`${EVERY}\\s+(${PART})`),
    when: (f) => !f.repeat,
    read: ({ m, f }) => {
      f.repeat = { unit: 'day', every: 1 }
      f.part = kindOf(PARTS, m[1])
    }
  },
  {
    like: 'daily 8:00, ukentlig',
    re: phrase(`(${ADVERBS.map(([, w]) => w).join('|')})`),
    when: (f) => !f.repeat,
    // "Daily Mail interview" is a name.
    read: ({ m, f, after }) => {
      if (!atEdge(after) && !new RegExp(`^\\s*${WEEKDAY}(?!\\p{L})`, 'iu').test(after)) return false
      f.repeat = { unit: kindOf(ADVERBS, m[1]), every: 1 }
    }
  },

  // ---- From one day to another ----
  {
    like: '27-30 dec, 27.-30.12, dec 27-30',
    re: phrase(`${ON}(?:(\\d{1,2})(\\.?)${TO}(\\d{1,2}(?:\\.?\\s+${MONTH}(?:\\s+20\\d{2})?|([./])\\d{1,2}(?:[./]\\d{2,4})?\\.?))|(${MONTH_FIRST})\\s+(\\d{1,2})${TO}(\\d{1,2}))`),
    read: (x) => {
      const { m } = x
      if (m[5]) return setSpan(x, readDay(`${m[6]} ${m[5]}`), readDay(`${m[7]} ${m[5]}`))
      // "10-12.30" is a time.
      if (m[4] === '.' && !m[2] && Number(m[1]) <= 24) return false
      const last = readDay(m[3])
      return setSpan(x, last && 'm' in last ? { m: last.m, d: Number(m[1]) } : null, last)
    }
  },
  {
    like: 'fredag 16:00 - søndag 14:00',
    re: phrase(`${ON}(${DAY})\\s+${KL}?(${CLOCK})${TO}(${DAY})\\s+${KL}?(${CLOCK})`),
    when: (f) => !f.repeat,
    read: (x) => {
      const [from, to] = [readClock(x.m[2], true), readClock(x.m[4], true)]
      if (!from || !to || !setSpan(x, readDay(x.m[1]), readDay(x.m[3]))) return false
      const { f } = x
      f.start = minutesOf(from, undefined, true)
      f.end = diffDays(f.date!, f.last!) * 1440 + minutesOf(to, undefined, true)
      delete f.last
    }
  },
  {
    like: '27.12-30.12, 27 dec to 3 jan, fri-sun, fredag til søndag',
    re: phrase(`${ON}(${DAY})${TO}(${DAY})`),
    read: (x) => {
      // "Sections 2.1-2.4" are not days.
      if (isNumbered(x, x.m[1])) return false
      const [a, b] = [readDay(x.m[1]), readDay(x.m[2])]
      const span = a && b && spanOf(a, b, x.today)
      if (!span || (isClockAnyway(x, x.m[1], span[0]) && readClock(x.m[2], false))) return false
      return setSpan(x, a, b)
    }
  },
  {
    like: 'until 1 may, til 1. mai (a repeat may end with "til"; alone it could mean "due")',
    re: phrase(`(until|till|through|t\\.?o\\.?m\\.?|til og med|til|to)\\s+(${DAY})`),
    when: (f) => !f.last,
    read: (x) => {
      const { f, today, opts } = x
      const end = readDay(x.m[2])
      if (!end) return false
      if (f.repeat) f.until = end
      else if (/^(til|to)$/i.test(x.m[1])) return false
      else return setSpan(x, { ahead: diffDays(today, opts.day ?? today) }, end)
    }
  },
  {
    like: 'for 6 weeks, i 6 uker',
    re: phrase(`(?:for|i)\\s+(${NUMBER})\\s+(${UNIT})`),
    when: (f) => !!f.repeat && !f.until && !f.last,
    read: ({ m, f }) => {
      f.lasts = { n: numberOf(m[1]), unit: kindOf(UNITS, m[2]) }
    }
  },
  {
    like: '6 times, 6 ganger',
    re: phrase(`(${NUMBER})\\s+(?:times|ganger)`),
    when: (f) => !!f.repeat && !f.until && !f.last && !f.lasts,
    read: ({ m, f }) => {
      f.times = numberOf(m[1])
    }
  },
  {
    like: 'this weekend, i helgen, neste helg',
    re: then('(?:(?:in|on)\\s+)?(?:this|the)\\s+weekend|i\\s+hel(?:gen|ga)|(next\\s+weekend|neste\\s+helg)'),
    when: noDay,
    read: ({ m, f, today }) => {
      const sunday = addDays(dayOn({ weekday: 0 }, today, today)!, m[1] ? 7 : 0)
      f.last = sunday
      f.date = addDays(sunday, -1) < today ? today : addDays(sunday, -1)
      if (f.date === f.last) delete f.last
    }
  },

  // ---- One day ----
  {
    like: '25.12, 25 dec, 25. desember 2026, december 25th, 2026-12-25',
    re: then(`${ON}(${DATE})`),
    when: noDay,
    read: (x) => {
      const ref = readDay(x.m[1])
      const day = ref && dayOn(ref, x.today, x.today)
      if (!day || isNumbered(x, x.m[1]) || isClockAnyway(x, x.m[1], day)) return false
      x.f.date = day
    }
  },
  {
    like: 'today, i morgen, tonight, i kveld',
    re: then(`${ON}(${SOON})`),
    read: ({ m, f, today }) => {
      const day = dayOn(readDay(m[1])!, today, today)!
      if (f.date && f.date !== day) return false
      f.date = day
      if (/night|kveld/i.test(m[1])) f.part = 'evening'
    }
  },
  {
    like: 'in 3 days, om to uker, in a month',
    re: phrase(`(?:in|om)\\s+(${NUMBER})\\s+(${UNIT})`),
    when: noDay,
    read: ({ m, f, today }) => {
      const n = numberOf(m[1])
      const unit = kindOf(UNITS, m[2])
      f.date = unit === 'day' ? addDays(today, n) : unit === 'week' ? addDays(today, 7 * n) : addMonths(today, unit === 'month' ? n : 12 * n)
    }
  },
  {
    like: 'monday week 3, uke 3 mandag',
    re: phrase(`(?:i\\s+)?(?:(?<=(?<!\\S)${WEEKDAY}\\s+(?:i\\s+)?)(?:week|uke)\\s+(\\d{1,2})|(?:week|uke)\\s+(\\d{1,2})(?=\\s+${WEEKDAY}(?!\\p{L})))`),
    when: noDay,
    read: ({ m, f, today }) => {
      const monday = mondayOfWeek(Number(m[1] ?? m[2]), today)
      if (!monday) return false
      f.week = monday
    }
  },
  {
    like: 'next week, neste uke',
    re: then('(?:next\\s+week|(?:i\\s+)?neste\\s+uke)'),
    when: noDay,
    read: ({ f, today }) => {
      f.week = addDays(startOfWeek(today, 1), 7)
    }
  },
  {
    like: 'the 25th, den 25., friday 25th',
    re: then(`(?:(?:on\\s+)?(?:the|den)\\s+|(?<=(?<!\\S)${WEEKDAY}\\s+))(\\d{1,2})(?:st|nd|rd|th|\\.)`),
    when: noDay,
    read: ({ m, f, today, after }) => {
      if (!atEdge(after)) return false
      for (let i = 0; i < 12 && !f.date; i++) {
        const { y, m: month } = parseDayKey(addMonths(`${today.slice(0, 8)}01`, i))
        const key = realDay(y, month, Number(m[1]))
        if (key && key >= today) f.date = key
      }
      return !!f.date
    }
  },
  {
    like: 'friday, på fredag, next friday, mandag og onsdag',
    re: then(`(?:(next|neste)\\s+|(${ON}))(${listOf(WEEKDAY)})`),
    when: (f) => !f.weekdays,
    read: ({ m, f, today, before, after }) => {
      const days = weekdaysIn(m[3])
      const [first, second] = m[3].split(/\s+/)
      if (/^(man|tor)$/i.test(first) && first !== first.toLowerCase()) return false
      if (DOUBTFUL_DAYS.test(first)) {
        if (/(?:^|\s)(?:with|med|and|og|hos)\s*$/i.test(before)) return false
        if (!m[1] && !m[2] && (second ? !/^(and|og)$/i.test(second) : !atEdge(after))) return false
      }
      // Beside a date the weekday has nothing to add. If the two disagree it stays, for the reader to see.
      if (f.date) return !f.last && days.length === 1 && weekdayOf(f.date) === days[0]
      f.weekdays = days
      // "Next friday" is the one in next week, on any day of this week.
      if (m[1]) f.week = addDays(startOfWeek(today, 1), 7)
    }
  },

  // ---- Clock times ----
  DAY_PART,
  {
    like: '14-16, 2-4pm, kl 10.15-12.00, fra 10 til 12, mellom 10 og 12, 22-02',
    re: phrase(`((?:(?:at|from|fra|between|mellom|@)\\s+)*)(${KL}?)(${CLOCK})(${TO}|\\s+(?:and|og)\\s+)${KL}?(${CLOCK})`),
    when: (f) => f.start === undefined,
    read: (x) => {
      const { m, f } = x
      const [from, to] = [readClock(m[3], !!m[2]), readClock(m[5], !!m[2])]
      if (!from || !to || (/and|og/i.test(m[4]) && !/between|mellom/i.test(m[1])) || m[3] === '0') return false
      if (!m[2] && !m[3].includes(':') && !to.half && isCounted(x, from.h)) return false
      const hours = hoursOf(from, to, f.part, !!m[2])
      if (!hours) return false
      ;[f.start, f.end] = hours
      // "Mon-fri 8-16" is those hours on each day, not one block from Monday to Friday.
      if (f.last && !f.repeat) f.repeat = { unit: 'day', every: 1 }
    }
  },
  {
    like: 'at 14, kl 9.30, kl 1800, 18:00, 6pm, at noon',
    re: then(`((?:(?:at|from|fra|by|innen|@)\\s*)*${KL}?)(${CLOCK})`),
    when: noTime,
    read: (x) => {
      const { m, f } = x
      const kl = /k/i.test(m[1])
      const c = readClock(m[2], kl)
      // "Middag" is also a dinner, and "Midnight run" a name.
      const word = (/^noon/i.test(m[2]) && (x.before.trim() || !x.after.trim())) || (/^midnight/i.test(m[2]) && !x.after.trim())
      if (!c || (!m[1] && (c.bare || (/^[nm]/i.test(m[2]) && !word)))) return false
      if (new RegExp(`^${TO}\\d`, 'iu').test(x.after) || (!m[2].includes(':') && !kl && !c.half && isCounted(x, m[1] ? 24 : c.h))) return false
      f.start = minutesOf(c, f.part, kl)
    }
  },
  {
    like: 'friday 18, i morgen 9, friday 25 (as the last thing)',
    re: phrase(`(?<=${MARK}\\s)(\\d{1,2})(?=[\\s${MARK}]*$)`),
    when: noTime,
    read: ({ m, f, today }) => {
      const n = Number(m[1])
      const day = f.date ?? (f.weekdays && !f.repeat ? dayOn({ weekday: f.weekdays[0] }, today, today)! : undefined)
      const isDate = !!day && parseDayKey(day).d === n
      if (n > 24) return isDate
      // "Monday 18" on a Monday the 18th could be either.
      if (isDate || (n < 7 && !f.part)) return false
      f.start = minutesOf(readClock(m[1], false)!, f.part, false)
    }
  },
  {
    like: 'in 2 hours, om 30 min',
    re: phrase(`(?:in|om)\\s+(${NUMBER}|\\d+[.,]\\d+)\\s*(?:(hours?|hrs?|h|timer?|t)|minutes|minutter|mins?)`),
    when: (f) => noTime(f) && noDay(f) && !f.repeat,
    read: ({ m, f, today, opts }) => {
      if (opts.now === undefined) return false
      const at = Math.ceil((opts.now + numberOf(m[1]) * (m[2] ? 60 : 1)) / 5) * 5
      f.date = addDays(today, Math.floor(at / 1440))
      f.start = at % 1440
    }
  },
  {
    like: 'for 45min, 2h, 1,5 timer, 1h 30m',
    re: phrase(`(?<!(?<!\\S)(?:in|om)\\s)(?:(?:for|i)\\s+)?(?:(${NUMBER}|\\d+[.,]\\d+)(?:\\s*(?:hours?|hrs?|h|timer|time)|(?<=\\d)t)(?:\\s*(\\d{1,2})\\s*(?:minutes|minutter|mins?|m))?|(\\d{1,3})\\s*(?:minutes|minutter|mins?))`),
    // Without a start the length has nowhere to go, so it stays in the title.
    when: (f) => f.start !== undefined && f.end === undefined,
    read: ({ m, f }) => {
      const minutes = Math.round((m[1] ? numberOf(m[1]) * 60 : 0) + Number(m[2] ?? m[3] ?? 0))
      if (minutes < 1 || minutes > 1440) return false
      f.end = f.start! + minutes
    }
  },
  {
    like: 'for 3 days, i 3 dager',
    re: phrase(`(?:for|i)\\s+(${NUMBER})\\s+(?:days|dager)`),
    when: (f) => f.start === undefined && !f.last && !f.repeat && (f.weekdays?.length ?? 1) === 1,
    read: ({ m, f, today, opts }) => {
      const n = numberOf(m[1])
      if (n < 2) return false
      f.date ??= f.weekdays ? weekdayDates(f, today)[0] : (f.week ?? opts.day ?? today)
      f.last = addDays(f.date, n - 1)
      delete f.weekdays
    }
  }
]

// ---- Putting it together ------------------------------------------------------------

/** How long a repeat goes on when the text does not say. */
const RUN: Record<QuickRepeat['unit'], { n: number; unit: QuickRepeat['unit'] }> = {
  day: { n: 4, unit: 'week' },
  week: { n: 12, unit: 'week' },
  month: { n: 12, unit: 'month' },
  year: { n: 5, unit: 'year' }
}
const MOST = 366

const step = (day: string, unit: QuickRepeat['unit'], n: number) => (unit === 'day' ? addDays(day, n) : unit === 'week' ? addDays(day, 7 * n) : addMonths(day, unit === 'month' ? n : 12 * n))

function weekdayDates(f: Facts, from: string): string[] {
  return f.weekdays!.map((d) => (f.week ? addDays(f.week, (d + 6) % 7) : dayOn({ weekday: d }, from, from)!)).sort()
}

function repeatDates(f: Facts, repeat: QuickRepeat, from: string, today: string): string[] {
  const { unit, every } = repeat
  const all: string[] = []
  // Far enough for any end; the filter below cuts it.
  if (unit === 'week') {
    const monday = startOfWeek(from, 1)
    // The first week that has one of the days left in it is week 1, so "every other friday" starts this Friday.
    const skip = repeat.weekdays!.some((d) => addDays(monday, (d + 6) % 7) >= from) ? 0 : 1
    for (let i = 0; i < MOST; i++) for (const d of repeat.weekdays!) all.push(addDays(monday, 7 * (skip + i * every) + ((d + 6) % 7)))
  } else for (let i = 0; i < MOST; i++) all.push(step(from, unit, i * every))
  const days = all.filter((d) => d >= from)
  if (f.times) return days.slice(0, Math.min(Math.max(f.times, 1), MOST))
  const run = f.lasts ?? { ...RUN[unit], n: RUN[unit].n * every }
  const until = f.last ?? (f.until && dayOn(f.until, days[0], today)) ?? addDays(step(days[0], run.unit, run.n), -1)
  const kept = days.filter((d) => d <= until).slice(0, MOST)
  return kept.length ? kept : days.slice(0, 1)
}

function scan(input: string, rules: Rule[], today: string, opts: QuickAddOptions): { text: string; f: Facts } {
  let text = input
  const f: Facts = {}
  for (const rule of rules) {
    if (rule.when && !rule.when(f)) continue
    rule.re.lastIndex = 0
    let m: RegExpExecArray | null
    // Try every match until one is accepted ("3 exercise" is not a date, "25 nov" is).
    while ((m = rule.re.exec(text))) {
      const before = text.slice(0, m.index)
      const after = text.slice(m.index + m[0].length)
      const noted = { ...f }
      if (rule.read({ m, before, after, f: noted, today, opts }) !== false) {
        Object.assign(f, noted)
        for (const k of Object.keys(f) as (keyof Facts)[]) if (!(k in noted)) delete f[k]
        text = `${before}${MARK}${after}`
        break
      }
      rule.re.lastIndex = m.index + 1
    }
  }
  return { text, f }
}

/** A length nobody typed does not run into the next day, so a hand-in at 23:59 stays on its own. */
const endOfDefault = (start: number, minutes: number) => Math.min(start + minutes, start < 1440 ? 1440 : 2880)

const tidy = (text: string) => text.replace(new RegExp(`(?:[\\s,;:–—-]*${MARK})+[\\s,;:–—-]*`, 'g'), ' ').trim()

/** The day in "tomorrow" or "next friday", when the text is nothing but that day. */
export function spokenDay(input: string, today: string): string | null {
  const none = '1900-01-01'
  const read = parseQuickAdd(input, today, 60, { day: none, calendars: [] })
  return read?.allDay && read.date !== none && !read.dates && !read.lastDate && read.title === input.replace(/\s+/g, ' ').trim() ? read.date : null
}

export function parseQuickAdd(input: string, today: string, defaultMinutes = 60, opts: QuickAddOptions = {}): QuickAddResult | null {
  const clean = input.replaceAll(MARK, '').replace(/\s+/g, ' ').trim()
  let { text, f } = scan(clean, RULES, today, opts)
  // "Dinner friday evening" gives no time, so "evening" is worth keeping.
  if (f.part && f.start === undefined) ({ text, f } = scan(clean, RULES.filter((r) => r !== DAY_PART), today, opts))
  // A title made of nothing but a date still says what was typed: "17. mai".
  const title = tidy(text) || clean.replace(/(^|\s)#\S+/g, '').trim()
  if (!title) return null

  let start = f.start
  let end = start === undefined ? undefined : (f.end ?? endOfDefault(start, defaultMinutes))
  let later = 0
  if (start !== undefined && start >= 1440) {
    later = 1
    start -= 1440
    end! -= 1440
  }
  const isOver = (day: string) => day === today && end !== undefined && opts.now !== undefined && end <= opts.now

  let dates: string[]
  let repeat = f.repeat
  if (repeat) {
    let from = f.date ?? f.week ?? opts.day ?? today
    if (f.weekdays && repeat.unit !== 'week') from = weekdayDates(f, from)[0]
    if (isOver(from)) from = addDays(from, 1)
    if (repeat.unit === 'week') repeat = { ...repeat, weekdays: f.weekdays ?? [weekdayOf(from)] }
    dates = repeatDates(f, repeat, from, today)
  } else if (f.weekdays) dates = weekdayDates(f, today).map((d) => (isOver(d) ? addDays(d, 7) : d)).sort()
  else dates = [f.date ?? f.week ?? opts.day ?? today]
  dates = dates.map((d) => addDays(d, later))

  const result: QuickAddResult = { title, date: dates[0], allDay: start === undefined }
  if (start !== undefined) {
    result.startMin = start
    result.endMin = end
  }
  if (f.last && !repeat) result.lastDate = f.last
  if (dates.length > 1) {
    result.dates = dates
    if (repeat) result.repeat = repeat
  }
  if (f.calendar) result.calendarHint = f.calendar
  return result
}

/** The calendar a '#hint' means: "#studyplan" and "#study" both find "Study plan". */
export function findCalendar<C extends { name: string }>(hint: string, calendars: C[]): C | undefined {
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const want = plain(hint)
  if (!want) return undefined
  return calendars.find((c) => plain(c.name) === want) ?? calendars.find((c) => plain(c.name).startsWith(want))
}

/** The events to save. Several share a series, like the copies "Repeat" makes. */
export function eventsFrom(p: QuickAddResult, calendarId: string, tz: string): LocalEvent[] {
  const days = p.dates ?? [p.date]
  const seriesId = days.length > 1 ? newId() : undefined
  return days.map((day) => {
    const base = { id: newId(), calendarId, title: p.title, ...(seriesId ? { seriesId } : {}) }
    if (p.allDay) return { ...base, start: 0, end: 0, allDay: true, date: day, endDate: addDays(p.lastDate ?? day, 1) }
    const start = atTime(day, p.startMin!, tz)
    const end = atTime(day, p.endMin!, tz)
    // A start inside the hour the clocks skip lands after it, which can be past the end.
    return { ...base, start, end: end > start ? end : start + (p.endMin! - p.startMin!) * MIN }
  })
}
