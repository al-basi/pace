// Which of the courses in Canvas are the ones the user takes now. Canvas also
// lists old ones: many schools never close a course or give it dates.
//
// The answer is worked out from the snapshot and the user's own choices each
// time and never stored, so a new semester needs nothing from the user.

import { classOf, type CanvasCourse, type CanvasSnapshot } from './canvas'
import { buildOccurrences } from './occurrences'
import { findCourseCodes, hasWord } from './subjects'
import { DAY } from './time'
import type { Doc, Feeds, Subject } from './types'

export type CourseChoice = 'show' | 'hide'

export interface CourseState {
  show: boolean
  /** At most four words: "Ended in June". */
  why: string
  /** What Pace would do without the user's choice. */
  auto: boolean
}

export interface PickInput {
  courses: CanvasCourse[]
  classes: Pick<Subject, 'code' | 'archived'>[]
  choices: Record<string, CourseChoice>
  handIns: { course: string; dueAt: number }[]
  /** The newest announcement of each course, when there is one. */
  lastPost: Record<string, number>
  now: number
}

const DUE_SOON = 60 * DAY
const POSTED_LATELY = 45 * DAY
/** Two rooms with the same code this far apart are two rounds of one course. */
const NEXT_ROUND = 130 * DAY
/** Longer than this, a period only means "open", like a term from 2015 to 2035. */
const ONE_YEAR = 400 * DAY

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const yearOf = (t: number) => new Date(t).getUTCFullYear()
/** "June", or "2024" when the month alone would mislead. */
const when = (t: number, now: number) => (Math.abs(now - t) < 330 * DAY ? MONTHS[new Date(t).getUTCMonth()] : `${yearOf(t)}`)

type Verdict = Omit<CourseState, 'auto'>
const show = (why: string): Verdict => ({ show: true, why })
const hide = (why: string): Verdict => ({ show: false, why })

// ---- When a course runs ---------------------------------------------------------

interface Span {
  from: number
  to: number
  label: string
}

// Exams and grades of the autumn come in January, and July belongs to nobody, so spring keeps it.
const autumn = (y: number): Span => ({ from: Date.UTC(y, 7, 1), to: Date.UTC(y + 1, 0, 16), label: `Autumn ${y}` })
const spring = (y: number): Span => ({ from: Date.UTC(y, 0, 1), to: Date.UTC(y, 7, 1), label: `Spring ${y}` })
const summer = (y: number): Span => ({ from: Date.UTC(y, 5, 1), to: Date.UTC(y, 8, 1), label: `Summer ${y}` })

const WORD = 'høst|höst|host|haust|autumn|fall|vår|var|spring|winter|sommer|sommar|summer'
// "2026 HØST", "26H", "Fall 2026", "H26", "HT26". Never "V1", and never a part of a longer word or number.
const SEMESTER = new RegExp(`(?<![\\p{L}\\p{N}])(?:(20\\d\\d|\\d\\d)(?:[\\s_-]*(${WORD})|-?(ht|vt|h|v))|(?:(${WORD})[\\s_-]*|(ht|vt|h|v)-?)(20\\d\\d|\\d\\d))(?![\\p{L}\\p{N}])`, 'giu')
const SCHOOL_YEAR = /(?<!\d)(20\d\d)\s*[/–-]\s*(?:20)?(\d\d)(?!\d)/g
const YEAR = /(?<![\p{L}\p{N}])20\d\d(?![\p{L}\p{N}])/gu

function writtenSemester(text: string, now: number): Span | null {
  const found: Span[] = []
  for (const m of text.matchAll(SEMESTER)) {
    const year = Number((m[1] ?? m[6]).slice(-2)) + 2000
    // "V12" is a group, not the spring of 2012.
    if (year < yearOf(now) - 8 || year > yearOf(now) + 2) continue
    const word = (m[2] ?? m[3] ?? m[4] ?? m[5]).toLowerCase()
    found.push(/^(v|spring|winter)/.test(word) ? spring(year) : /^(som|sum)/.test(word) ? summer(year) : autumn(year))
  }
  for (const m of text.matchAll(SCHOOL_YEAR)) {
    const year = Number(m[1])
    if ((year + 1) % 100 === Number(m[2])) found.push({ from: autumn(year).from, to: spring(year + 1).to, label: `${year}/${m[2]}` })
  }
  if (!found.length) {
    const years = [...text.matchAll(YEAR)].map((m) => Number(m[0]))
    if (years.length) found.push({ from: Date.UTC(Math.min(...years), 0), to: autumn(Math.max(...years)).to, label: `${Math.max(...years)}` })
  }
  if (!found.length) return null
  // "H26/V27" runs from the first to the last.
  const last = found.reduce((a, b) => (b.to > a.to ? b : a))
  return { ...last, from: Math.min(...found.map((s) => s.from)) }
}

