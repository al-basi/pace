// Which of the courses in Canvas are the ones the user takes now. Canvas also
// lists old ones: many schools never close a course or give it dates.
//
// The answer is worked out from the snapshot and the user's own choices each
// time and never stored, so a new semester needs nothing from the user.

import { classOf, courseCode, isCodeOf, type CanvasCourse, type CanvasSnapshot } from './canvas'
import { buildOccurrences } from './occurrences'
import { readSemester, schoolOf, semesterFor, type School, type Semester } from './semesters'
import { DAY } from './time'
import type { Doc, Feeds, Subject } from './types'

export type CourseChoice = 'show' | 'hide'

export interface CourseState {
  show: boolean
  /** At most four words: "Ended in June". */
  why: string
  /** What Pace would do without the user's choice. */
  auto: boolean
  /** It has ended, also when it is still shown for a while or because the user wants to see it. */
  over: boolean
}

export interface PickInput {
  courses: CanvasCourse[]
  classes: Pick<Subject, 'code' | 'archived'>[]
  choices: Record<string, CourseChoice>
  handIns: { course: string; dueAt: number }[]
  /** The newest announcement of each course, when there is one. */
  lastPost: Record<string, number>
  /** Of the user, which tells the seasons apart. */
  timezone: string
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

type Verdict = Pick<CourseState, 'show' | 'why'>
const show = (why: string): Verdict => ({ show: true, why })
const hide = (why: string): Verdict => ({ show: false, why })

// ---- When a course runs ---------------------------------------------------------

const startOf = (c: CanvasCourse) => c.startAt ?? c.term?.startAt

/** Dates that say something. An end years ahead means that nobody has closed the course. */
function dated(c: CanvasCourse, now: number): Semester | null {
  const start = startOf(c)
  const end = c.endAt ?? c.term?.endAt
  // A course cannot end before it was made: that date was copied along from an older one.
  if (end !== undefined && end >= (c.createdAt ?? 0)) {
    if (end <= now) return { from: start ?? 0, to: end, label: `Ended in ${when(end, now)}` }
    if (start !== undefined && end - start < ONE_YEAR) return { from: start, to: end, label: `Ends in ${when(end, now)}` }
  }
  return start !== undefined && start > now ? { from: start, to: start + ONE_YEAR / 2, label: '' } : null
}

const own = (c: CanvasCourse) => `${c.code} | ${c.name}`.normalize('NFC')

function periodOf(c: CanvasCourse, now: number, school: School): Semester | null {
  // "Kull H24" is everyone who began then. Their page lives for years.
  const name = /\bkull(et)?\b|\bcohort\b|\bclass of\b/i.test(c.name) ? '' : own(c)
  const written = readSemester(`${name} | ${c.term?.name ?? ''}`.normalize('NFC'), now, school)
  const dates = dated(c, now)
  if (!written || (written.order !== undefined && dates)) return dates
  // What people wrote beats dates, which follow along when a course is copied. But a copy can also
  // keep last year's name, and dates that begin well after that are its own.
  return written.to <= now && dates && dates.from > written.from + 100 * DAY ? dates : written
}

/** When this room was made or last given a start. */
const born = (c: CanvasCourse) => (c.createdAt === undefined && c.startAt === undefined ? undefined : Math.max(c.createdAt ?? 0, c.startAt ?? 0))

// ---- The choice -------------------------------------------------------------------

/** Courses of one term, for the names Pace cannot place in the year by itself. */
interface Term {
  kind: 'numbered' | 'named'
  /** Later terms have a higher one. */
  order: number
  /** Something is due around now. */
  running: boolean
  /** Something is due or taught later on. */
  ahead: boolean
  alive: boolean
  /** Its courses were made long enough ago. */
  begun: boolean
}

/** The first line in `judge` that has an answer decides. */
export function pickCourses({ courses, classes, choices, handIns, lastPost, timezone, now }: PickInput): Record<string, CourseState> {
  const posted = (c: CanvasCourse) => lastPost[c.id] !== undefined && lastPost[c.id] > now - POSTED_LATELY
  const school = schoolOf(courses.flatMap((c) => [own(c), c.term?.name ?? '']), timezone)
  const periods = new Map(courses.map((c) => [c.id, periodOf(c, now, school)]))
  const roundOf = (c: CanvasCourse) => periods.get(c.id)?.from || born(c) || startOf(c)
  const codeOf = (c: CanvasCourse) => courseCode(c).replace(/[\s_-]/g, '')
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
      // "Semester 2 2026": some time in that year.
      return [c.id, p.order === undefined ? show(p.label) : null]
    })
  )

  const terms = new Map<string, Term>()
  const termKey = (c: CanvasCourse) => (periods.get(c.id)?.order !== undefined ? `${periods.get(c.id)!.order}` : c.term?.name ? `name ${c.term.name}` : '')
  for (const key of new Set(courses.map(termKey))) {
    const mine = courses.filter((c) => termKey(c) === key)
    const made = mine.flatMap((c) => born(c) ?? [])
    const numbered = periods.get(mine[0].id)?.order
    // A "Default term" with courses from many years says nothing.
    if (!key || (numbered === undefined && (!made.length || Math.max(...made) - Math.min(...made) > 200 * DAY))) continue
    const due = handIns.filter((h) => mine.some((c) => c.id === h.course))
    const ahead = due.some((h) => h.dueAt > now) || mine.some((c) => (c.lastLecture ?? 0) > now)
    terms.set(key, { kind: numbered === undefined ? 'named' : 'numbered', order: numbered ?? Math.min(...made), running: due.some((h) => Math.abs(h.dueAt - now) < 30 * DAY), ahead, alive: ahead || due.length > 0 || mine.some(posted), begun: made.length > 0 && Math.min(...made) + 75 * DAY < now })
  }
  /** Compared with the other terms that are in use. */
  const byTerm = (c: CanvasCourse): Verdict | null => {
    const term = terms.get(termKey(c))
    if (!term) return null
    // Terms with a name are put in order by when their courses were made, which is not exact.
    const gap = term.kind === 'named' ? 60 * DAY : 0
    const others = [...terms.values()].filter((x) => x.kind === term.kind && x !== term)
    if (!term.ahead && others.some((x) => (x.running || (x.begun && !term.alive)) && x.order > term.order + gap)) return hide('Newer term has begun')
    if (!term.alive && others.some((x) => x.ahead && x.order < term.order - gap)) return hide('Term has not begun')
    return term.alive ? show('Same term as others') : null
  }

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
    const term = byTerm(c)
    if (term?.show === false) return term
    const opened = born(c)
    if (opened !== undefined && semesterFor(opened, school) > now) return show(`Opened in ${when(opened, now)}`)
    if (c.lastLecture !== undefined) return show('In your calendar')
    const mine = classes.filter((s) => isCodeOf(s.code, c))
    if (mine.length && mine.every((s) => s.archived)) return hide('Class is archived')
    if (posted(c)) return show('Posted lately')
    if (due.length) return show('Has hand-ins')
    if (term) return term
    if (opened === undefined) return show('No dates in Canvas')
    if (c.favorite && starsAreChosen) return show('Starred in Canvas')
    return hide(`Opened in ${when(opened, now)}`)
  }

  const verdicts = new Map(courses.map((c) => [c.id, judge(c)]))
  const over = new Set(courses.filter((c) => !verdicts.get(c.id)!.show && (c.concluded || (periods.get(c.id)?.to ?? Infinity) <= now)).map((c) => c.id))
  // Between two semesters the last one stays until there is something new.
  if (![...verdicts.values()].some((v) => v.show)) {
    const ended = courses.flatMap((c) => {
      const to = c.concluded ? undefined : periods.get(c.id)?.to
      return to !== undefined && to <= now && to > now - 75 * DAY ? [{ id: c.id, to }] : []
    })
    const latest = Math.max(...ended.map((x) => x.to))
    for (const x of ended) if (x.to > latest - 30 * DAY) verdicts.set(x.id, show('Your latest semester'))
  }

  return Object.fromEntries(
    courses.map((c) => {
      const auto = verdicts.get(c.id)!
      const choice = choices[c.id]
      return [c.id, { ...(choice ? { show: choice === 'show', why: choice === 'show' ? 'You chose this' : 'You hid this' } : auto), auto: auto.show, over: over.has(c.id) }]
    })
  )
}

