// What the school's Canvas says, as a small typed snapshot, and how it meets the
// document. Reading is forgiving: an entry without the fields it needs is left out.
//
// The snapshot stands beside the document. applyCanvas is the only way its
// hand-ins get in, and running it again changes nothing.

import { courseStates, isShown } from './canvas-courses'
import type { CanvasChoices, CanvasSource, Deadline, Doc, FeedData, ID, Subject } from './types'
import { plain, readHtml, webLink, type Block } from './canvas-html'
import { countWord, whenDay } from './headline'
import { withoutSemesters } from './semesters'
import { findCourseCodes, hasWord, shortName } from './subjects'
import { DAY, atTime, dayKey, dayKeyOf, diffDays, zonedToUtc } from './time'

export type CanvasKind = 'login' | 'token' | 'feed'
export const isCanvasKind = (v: unknown): v is CanvasKind => v === 'login' || v === 'token' || v === 'feed'

export interface CanvasCourse {
  id: string
  code: string
  name: string
  /** Total so far, in percent and as a letter. Missing = the school or teacher hides it. */
  score?: number
  grade?: string
  // What tells an old course from a current one. Schools leave out any of it.
  /** Canvas: over, by the dates of the course and its term. */
  concluded?: boolean
  /** Starred in Canvas, by the user or, without any stars, by Canvas itself. */
  favorite?: boolean
  createdAt?: number
  startAt?: number
  endAt?: number
  term?: { name: string; startAt?: number; endAt?: number }
  /** By the user's calendar: see `withLectures`. */
  lastLecture?: number
}
export interface CanvasHandIn {
  id: string
  course: string
  title: string
  dueAt: number
  url?: string
  points?: number
  /** Handed in, excused or graded. Missing = the source does not say. */
  submitted?: boolean
  missing?: boolean
  late?: boolean
  graded?: boolean
}
export interface CanvasAnnouncement {
  id: string
  course: string
  title: string
  postedAt: number
  author?: string
  url?: string
  /** Already read in Canvas. */
  read?: boolean
  body: Block[]
}
export interface CanvasGrade {
  id: string
  course: string
  title: string
  gradedAt: number
  score?: number
  points?: number
  grade?: string
  url?: string
}
export interface CanvasSnapshot {
  version: 1
  kind: CanvasKind
  fetchedAt: number
  /** Hand-ins due inside this range are all here, so one that is not has been taken away. */
  from: number
  to: number
  /** There was more than we read: what is missing here may still exist. */
  cut?: boolean
  courses: CanvasCourse[]
  handIns: CanvasHandIn[]
  announcements: CanvasAnnouncement[]
  /** The courses that were asked for announcements. Missing = all. */
  asked?: string[]
  grades: CanvasGrade[]
}

// ---- Connection, as the window sees it --------------------------------------

const PROBLEMS = {
  address: 'Write the address of your Canvas, like school.instructure.com.',
  notCanvas: 'No Canvas answered at that address.',
  moved: 'Your Canvas has another address. Copy it from the browser when you are logged in.',
  token: 'That does not look like a token. Copy all of it.',
  tokenRejected: 'Canvas did not accept the token. It may have run out. Make a new one.',
  loginOver: 'Your Canvas login has run out. Log in again.',
  loginStopped: 'You were not logged in. If Canvas did open, use the address from the top of that window.',
  refused: 'Your school does not allow this. Try the calendar feed instead.',
  feedLink: 'Paste the calendar feed link from Canvas. It ends in .ics.',
  feedGone: 'The calendar feed no longer answers. Copy the link again.',
  busy: 'Canvas is busy. Try again in a few minutes.',
  offline: 'Could not reach Canvas.',
  server: 'Canvas has a problem right now.',
  unexpected: 'Canvas sent something that could not be read.',
  sealed: 'The connection could not be opened on this computer. Connect again.',
  notSaved: 'The connection could not be saved on this computer.'
} as const

export type CanvasProblemCode = keyof typeof PROBLEMS
export interface CanvasProblem {
  code: CanvasProblemCode
  text: string
}
export const canvasProblem = (code: CanvasProblemCode): CanvasProblem => ({ code, text: PROBLEMS[code] })

/** Everything the window learns. It never holds the token or the feed link. */
export interface CanvasView {
  connection: { kind: CanvasKind; origin: string } | null
  busy: boolean
  problem: CanvasProblem | null
  snapshot: CanvasSnapshot | null
}