const startOf = (c: CanvasCourse) => c.startAt ?? c.term?.startAt

/** Dates that say something. An end years ahead means that nobody has closed the course. */
function dated(c: CanvasCourse, now: number): Span | null {
  const start = startOf(c)
  const end = c.endAt ?? c.term?.endAt
  // A course cannot end before it was made: that date was copied along from an older one.
  if (end !== undefined && end >= (c.createdAt ?? 0)) {
    if (end <= now) return { from: start ?? 0, to: end, label: `Ended in ${when(end, now)}` }
    if (start !== undefined && end - start < ONE_YEAR) return { from: start, to: end, label: `Ends in ${when(end, now)}` }
  }
  return start !== undefined && start > now ? { from: start, to: start + ONE_YEAR / 2, label: '' } : null
}

function periodOf(c: CanvasCourse, now: number): Span | null {
  // "Kull H24" is everyone who began then. Their page lives for years.
  const own = /kull(et)?\b|\bcohort\b/i.test(c.name) ? '' : `${c.code} | ${c.name}`
  const written = writtenSemester(`${own} | ${c.term?.name ?? ''}`.normalize('NFC'), now)
  const dates = dated(c, now)
  if (!written) return dates
  // What people wrote beats dates, which follow along when a course is copied. But a copy can also
  // keep last year's name, and dates that begin well after that are its own.
  return written.to <= now && dates && dates.from > written.from + 100 * DAY ? dates : written
}

/** When this room was made or last given a start. */
const born = (c: CanvasCourse) => (c.createdAt === undefined && c.startAt === undefined ? undefined : Math.max(c.createdAt ?? 0, c.startAt ?? 0))

/** Rooms are made shortly before they are used, so one from May is for the autumn. */
function bornFor(t: number): Span {
  const [year, month] = [yearOf(t), new Date(t).getUTCMonth()]
  return month >= 3 && month <= 8 ? autumn(year) : spring(month > 8 ? year + 1 : year)
}

// ---- The choice -------------------------------------------------------------------

/** The first line in `judge` that has an answer decides. */
export function pickCourses({ courses, classes, choices, handIns, lastPost, now }: PickInput): Record<string, CourseState> {
  const posted = (c: CanvasCourse) => lastPost[c.id] !== undefined && lastPost[c.id] > now - POSTED_LATELY
  const periods = new Map(courses.map((c) => [c.id, periodOf(c, now)]))
  const roundOf = (c: CanvasCourse) => periods.get(c.id)?.from || born(c) || startOf(c)
  const codeOf = (c: CanvasCourse) => findCourseCodes(`${c.code} ${c.name}`)[0] ?? c.code
  const hasNewer = (c: CanvasCourse) => {
    const mine = roundOf(c)
    return mine !== undefined && courses.some((x) => !x.concluded && codeOf(x) === codeOf(c) && (roundOf(x) ?? 0) > mine + NEXT_ROUND && roundOf(x)! <= now)
  }

  /** What Canvas or the name says. null = nothing certain. */
  const certain = new Map(
    courses.map((c): [string, Verdict | null] => {
      const p = periods.get(c.id)
      if (c.concluded) return [c.id, hide(p && p.to <= now ? p.label : 'Closed in Canvas')]
      if (!p) return [c.id, null]
      if (p.to <= now) {
        // Autumn into spring: the lectures go on, and no new round has begun.
        const goesOn = (c.lastLecture ?? 0) > now && now < p.to + 181 * DAY && !hasNewer(c)
        return [c.id, goesOn ? show('In your calendar') : hide(p.label)]
      }
      if (p.from > now) return [c.id, posted(c) ? show('Already posting') : hide(`Starts in ${when(p.from, now)}`)]
      return [c.id, show(p.label)]
    })
  )

  // Without stars of the user's own, Canvas picks some courses itself, old ones too. Then they say nothing.
  const starred = courses.filter((c) => c.favorite)
  const starsAreChosen = starred.length < courses.length && !starred.some((c) => certain.get(c.id)?.show === false)

  const judge = (c: CanvasCourse): Verdict => {
    // A deadline is never hidden, whatever the dates say.
    const due = handIns.filter((h) => h.course === c.id)
    if (due.some((h) => h.dueAt >= now && h.dueAt < now + DUE_SOON)) return show('Hand-in due soon')
    const sure = certain.get(c.id)
    if (sure) return sure

    // From here on nobody has said when the course runs, so we look for life.
    if (hasNewer(c)) return hide('Newer one exists')
    const opened = born(c)
    if (opened !== undefined && bornFor(opened).to > now) return show(`Opened in ${when(opened, now)}`)
    if (c.lastLecture !== undefined) return show('In your calendar')
    const mine = classes.filter((s) => hasWord(`${c.code} ${c.name}`, s.code))
    if (mine.length && mine.every((s) => s.archived)) return hide('Class is archived')
    if (posted(c)) return show('Posted lately')
    if (due.length) return show('Has hand-ins')
    if (opened === undefined) return show('No dates in Canvas')
    if (c.favorite && starsAreChosen) return show('Starred in Canvas')
    return hide(`Opened in ${when(opened, now)}`)
  }

  return Object.fromEntries(
    courses.map((c) => {
      const auto = judge(c)
      const choice = choices[c.id]
      return [c.id, { ...(choice ? { show: choice === 'show', why: choice === 'show' ? 'You chose this' : 'You hid this' } : auto), auto: auto.show }]
    })
  )
}