// ---- Asked by the rest of Pace ------------------------------------------------------

type Choices = Pick<Doc, 'subjects' | 'canvas' | 'settings'>

const pickFrom = (s: CanvasSnapshot, doc: Choices, lastPost: Record<string, number>) => pickCourses({ courses: s.courses, classes: doc.subjects, choices: doc.canvas.shown, handIns: s.handIns, lastPost, timezone: doc.settings.timezone, now: s.fetchedAt })

const answers = new WeakMap<CanvasSnapshot, { subjects: Subject[]; shown: object; timezone: string; states: Record<string, CourseState> }>()

/** Every course by its id: shown or not, and why. As of when Canvas was last asked. */
export function courseStates(snapshot: CanvasSnapshot, doc: Choices): Record<string, CourseState> {
  const known = answers.get(snapshot)
  if (known && known.subjects === doc.subjects && known.shown === doc.canvas.shown && known.timezone === doc.settings.timezone) return known.states
  const lastPost: Record<string, number> = {}
  for (const a of snapshot.announcements) lastPost[a.course] = Math.max(lastPost[a.course] ?? 0, a.postedAt)
  const states = pickFrom(snapshot, doc, lastPost)
  answers.set(snapshot, { subjects: doc.subjects, shown: doc.canvas.shown, timezone: doc.settings.timezone, states })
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