/**
 * Canvas' rules want outside tools approved by the school, and a login of the user's own is no such
 * approval. So there the assistant waits for the user to say yes.
 */
export const assistantReads = (choices: CanvasChoices, kind: CanvasKind): boolean => choices.assistant ?? kind !== 'login'

export type CanvasLogin = { kind: 'login'; address: string } | { kind: 'token'; address: string; token: string } | { kind: 'feed'; link: string }

/** "school.instructure.com", a page inside Canvas, or a full address: always https. null = not an address. */
export function schoolOrigin(input: string): string | null {
  const text = input.trim()
  if (!text || /\s/.test(text) || (/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^(https?:\/\/|[^/]+:\d+(\/|$))/i.test(text))) return null
  try {
    const url = new URL(`https://${text.replace(/^https?:\/\//i, '')}`)
    return url.hostname.includes('.') && !url.username && !url.password ? url.origin : null
  } catch {
    return null
  }
}

/** The private iCal address, always https. null = something else. */
export function feedLink(input: string): string | null {
  const text = input.trim().replace(/^(webcals?|https?):\/\//i, '')
  const origin = schoolOrigin(text)
  if (!origin) return null
  const url = new URL(`https://${text}`)
  return /\.ics$/i.test(url.pathname) ? url.href : null
}

/** Pages in Canvas where the user finds what we ask for. */
export const TOKEN_PAGE = '/profile/settings'
export const CALENDAR_PAGE = '/calendar'

// ---- Reading what Canvas sends ----------------------------------------------

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const rows = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : [])
const idOf = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : '')
const line = (v: unknown): string => (typeof v === 'string' ? plain(v).trim().slice(0, 300) : '')
const number = (v: unknown): number | undefined => (typeof v === 'number' && isFinite(v) ? v : undefined)
const time = (v: unknown): number | undefined => {
  const ms = typeof v === 'string' ? Date.parse(v) : NaN
  return isNaN(ms) ? undefined : ms
}

function compact<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined || o[k] === '') delete o[k]
  return o
}

/** GET /api/v1/courses with include[]=total_scores. */
export function readCourses(json: unknown): CanvasCourse[] {
  return rows(json).flatMap((c) => {
    const id = idOf(c.id)
    const [code, name] = [line(c.course_code), line(c.name)]
    // A course that is closed by its dates comes as an id and nothing else.
    if (!id || (!code && !name)) return []
    const mine = rows(c.enrollments).find((e) => number(e.computed_current_score) !== undefined || line(e.computed_current_grade))
    const term = isObj(c.term) ? compact({ name: line(c.term.name), startAt: time(c.term.start_at), endAt: time(c.term.end_at) }) : undefined
    const yes = (v: unknown) => (typeof v === 'boolean' ? v : undefined)
    return [
      compact({
        id,
        code: code || name,
        name: name || code,
        score: number(mine?.computed_current_score),
        grade: line(mine?.computed_current_grade) || undefined,
        concluded: yes(c.concluded),
        favorite: yes(c.is_favorite),
        createdAt: time(c.created_at),
        startAt: time(c.start_at),
        endAt: time(c.end_at),
        term
      })
    ]
  })
}

const HAND_IN_TYPES = new Set(['assignment', 'quiz', 'discussion_topic', 'sub_assignment'])

/** GET /api/v1/planner/items. Notes, pages, events and discussions without a due date are not hand-ins. */
export function readPlanner(json: unknown, origin: string): CanvasHandIn[] {
  return rows(json).flatMap((item) => {
    const type = line(item.plannable_type)
    const p = isObj(item.plannable) ? item.plannable : {}
    const [plannable, course, title, dueAt] = [idOf(item.plannable_id), idOf(item.course_id), line(p.title), time(p.due_at)]
    if (!HAND_IN_TYPES.has(type) || !plannable || !course || !title || dueAt === undefined) return []
    // A graded quiz or discussion is an assignment too, and that id is the one the calendar feed uses.
    const assignment = type === 'assignment' ? plannable : type === 'sub_assignment' ? '' : idOf(p.assignment_id)
    const s = isObj(item.submissions) ? item.submissions : {}
    const graded = s.graded === true && s.missing !== true
    return [
      compact({
        id: assignment || `${type}-${plannable}`,
        course,
        title,
        dueAt,
        url: webLink(item.html_url, origin),
        points: number(p.points_possible),
        submitted: s.redo_request !== true && (s.submitted === true || s.needs_grading === true || s.excused === true || graded),
        missing: s.missing === true || undefined,
        late: s.late === true || undefined,
        graded: graded || undefined
      })
    ]
  })
}

