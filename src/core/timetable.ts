// Timetables that a school hands out by class code. The calendar holds which school it is, and no
// link: the classes in Pace and the date say what to ask for, so a new class or a new term needs nothing.

import { classifyText, findCourseCodes } from './subjects'
import { addDays, parseDayKey } from './time'
import type { Calendar, FeedData, Subject } from './types'

export interface School {
  id: string
  name: string
}

/** The schools on TP that hand out timetables without a login. Each was asked on 24 December 2026. */
export const SCHOOLS: School[] = [
  { id: 'fhs', name: 'Forsvarets høgskole' },
  { id: 'inn', name: 'Høgskolen i Innlandet' },
  { id: 'hiof', name: 'Høgskolen i Østfold' },
  { id: 'nord', name: 'Nord universitet' },
  { id: 'ntnu', name: 'NTNU' },
  { id: 'oslomet', name: 'OsloMet' },
  { id: 'uit', name: 'UiT Norges arktiske universitet' },
  { id: 'uia', name: 'Universitetet i Agder' },
  { id: 'uib', name: 'Universitetet i Bergen' },
  { id: 'uio', name: 'Universitetet i Oslo' },
  { id: 'uis', name: 'Universitetet i Stavanger' }
]

/** The school whose Canvas this is, when it is one of them: "uio.instructure.com" and "canvas.uio.no". */
export const schoolOfHost = (host: string): School | undefined => SCHOOLS.find((s) => host.toLowerCase().split('.').includes(s.id))

/** Codes as a school writes them, from what a student typed: "inf-1400, MATH 2100". */
export function readCodes(text: string): string[] {
  const found = text
    .toUpperCase()
    .split(/[,;\n]+/)
    .flatMap((part) => (/^\s*\p{L}+\s+\d+\p{L}?\s*$/u.test(part) ? [part.replace(/\s+/g, '')] : part.trim().split(/\s+/)))
  return [...new Set(found.filter(isCode))]
}

const isCode = (s: string) => /^[\p{L}\d][\p{L}\d._-]{2,15}$/u.test(s) && /\p{L}/u.test(s) && /\d/.test(s)

/** The classes a school can be asked about. "Gym" is not one. */
export const codesOf = (subjects: Subject[]): string[] => subjects.filter((s) => !s.archived).flatMap((s) => readCodes(s.code))

/** Autumn from July, when the plans for it are out. */
const termOf = (day: string): string => {
  const { y, m } = parseDayKey(day)
  return `${String(y % 100).padStart(2, '0')}${m >= 7 ? 'h' : 'v'}`
}

/** One link for each term that matters now: the last one while its exams are near, and the next as soon as it is close. */
export function timetableLinks(school: string, codes: string[], today: string): string[] {
  if (!codes.length || !SCHOOLS.some((s) => s.id === school)) return []
  const terms = [...new Set([addDays(today, -45), today, addDays(today, 60)].map(termOf))]
  const ids = [...new Set(codes)].sort().map((c) => `&id%5B%5D=${encodeURIComponent(c)}`)
  return terms.map((sem) => `https://tp.educloud.no/${school}/timeplan/ical.php?type=course&sem=${sem}${ids.join('')}`)
}

/** What a calendar is filled from. Empty for a file, and for a school while there are no classes. */
export const linksOf = (cal: Calendar, codes: string[], today: string): string[] => (cal.school ? timetableLinks(cal.school, codes, today) : cal.url ? [cal.url] : [])

/** One of the things a class has in the timetable: its lectures, or one of its groups. */
export interface Activity {
  /** How a choice is remembered. */
  title: string
  /** Every title its events have: a school can write the topic of the day after it. */
  titles: string[]
  code: string
  /** The title without the code. */
  name: string
  events: number
  shown: boolean
}

/** The class a title is about, or nothing. */
export const codeIn = (title: string) => (isCode(title.split(' ')[0]) ? title.split(' ')[0] : (findCourseCodes(title)[0] ?? ''))

const isLecture = (a: { name: string }) => classifyText(a.name) === 'lecture'

/**
 * What is in a calendar, and which of it the student sees. A school lists every group of a class and
 * a student is in one of them, so numbered groups wait to be chosen. Lectures always show: one too
 * many is seen at once, and one too few is not.
 */
export function activitiesOf(cal: Calendar, feed: FeedData): Activity[] {
  const count = new Map<string, number>()
  for (const e of feed.events) count.set(e.summary, (count.get(e.summary) ?? 0) + 1)
  // "Lectures Loops and lists", once, beside sixteen "Lectures", is one of those. "Group 12" is not one of "Group 1".
  const begins = (title: string) => [...count.keys()].filter((t) => title.startsWith(`${t} `) && !/^\d/.test(title.slice(t.length + 1)) && count.get(t)! > count.get(title)!)
  const bases = new Map<string, string[]>()
  for (const title of count.keys()) {
    const base = (count.get(title)! <= 3 && begins(title).sort((a, b) => a.length - b.length)[0]) || title
    bases.set(base, [...(bases.get(base) ?? []), title])
  }
  const all = [...bases].map(([title, titles]) => {
    const code = codeIn(title)
    const events = titles.reduce((n, t) => n + count.get(t)!, 0)
    return { title, titles, code, name: (code && title.replace(code, '').replace(/^[\s\-–—:,|]+|[\s\-–—:,|]+$/g, '')) || title, events }
  })
  // "Group 1 design" and "Group 12 web" are both "group".
  const kind = (a: { code: string; name: string }) => (/\d/.test(a.name) ? `${a.code}|${a.name.split(/\d/)[0].trim().toLowerCase()}` : '')
  const kinds = new Map<string, number>()
  if (cal.school) for (const a of all) if (kind(a)) kinds.set(kind(a), (kinds.get(kind(a)) ?? 0) + 1)
  const inOrder = new Intl.Collator(undefined, { numeric: true })
  return all
    .map((a) => ({ ...a, shown: cal.shown?.[a.title] ?? !((kinds.get(kind(a)) ?? 0) > 1 && !isLecture(a)) }))
    .sort((a, b) => inOrder.compare(a.code, b.code) || Number(isLecture(b)) - Number(isLecture(a)) || inOrder.compare(a.name, b.name))
}

const cache = new WeakMap<FeedData, { shown: Calendar['shown']; school: Calendar['school']; hidden: Set<string> }>()

/** The titles that are left out of the calendar. */
export function hiddenTitles(cal: Calendar, feed: FeedData): Set<string> {
  const had = cache.get(feed)
  if (had && had.shown === cal.shown && had.school === cal.school) return had.hidden
  const hidden = new Set(cal.school || cal.shown ? activitiesOf(cal, feed).flatMap((a) => (a.shown ? [] : a.titles)) : [])
  cache.set(feed, { shown: cal.shown, school: cal.school, hidden })
  return hidden
}
