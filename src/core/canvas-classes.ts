// Classes made from the courses in Canvas, so nobody types in what the school already knows.

import { classOf, courseCode, isCodeOf, isNameOf, plainName, squash, trimmed, type CanvasCourse, type CanvasSnapshot } from './canvas'
import { courseStates } from './canvas-courses'
import { withoutSemesters } from './semesters'
import { classifyText, defaultRule, findCourseCodes } from './subjects'
import type { Doc, ID, Subject } from './types'
import { newId, pickColor } from './util'

export interface ClassToAdd {
  /** More than one when a class has several rooms in Canvas, like lectures and lab. */
  courses: string[]
  classId: ID
  /** Missing = the class is there already, archived. */
  create?: Subject
}

/** A code stands in blocks and rows, so it has to be short. */
const LONGEST_CODE = 16

const hasCode = (course: CanvasCourse) => findCourseCodes(courseCode(course)).length > 0
/** Same key, same class. A code of no known kind can be the same for a whole school, so there the name counts too. */
const keyOf = (c: CanvasCourse) => squash(courseCode(c)) + (hasCode(c) ? '' : `|${plainName(c).toLowerCase()}`)

/** Letters as people count them. In many scripts one is several characters, and cut in half it is another letter. */
const letters = (s: string) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map((x) => x.segment)

/** What a course without a proper code can be called, best first. */
function shortNames(course: CanvasCourse): string[] {
  const name = plainName(course)
  const words = (name || course.name).normalize('NFC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? []
  const strong = words.filter((w) => w.length > 3 || /^[\p{Lu}\p{N}]/u.test(w))
  const initials = strong.map((w) => (/^\p{N}/u.test(w) ? w : letters(w)[0])).join('')
  return [
    // "2026 HØST" names no course.
    ...[trimmed(withoutSemesters(course.code)), name].filter((s) => [...s].length <= LONGEST_CODE && /\p{L}|\d\D+\d/u.test(s)),
    ...(strong.length > 1 ? [letters(initials.toUpperCase()).slice(0, 8).join('')] : []),
    letters(strong[0] ?? words[0] ?? 'Class').slice(0, 4).join('').toUpperCase()
  ]
}

/** `others` are the courses this class must not be taken for, by its code. */
export function classFromCourse(course: CanvasCourse, subjects: Subject[], others: CanvasCourse[] = []): Subject {
  const name = plainName(course)
  const made = (code: string): Subject => ({ id: newId(), code, name: squash(name) === squash(code) ? '' : name, color: pickColor(subjects.map((s) => s.color)), deadlines: [], rule: defaultRule(code) })
  if (hasCode(course)) return made(courseCode(course))

  const names = shortNames(course)
  const free = (code: string) => !subjects.some((s) => squash(s.code) === squash(code)) && !others.some((o) => isCodeOf(code, o))
  let code = names.find(free)
  for (let n = 2; !code; n++) code = [`${names.at(-1)} ${n}`].find(free)
  // Without a code of the school's own, the timetable has the name.
  const own = squash(code) === squash(trimmed(withoutSemesters(course.code))) || !name
  return { ...made(code), rule: { ...defaultRule(code), match: [...new Set([...(own ? [code] : []), ...(name ? [name] : [])])] } }
}

/** What there is to add: one for each class that current courses are waiting for. */
export function classesToAdd(snapshot: CanvasSnapshot, doc: Pick<Doc, 'subjects' | 'canvas' | 'settings'>): ClassToAdd[] {
  const states = courseStates(snapshot, doc)
  const open = snapshot.courses.filter((c) => states[c.id].show && !states[c.id].over && !classOf(c, doc))
  const rooms = new Map<string, CanvasCourse[]>()
  for (const c of open) rooms.set(keyOf(c), [...(rooms.get(keyOf(c)) ?? []), c])

  const subjects = [...doc.subjects]
  return [...rooms.values()].map((mine) => {
    const courses = mine.map((c) => c.id)
    const archived = doc.subjects.find((s) => s.archived && mine.some((c) => (findCourseCodes(s.code).length ? isCodeOf(s.code, c) : squash(s.code) === squash(courseCode(c))) || isNameOf(s, c)))
    if (archived) return { courses, classId: archived.id }
    // The room for the lectures has the name of the class, not "Lab".
    const main = mine.find((c) => plainName(c) && classifyText(plainName(c)) === 'other') ?? mine.find((c) => plainName(c)) ?? mine[0]
    const create = classFromCourse(main, subjects, open.filter((c) => !mine.includes(c)))
    subjects.push(create)
    return { courses, classId: create.id, create }
  })
}