/** GET /api/v1/announcements. */
export function readAnnouncements(json: unknown, origin: string): CanvasAnnouncement[] {
  return rows(json).flatMap((a) => {
    const id = idOf(a.id)
    const course = /^course_(\w+)$/.exec(line(a.context_code))?.[1]
    const postedAt = time(a.posted_at) ?? time(a.delayed_post_at) ?? time(a.created_at)
    if (!id || !course || postedAt === undefined) return []
    return [
      compact({
        id,
        course,
        title: line(a.title) || 'Announcement',
        postedAt,
        author: line(isObj(a.author) ? a.author.display_name : undefined) || line(a.user_name) || undefined,
        url: webLink(a.html_url, origin),
        read: a.read_state === 'read' || undefined,
        body: typeof a.message === 'string' ? readHtml(a.message, origin) : []
      })
    ]
  })
}

/** GET /api/v1/users/self/graded_submissions with include[]=assignment. */
export function readGrades(json: unknown, origin: string): CanvasGrade[] {
  return rows(json).flatMap((s) => {
    const a = isObj(s.assignment) ? s.assignment : {}
    const id = idOf(s.assignment_id) || idOf(a.id)
    const [course, title, gradedAt] = [idOf(a.course_id), line(a.name), time(s.graded_at)]
    const [score, grade] = [number(s.score), line(s.grade)]
    // Graded but not shown to the student yet: there is a date and no grade.
    if (!id || !course || !title || gradedAt === undefined || (score === undefined && !grade)) return []
    return [compact({ id, course, title, gradedAt, score, points: number(a.points_possible), grade: grade || undefined, url: webLink(a.html_url, origin) })]
  })
}