// ---- Asked by the rest of Pace ------------------------------------------------------

type Choices = Pick<Doc, 'subjects' | 'canvas'>

const pickFrom = (s: CanvasSnapshot, doc: Choices, lastPost: Record<string, number>) => pickCourses({ courses: s.courses, classes: doc.subjects, choices: doc.canvas.shown, handIns: s.handIns, lastPost, now: s.fetchedAt })

const answers = new WeakMap<CanvasSnapshot, { subjects: Subject[]; shown: object; states: Record<string, CourseState> }>()

/** Every course by its id: shown or not, and why. As of when Canvas was last asked. */
export function courseStates(snapshot: CanvasSnapshot, doc: Choices): Record<string, CourseState> {
  const known = answers.get(snapshot)
  if (known && known.subjects === doc.subjects && known.shown === doc.canvas.shown) return known.states
  const lastPost: Record<string, number> = {}
  for (const a of snapshot.announcements) lastPost[a.course] = Math.max(lastPost[a.course] ?? 0, a.postedAt)
  const states = pickFrom(snapshot, doc, lastPost)
  answers.set(snapshot, { subjects: doc.subjects, shown: doc.canvas.shown, states })
  return states
}

/** Whether something from Canvas belongs to a course that is shown. */
export function isShown(snapshot: CanvasSnapshot, doc: Choices): (x: { course: string }) => boolean {
  const states = courseStates(snapshot, doc)
  return (x) => !!states[x.course]?.show
}

/** The courses where an announcement could change something: all but those that are over or hidden by the user. */
export function worthAsking(snapshot: CanvasSnapshot, doc: Choices): CanvasCourse[] {
  const states = pickFrom(snapshot, doc, Object.fromEntries(snapshot.courses.map((c) => [c.id, snapshot.fetchedAt])))
  return snapshot.courses.filter((c) => states[c.id].show)
}

/** Adds when each course is last taught, by the calendar from a month back to four months ahead. */
export function withLectures(courses: CanvasCourse[], doc: Doc, feeds: Feeds, now: number): CanvasCourse[] {
  const last = new Map<string, number>()
  for (const o of buildOccurrences(doc, feeds, { from: now - 30 * DAY, to: now + 120 * DAY, includeHidden: true })) {
    if (o.subjectId && !o.allDay && (o.source === 'feed' || o.category === 'lecture')) last.set(o.subjectId, o.start)
  }
  return courses.map((c) => {
    const lastLecture = last.get(classOf(c, doc)?.id ?? '')
    return lastLecture === undefined ? c : { ...c, lastLecture }
  })
}