/** The calendar feed: "Øving 4 [COMP2200]", with the ids inside the link to Canvas's own calendar. */
export function readFeedHandIns(feed: FeedData, tz: string): Pick<CanvasSnapshot, 'courses' | 'handIns'> {
  const courses = new Map<string, CanvasCourse>()
  const handIns: CanvasHandIn[] = []
  for (const e of feed.events) {
    if (e.cancelled || !/^event-(sub-)?assignment-/.test(e.uid)) continue
    const named = /^(.*?)\s*\[([^\]]+)\]\s*$/.exec(plain(e.summary))
    const code = named?.[2].trim() ?? ''
    const url = webLink(e.url)
    const course = /[?&]include_contexts=course_(\w+)/.exec(url ?? '')?.[1] ?? code
    const title = line(named?.[1] ?? e.summary)
    if (!course || !title) continue
    if (!courses.has(course)) courses.set(course, { id: course, code: code || course, name: code || course })
    // Canvas writes a hand-in that is due at 23:59 as a whole day.
    const dueAt = e.start.isDate ? atTime(dayKeyOf(e.start), 23 * 60 + 59, tz) : zonedToUtc(e.start, e.start.tz ?? tz)
    handIns.push(compact({ id: /#assignment_(\w+)$/.exec(url ?? '')?.[1] ?? e.uid.replace(/^event-(sub-)?assignment-/, ''), course, title, dueAt, url }))
  }
  return { courses: [...courses.values()], handIns }
}

const inCourse = (x: Obj, at: string) => typeof x.id === 'string' && typeof x.course === 'string' && typeof x.title === 'string' && typeof x[at] === 'number'
export const isAnnouncement = (a: unknown): a is CanvasAnnouncement => isObj(a) && inCourse(a, 'postedAt') && Array.isArray(a.body) && a.body.every((b) => isObj(b) && Array.isArray(b.runs) && b.runs.every(isObj))

/** A snapshot from disk, or null when any of it is damaged: the next refresh brings it back. */
export function readSnapshot(v: unknown): CanvasSnapshot | null {
  const each = (list: unknown, ok: (x: Obj) => boolean) => Array.isArray(list) && list.every((x) => isObj(x) && typeof x.id === 'string' && ok(x))
  if (!isObj(v) || v.version !== 1 || !isCanvasKind(v.kind) || [v.fetchedAt, v.from, v.to].some((n) => typeof n !== 'number')) return null
  if (!each(v.courses, (c) => typeof c.code === 'string' && typeof c.name === 'string' && (c.term === undefined || (isObj(c.term) && typeof c.term.name === 'string'))) || !each(v.handIns, (h) => inCourse(h, 'dueAt')) || !each(v.grades, (g) => inCourse(g, 'gradedAt'))) return null
  if (v.asked !== undefined && !Array.isArray(v.asked)) return null
  if (!Array.isArray(v.announcements) || !v.announcements.every(isAnnouncement)) return null
  return v as unknown as CanvasSnapshot
}

// ---- Courses and classes ----------------------------------------------------

/** The class a course belongs to: what the user chose, otherwise the class whose code is in the course's code. */
export function classOf(course: CanvasCourse, doc: Pick<Doc, 'subjects' | 'canvas'>): Subject | null {
  const known = doc.subjects.find((s) => s.id === doc.canvas.courses[course.id])
  if (known) return known
  // The longest code wins, so "MA1101" is not taken by a class called "MA".
  const by = (text: string) => doc.subjects.filter((s) => !s.archived && hasWord(text, s.code)).sort((a, b) => b.code.length - a.code.length)[0]
  const found = by(course.code) ?? by(course.name) ?? doc.subjects.find((s) => !s.archived && isCodeOf(s.code, course))
  if (found) return found
  // The user may call it something else: "Algo", with the name of the course.
  const named = doc.subjects.filter((s) => !s.archived && isNameOf(s, course))
  return named.length === 1 ? named[0] : null
}

export const trimmed = (s: string) => s.replace(/^[\s\-–—:,_|/·•]+|[\s\-–—:,_|/·•]+$/g, '')

export const squash = (s: string) => s.replace(/[\s_-]/g, '').toLowerCase()

/** "CS 101" in "CS 101-FA26-002". The whole code, without the semester, when it is of no known kind. */
export const courseCode = (course: CanvasCourse): string => findCourseCodes(withoutSemesters(`${course.code} | ${course.name}`))[0] ?? (trimmed(withoutSemesters(course.code)) || course.code)

/** Whether a class with this code is the course. "CS101" and "CS 101" are the same. */
export const isCodeOf = (code: string, course: CanvasCourse): boolean => !!code.trim() && (hasWord(`${course.code} ${course.name}`, code) || squash(courseCode(course)) === squash(code))

const LONGEST_NAME = 80
const BESIDE = '\\p{L}\\p{N}'
/** What some put in front of a code: "MAT-INF1100". */
const HEAD = `(?:(?<![${BESIDE}])(?:\\p{Lu}+-)+)?`
/** "(Part 2)" is another course than "(Part 1)", where "(Group 2)" is the same one. */
const PART_OF = /^.(?:part|del|teil|deel|osa|parte|partie|level|nivå|niveau)[\s.]*\d/iu
/** What schools hang on a code: "-1", "-FA26-002", "_2026_SM1", "-A". */
const TAIL = `(?:[-_./](?:[${BESIDE}]*\\p{N}[${BESIDE}]*|\\p{Lu}(?![${BESIDE}])))*`
const SECTION = /(?<![\p{L}\p{N}])(?:[Ss]ec(?:t|tion)?|SEC(?:T|TION)?|CRN)[\s.:#-]*(?:\d+\p{L}?|\p{Lu})(?![\p{L}\p{N}])/gu
const YEAR = '20[2-3]\\d(?:\\s*[/–-]\\s*(?:20)?\\d\\d)?'
const YEAR_AT_EDGE = new RegExp(`^${YEAR}(?![${BESIDE}])|(?<![${BESIDE}])${YEAR}$`, 'gu')

/** "ABC1234-1 26V Introduction to things (Section 2)" as people say it. Empty when only the code and the semester are there. */
export function plainName(course: CanvasCourse): string {
  const own = courseCode(course)
  let s = course.name.normalize('NFC')
  // The code goes first, with its tail. Other codes only where they stand in front, like in "CS 101 / MATH 101 Logic".
  const known = findCourseCodes(own)[0]
  for (let code: string | undefined = known; code; ) {
    s = trimmed(s.replace(new RegExp(HEAD + code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + TAIL, 'gu'), ' '))
    const next: string | undefined = findCourseCodes(withoutSemesters(s))[0]
    code = next && s.startsWith(next) ? next : undefined
  }
  // "ECON 101 - 001 - Principles": the group.
  if (known) s = s.replace(/^(?:0\d{1,2}|\d{3})\s*[-–—|:]\s+/, '')
  s = withoutSemesters(s)
    .replace(SECTION, ' ')
    .replace(/\([^()]*\)|\[[^[\]]*\]/g, (all) => (/\p{L}{2}/u.test(all) && (!/\d/.test(all) || PART_OF.test(all)) ? all : ' '))
    .replace(/(\s[-–—|:,/])(?:\s+[-–—|:,/])+(?=\s)/g, '$1')
  s = trimmed(trimmed(plain(s)).replace(YEAR_AT_EDGE, ''))
  if (s.length > LONGEST_NAME) s = trimmed(s.slice(0, LONGEST_NAME + 1).replace(/\s+\S*$/, '').slice(0, LONGEST_NAME))
  return s
}

/** Two codes that differ are two classes, whatever their names say: "MATH3000 Thesis" and "PHYS3000 Thesis". */
export function isNameOf(s: Pick<Subject, 'code' | 'name'>, course: CanvasCourse): boolean {
  const name = plainName(course)
  return !!name && sameTitle(s.name, name) && !(findCourseCodes(s.code).length && findCourseCodes(courseCode(course)).length)
}

// ---- Into the document ------------------------------------------------------

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

function merge(old: Deadline | undefined, h: CanvasHandIn): Deadline {
  const canvas: CanvasSource = compact({ id: h.id, course: h.course, url: h.url, points: h.points, submitted: h.submitted ?? old?.canvas?.submitted })
  if (!old) return compact({ id: `canvas-${h.id}`, title: h.title, dueAt: h.dueAt, done: h.submitted || undefined, canvas })
  const before = old.canvas
  // The tick is the user's. Canvas moves it only when its own answer changes, so
  // ticking off early stays, and so does taking the tick away again.
  const turned = h.submitted !== undefined && h.submitted !== (before?.submitted ?? false)
  const done = turned ? h.submitted : !!old.done
  const same = before && (Object.keys({ ...canvas, ...before }) as (keyof CanvasSource)[]).every((k) => canvas[k] === before[k])
  if (same && old.title === h.title && old.dueAt === h.dueAt && done === !!old.done) return old
  return compact({ ...old, title: h.title, dueAt: h.dueAt, done: done || undefined, canvas })
}

/**
 * Brings the hand-ins of a snapshot into the classes. Returns the same document
 * when nothing is new. It is not an undo step, and it is run again after undo,
 * redo and every change to classes, so old Canvas data never stays.
 *
 * A course that is not shown brings nothing new. What a class already has from
 * it stays, because it is the user's history. Only when the user hid the course
 * does what is still open there go away, and showing it brings that back.
 */
export function applyCanvas(doc: Doc, snapshot: CanvasSnapshot | null): Doc {
  if (!snapshot) return doc
  const tz = doc.settings.timezone
  const matched = new Map(snapshot.courses.map((c) => [c.id, classOf(c, doc)?.id ?? null]))
  const removed = new Set(doc.canvas.removed)
  const fresh = new Set(snapshot.handIns.map((h) => h.id))
  const states = courseStates(snapshot, doc)
  const had = new Map<string, Deadline>()
  const home = new Map<string, ID>()
  for (const s of doc.subjects)
    for (const d of s.deadlines) {
      if (!d.canvas) continue
      had.set(d.canvas.id, d)
      home.set(d.canvas.id, s.id)
    }

  const wanted = new Map<ID, CanvasHandIn[]>()
  for (const h of snapshot.handIns) {
    const hiddenByUser = doc.canvas.shown[h.course] === 'hide'
    const id = states[h.course]?.show ? matched.get(h.course) : hiddenByUser && !had.get(h.id)?.done ? null : home.get(h.id)
    if (id && !removed.has(h.id)) wanted.set(id, [...(wanted.get(id) ?? []), h])
  }

  /** Not in the snapshot: gone from Canvas, or only out of what Canvas was asked for. */
  const stays = (d: Deadline, s: Subject): boolean => {
    const { id, course } = d.canvas!
    if (removed.has(id) || fresh.has(id)) return false
    // A course that has ended is no longer listed. What was handed in there is history, not gone.
    if (!matched.has(course)) return snapshot.kind !== 'feed' || !!snapshot.cut || d.dueAt < snapshot.from || d.dueAt > snapshot.to
    if (!states[course].show) return true
    if (matched.get(course) !== s.id) return false
    return !!snapshot.cut || d.dueAt < snapshot.from || d.dueAt > snapshot.to
  }

  let changed = false
  const subjects = doc.subjects.map((s) => {
    const mine = wanted.get(s.id) ?? []
    if (!mine.length && !s.deadlines.some((d) => d.canvas)) return s
    const own = s.deadlines.filter((d) => !d.canvas)
    const merged = mine.map((h) => {
      // Something the user had already written down is the same hand-in, not a second one.
      const twin = had.get(h.id) ?? own.find((d) => sameTitle(d.title, h.title) && dayKey(d.dueAt, tz) === dayKey(h.dueAt, tz))
      return merge(twin, h)
    })
    const taken = new Set(merged.map((d) => d.id))
    const kept = s.deadlines.filter((d) => !taken.has(d.id) && (!d.canvas || stays(d, s)))
    const deadlines = [...kept, ...merged].sort((a, b) => a.dueAt - b.dueAt || a.id.localeCompare(b.id))
    if (deadlines.length === s.deadlines.length && deadlines.every((d) => s.deadlines.includes(d))) return s
    changed = true
    return { ...s, deadlines }
  })

  // A match is remembered, so renaming a class later does not lose its hand-ins.
  const found = [...matched].filter((m): m is [string, ID] => !!m[1] && states[m[0]].show && doc.canvas.courses[m[0]] !== m[1])
  if (!changed && !found.length) return doc
  return { ...doc, subjects: changed ? subjects : doc.subjects, canvas: found.length ? { ...doc.canvas, courses: { ...doc.canvas.courses, ...Object.fromEntries(found) } } : doc.canvas }
}

// ---- What to show and tell --------------------------------------------------

export interface HandInRow {
  handIn: CanvasHandIn
  course: CanvasCourse
  /** null = the course is not matched yet. */
  subject: Subject | null
  deadline: Deadline | null
  done: boolean
}
export type HandInGroup = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'done'

/** Every hand-in the user follows, by when it is due. What is done comes last, newest first. */
export function groupHandIns(snapshot: CanvasSnapshot, doc: Doc, now: number): { group: HandInGroup; rows: HandInRow[] }[] {
  const tz = doc.settings.timezone
  const today = dayKey(now, tz)
  const groups: Record<HandInGroup, HandInRow[]> = { overdue: [], today: [], tomorrow: [], week: [], later: [], done: [] }
  const courses = new Map(snapshot.courses.map((c) => [c.id, c]))
  const shown = isShown(snapshot, doc)
  for (const handIn of [...snapshot.handIns].sort((a, b) => a.dueAt - b.dueAt)) {
    const course = courses.get(handIn.course)
    if (!course || !shown(handIn) || doc.canvas.removed.includes(handIn.id)) continue
    const subject = classOf(course, doc)
    const deadline = subject?.deadlines.find((d) => d.canvas?.id === handIn.id) ?? null
    const done = deadline ? !!deadline.done : !!handIn.submitted
    const days = diffDays(today, dayKey(handIn.dueAt, tz))
    groups[done ? 'done' : handIn.dueAt < now ? 'overdue' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : days < 7 ? 'week' : 'later'].push({ handIn, course, subject, deadline, done })
  }
  groups.done.reverse()
  return (Object.keys(groups) as HandInGroup[]).filter((g) => groups[g].length).map((group) => ({ group, rows: groups[group] }))
}

export const isUnread = (a: CanvasAnnouncement, doc: Pick<Doc, 'canvasRead'>): boolean => !a.read && !doc.canvasRead.includes(a.id)

export function unreadAnnouncements(snapshot: CanvasSnapshot | null, doc: Pick<Doc, 'subjects' | 'canvas' | 'canvasRead' | 'settings'>): CanvasAnnouncement[] {
  if (!snapshot) return []
  const shown = isShown(snapshot, doc)
  return snapshot.announcements.filter((a) => shown(a) && isUnread(a, doc))
}

export const isStarred = (a: CanvasAnnouncement, doc: Pick<Doc, 'canvasStarred'>): boolean => doc.canvasStarred.some((x) => x.id === a.id)

/** The starred ones, newest first, as Canvas has them now or as they were when it last did. */
export const starredAnnouncements = (snapshot: CanvasSnapshot, doc: Pick<Doc, 'canvasStarred'>): CanvasAnnouncement[] =>
  doc.canvasStarred.map((a) => snapshot.announcements.find((x) => x.id === a.id) ?? a).sort((a, b) => b.postedAt - a.postedAt)

export function canvasHeadline(view: Pick<CanvasView, 'connection' | 'snapshot'> | null, doc: Doc, now: number): { fact: string; next: string } {
  if (!view?.connection) return { fact: 'Canvas.', next: view ? 'Not connected yet.' : '' }
  const open = view.snapshot ? groupHandIns(view.snapshot, doc, now).flatMap((g) => (g.group === 'done' ? [] : g.rows)) : []
  const first = (open.find((r) => r.handIn.dueAt >= now) ?? open[0])?.handIn
  const next = !first ? 'Nothing to hand in.' : first.dueAt < now ? `${first.title} is overdue.` : `${first.title} is due ${whenDay(first.dueAt, now, doc.settings.timezone)}.`
  if (view.connection.kind === 'feed') return { fact: `${countWord(open.length)} to hand in.`, next: first ? next : '' }
  return { fact: `${countWord(unreadAnnouncements(view.snapshot, doc).length)} unread.`, next }
}

export interface CanvasNews {
  announcements: CanvasAnnouncement[]
  added: CanvasHandIn[]
  moved: CanvasHandIn[]
  grades: CanvasGrade[]
}

/** What the user has not been told about: the difference between two refreshes. */
export function newsSince(before: CanvasSnapshot, now: CanvasSnapshot, doc: Pick<Doc, 'subjects' | 'canvas' | 'settings'>): CanvasNews {
  const follows = isShown(now, doc)
  const known = new Set(before.announcements.map((a) => a.id))
  const graded = new Set(before.grades.map((g) => g.id))
  const was = new Map(before.handIns.map((h) => [h.id, h]))
  const open = now.handIns.filter((h) => follows(h) && !h.submitted && h.dueAt > now.fetchedAt)
  return {
    // A course that could not be read for a while brings old announcements back: those are not news.
    // Nor are those of a course the user has just asked to see.
    announcements: now.announcements.filter((a) => follows(a) && (before.asked?.includes(a.course) ?? true) && !a.read && !known.has(a.id) && a.postedAt > before.fetchedAt - DAY),
    // Further ahead than last time was looked at is not the same as added since.
    added: open.filter((h) => !was.has(h.id) && h.dueAt <= before.to),
    moved: open.filter((h) => was.has(h.id) && was.get(h.id)!.dueAt !== h.dueAt),
    grades: now.grades.filter((g) => follows(g) && !graded.has(g.id) && g.gradedAt > before.fetchedAt - DAY)
  }
}

const some = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : [])

export const gradeText = (g: Pick<CanvasGrade, 'score' | 'points' | 'grade'>): string => (g.score !== undefined && g.points ? `${Math.round(g.score * 100) / 100} of ${g.points}` : g.grade ? g.grade : `${g.score}`)

/** One message for everything that came at once, or null when there is nothing to tell. */
export function newsText(news: CanvasNews, courses: CanvasCourse[], doc: Pick<Doc, 'subjects' | 'canvas'>, now: number, tz: string): string | null {
  const code = (id: string) => {
    const course = courses.find((c) => c.id === id)
    return (course && (shortName(classOf(course, doc)) || course.code)) || 'Canvas'
  }
  const { announcements, added, moved, grades } = news
  const total = announcements.length + added.length + moved.length + grades.length
  if (!total) return null
  if (total > 1) return `Canvas: ${[...some(announcements.length, 'announcement', 'announcements'), ...some(added.length, 'new hand-in', 'new hand-ins'), ...some(moved.length, 'new due date', 'new due dates'), ...some(grades.length, 'new grade', 'new grades')].join(', ')}.`
  if (announcements[0]) return `${code(announcements[0].course)}: ${announcements[0].title}`
  if (added[0]) return `${code(added[0].course)}: ${added[0].title} is due ${whenDay(added[0].dueAt, now, tz)}.`
  if (moved[0]) return `${code(moved[0].course)}: ${moved[0].title} is now due ${whenDay(moved[0].dueAt, now, tz)}.`
  return `${code(grades[0].course)}: ${grades[0].title} is graded, ${gradeText(grades[0])}.`
}
