// Linking events to subjects and deciding what kind of teaching an event is.
// A 1024/TP feed mixes lectures, exercises, labs and seminars for one course
// code; only lectures count toward lecture progress.

import type { Category, Occurrence, Subject, SubjectRule } from './types'

const DEFAULT_WORDS: [Category, string[]][] = [
  // Order matters: "øvingsforelesning" is an exercise lecture, so exercise wins over lecture.
  ['exam', ['eksamen', 'exam', 'midtsemester', 'midterm', 'prøve', 'konte']],
  // Lab before exercise: TP writes labs as "Laboratorieøvelse".
  ['lab', ['lab', 'laborator', 'labøving', 'labaktivitet']],
  ['exercise', ['øving', 'oving', 'exercise', 'regneøving', 'øvingstime', 'øvelse', 'tutorial', 'veiledning', 'studass', 'orakel', 'regneverksted', 'oppgavegjennomgang', 'fellesøving']],
  ['seminar', ['kollokvie', 'seminar', 'gruppe', 'colloquium', 'group', 'workshop', 'verksted']],
  ['lecture', ['forelesning', 'forelesing', 'lecture', 'fellesundervisning', 'plenum', 'teoritime']]
]

const isLetter = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c)

/** Case-insensitive search. Short words must stand alone so "lab" does not match "available". */
export function hasWord(text: string, word: string): boolean {
  const t = text.toLowerCase()
  const w = word.trim().toLowerCase()
  if (!w) return false
  let i = t.indexOf(w)
  // "CS 101" is not in "CS 1010".
  const cut = (at: number) => /\d$/.test(w) && /\d/.test(t[at + w.length] ?? '')
  while (i >= 0) {
    if (cut(i)) {
      i = t.indexOf(w, i + 1)
      continue
    }
    // "TMA1101" is not "MA1101".
    if (w.length > 5 && !(/\d/.test(w) && isLetter(t[i - 1]))) return true
    if (!isLetter(t[i - 1]) && (w.length === 5 || !isLetter(t[i + w.length]))) return true
    i = t.indexOf(w, i + 1)
  }
  return false
}

/** Help with an exam, or a trial of one, is not the exam. */
const BEFORE_EXAM = /eksamens?-?(orakel|verksted|kurs|forberedelse|trening|repetisjon|gjennomgang|oppgave)|(prøve|øvings)-?eksamen|øve-?prøve|\b(mock|practice|trial) (exam|midterm)|\b(exam|midterm)s? (prep\w*|review|revision|help|workshop|practice|q&a)/gi
/** A lecture that is about the exam, but not an exam in a lecture hall. */
const ABOUT_EXAM = /(foreles(n)?ing(?!s?-?sal)|\blectures?\b(?! (hall|theatre|theater|room))).*\b(about|on|for|before|om|før|til)\b.*(eksamen|exam|midterm)/i
/** "Mattelab", but not "collab". */
const LAB_OF = /\p{L}{4}lab(?![\p{L}\p{N}])/iu

const kinds = new Map<string, Category>()

/** What kind of event a title says it is. Asked for every event each time the calendar is drawn, so the answers are kept. */
export function classifyText(text: string): Category {
  let kind = kinds.get(text)
  if (!kind) {
    if (kinds.size > 5000) kinds.clear()
    kinds.set(text, (kind = classify(text)))
  }
  return kind
}

function classify(text: string): Category {
  const kind = kindIn(text)
  if (kind === 'exam' || kind === 'other') return kind
  // In "PSY2000 Group dynamics - Lecture 2" the part that says nothing but the kind of event is the one to go by.
  const labels = partsOf(text).filter(isLabel).filter((p) => !/^(group|gruppe|grp)/i.test(p))
  return labels.length ? kindIn(labels.join(' - ')) : kind
}

const partsOf = (title: string): string[] => title.split(/\s[-–—|]\s|[:,()\n]/).map((s) => s.replace(CODE_RE, ' ').trim()).filter(Boolean)
/** "Lecture 2" and "Exercise group B", not "Group theory". */
const isLabel = (part: string): boolean => {
  const words = part.split(/\s+/).filter((w) => !/^([\d.]+|\p{L})$/u.test(w))
  return words.length > 0 && words.every((w) => kindIn(w) !== 'other')
}

function kindIn(text: string): Category {
  const words = text.replace(BEFORE_EXAM, (m) => m.replace(/eksamens?|exams?|midterms?|prøve/gi, ' '))
  for (const [cat, list] of DEFAULT_WORDS) {
    if (cat === 'exam' && ABOUT_EXAM.test(words)) continue
    if (list.some((w) => hasWord(words, w)) || (cat === 'lab' && LAB_OF.test(words))) return cat
  }
  return 'other'
}

/** "MATH2100 Calculus 3 - Lecture" says the class twice. Where room is short, the code is enough and "Lecture" has to show. */
export function shortTitle(title: string, subject: Pick<Subject, 'code' | 'name'> | undefined): string {
  const flat = (s: string) => s.replace(/[–—]/g, '-').toLowerCase()
  const name = flat(subject?.name.trim() ?? '')
  const text = flat(title)
  if (!subject?.code || name.length < 4 || text.length !== title.length || hasWord(name, subject.code)) return title
  const at = text.indexOf(name)
  const end = at + name.length
  if (at < 0 || /[\p{L}\p{N}]/u.test((text[at - 1] ?? '') + (text[end] ?? ''))) return title
  const before = title.slice(0, at).replace(/[\s\-–—:,|·(]+$/, '')
  const after = title.slice(end).replace(/^[\s\-–—:,|·)]+/, '')
  return after && hasWord(`${before} ${after}`, subject.code) ? `${before} ${after}`.trim().replace(/^\(([^)]*)\)/, '$1') : title
}

type Named = Pick<Subject, 'code' | 'name' | 'alias'>

/** What a class is called where room is short. */
export function shortName(s: Named): string
export function shortName(s: Named | null | undefined): string | undefined
export function shortName(s: Named | null | undefined): string | undefined {
  return s ? s.alias || s.code : undefined
}

/** What a class is called where there is room. */
export const fullName = (s: Named): string => s.alias || s.name || s.code

const wholes = new Map<string, RegExp>()
function wholeWord(word: string, flags = 'iu', pattern = false): RegExp {
  const key = `${flags}${pattern}${word}`
  let re = wholes.get(key)
  if (!re) {
    if (wholes.size > 500) wholes.clear()
    wholes.set(key, (re = new RegExp(`(?<![\\p{L}\\p{N}])${pattern ? word : word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, flags)))
  }
  return re
}

/** The title as it is shown: "MATH2100 Calculus 3 - Lecture" is "Calc - Lecture" to a student who calls it that. */
export function labelFor(title: string, s: (Named & Pick<Subject, 'rule'>) | undefined): string {
  if (!s?.alias) return title
  const short = shortTitle(title, s)
  const word = [s.code, ...s.rule.match, s.name].map((w) => codeAsIn(short, w)).find(Boolean)
  if (!word) return title
  // "MATH2100 Calculus 3" is "Calc", not "Calc Calculus 3".
  const rest = word === s.name || !s.name.trim() ? short : short.replace(wholeWord(s.name), '').replace(/\(\s*\)/, '').replace(/\s{2,}/g, ' ').replace(/[\s\-–—:,|·]+$/, '')
  return (wholeWord(word).test(rest) ? rest : short).replace(wholeWord(word), () => s.alias!)
}

/** A school writes "MATH2100", a student perhaps "MATH 2100". Capitals, because "in 1000 words" is not IN1000. */
const spelled = new Map<string, { joined: string; apart?: RegExp }>()
function spellings(code: string): { joined: string; apart?: RegExp } {
  let known = spelled.get(code)
  if (!known) {
    const m = /^(\p{L}{2,})[ -]?(\d[\p{L}\d]*)$/u.exec(code.trim())
    known = m ? { joined: `${m[1]}${m[2]}`, apart: wholeWord(`${m[1]}[ -]${m[2]}`.toUpperCase(), 'u', true) } : { joined: code }
    if (spelled.size > 500) spelled.clear()
    spelled.set(code, known)
  }
  return known
}
const saysCode = (text: string, code: string): boolean => {
  const { joined, apart } = spellings(code)
  return hasWord(text, code) || hasWord(text, joined) || !!apart?.test(text)
}
/** The code as this text has it. */
const codeAsIn = (text: string, code: string): string | undefined => {
  const { joined, apart } = spellings(code)
  return [code, joined].find((w) => w.trim() && wholeWord(w).test(text)) ?? apart?.exec(text)?.[0]
}

/** The label where room is short. */
export const shortLabel = (o: Pick<Occurrence, 'title' | 'label'>, s: Named | undefined): string => (s?.alias ? o.label : shortTitle(o.title, s))

export function defaultRule(code: string): SubjectRule {
  return { calendarIds: [], match: code ? [code] : [], lectureWords: [], excludeWords: [], countUnlabeled: false }
}

export function matchesSubject(subject: Subject, calendarId: string, text: string): boolean {
  const r = subject.rule
  if (subject.archived) return false
  if (r.calendarIds.length && !r.calendarIds.includes(calendarId)) return false
  return r.match.some((m) => saysCode(text, m))
}

/** "Lab" or "Class" as an alias also says what kind of event something is, in any class. */
export const isKindWord = (word: string): boolean => classifyText(word) !== 'other' || /^(class(es)?|course|study|school)$/i.test(word.trim())

/**
 * Whether something the student wrote names a class by its alias: "Calc with Sam". A written code
 * counts for more. A short alias has to be written the same way, since "IT" is not "it".
 */
export function saysAlias(text: string, s: Pick<Subject, 'alias'>): boolean {
  const alias = s.alias?.trim() ?? ''
  if (alias.length < 2 || isKindWord(alias) || (alias.length < 4 && alias === alias.toLowerCase())) return false
  return wholeWord(alias, alias.length < 4 ? 'u' : 'iu').test(text) && !findCourseCodes(text).length
}

/** "Statistics 2" is that class, and not "Statistics". */
const longest = (list: Subject[]): Subject | undefined => [...list].sort((a, b) => b.name.length - a.name.length)[0]

/** Whether something the student wrote names a class by its full name: "Cell Biology lecture". */
export function saysName(text: string, s: Pick<Subject, 'name'>): boolean {
  const name = s.name.trim()
  return name.length > 3 && !isKindWord(name) && hasWord(text, name) && !findCourseCodes(text).length
}

/** The class a title is about. `own` is for what the student wrote. A school's title has the code, and a name in it can be another class's. */
export function findSubject(subjects: Subject[], calendarId: string, text: string, own = false): Subject | undefined {
  const fits = (s: Subject) => !s.archived && (!s.rule.calendarIds.length || s.rule.calendarIds.includes(calendarId))
  return subjects.find((s) => matchesSubject(s, calendarId, text)) ?? (own ? (subjects.find((s) => fits(s) && saysAlias(text, s)) ?? longest(subjects.filter((s) => fits(s) && saysName(text, s)))) : undefined)
}

/**
 * What kind of event it is, from its title. Only when that says nothing, from a line of the description
 * that is a label, like "Type: Lecture". The rest is prose and rooms: a lecture in the exam hall is no exam.
 */
function kindOf(title: string, description = ''): Category {
  const labels = description.split(/[\n;|]|,(?=\s*\p{L}[\p{L} ]*:)/u).filter((line) => !line.includes('://') && line.trim().split(/\s+/).length <= 3)
  return [title, ...labels].map(classifyText).find((c) => c !== 'other') ?? 'other'
}

/** Category of an event that belongs to `subject` (or to no subject). */
export function categorize(title: string, subject?: Subject, description = ''): Category {
  // "Group theory" is no group: the name of the class says nothing about the event.
  const rest = subject && subject.name.trim().length > 3 ? title.replace(wholeWord(subject.name), ' ') : title
  const plain = rest === title ? 'other' : kindOf(rest, description)
  const general = plain !== 'other' || (rest !== title && subject?.rule.countUnlabeled) ? plain : kindOf(title, description)
  const text = `${title}\n${description}`
  if (!subject) return general
  const r = subject.rule
  if (r.excludeWords.some((w) => hasWord(text, w))) return general === 'lecture' ? 'other' : general
  if (r.lectureWords.some((w) => hasWord(text, w))) return 'lecture'
  if (general === 'other' && r.countUnlabeled) return 'lecture'
  return general
}

// ---- Suggesting subjects from a feed ----------------------------------------

export interface SubjectSuggestion {
  code: string
  name: string
  events: number
  lectures: number
}

// "COMP2200", "COMP30024", "BIO101A", and "CS 101" when the word is not one that often has a number.
const NOT_A_CODE = 'LEC|TUT|SEC|SECT|SECTION|SEM|TERM|ROOM|ROM|LAB|GRP|GROUP|WEEK|UKE|KAP|NR|KL|ISO|PIN|TLF|TEL'
const CODE_RE = new RegExp(`(?<![\\p{L}\\p{N}])(\\p{Lu}{2,8}\\d{3,5}\\p{Lu}?|(?!(?:${NOT_A_CODE})[ -])\\p{Lu}{2,5}[ -](?!20[12]\\d)\\d{3,4}\\p{Lu}?)(?![\\p{L}\\p{N}])`, 'gu')

export function findCourseCodes(text: string): string[] {
  return [...text.matchAll(CODE_RE)].map((m) => m[1])
}

/** Guess a readable course name from a title like "MATH2100 Matematikk 3 - Forelesning". */
export function guessName(title: string, code: string): string {
  const bare = title.replace(/\([^)]*\)/g, ' ')
  const parts = partsOf(bare)
  const names = parts.filter((p) => !isLabel(p) && kindIn(p) !== 'exam')
  // With "Lecture" in a part of its own, "Group dynamics" is the name as it stands.
  if (names.length && parts.some((p) => isLabel(p) && kindIn(p) !== 'seminar')) return tidy(names.join(' ').replace(code, ' '))
  let s = title.replace(code, ' ')
  for (const [, words] of DEFAULT_WORDS) {
    for (const w of words) s = s.replace(new RegExp(`(^|[^\\p{L}])${w}[\\p{L}]*`, 'giu'), '$1')
  }
  return tidy(s)
}

function tidy(name: string): string {
  const s = name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[-–—:|/,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length >= 3 && s.length <= 60 ? s : ''
}

export function suggestSubjects(items: { title: string; description?: string; repeats?: boolean }[], existing: Subject[]): SubjectSuggestion[] {
  const found = new Map<string, SubjectSuggestion & { names: Map<string, number>; repeats?: boolean }>()
  for (const it of items) {
    const text = `${it.title}\n${it.description ?? ''}`
    for (const code of new Set(findCourseCodes(text))) {
      let s = found.get(code)
      if (!s) found.set(code, (s = { code, name: '', events: 0, lectures: 0, names: new Map() }))
      s.events++
      // One repeating entry is a whole term of lectures.
      s.repeats ||= it.repeats
      if (kindOf(it.title, it.description) === 'lecture') s.lectures++
      const n = guessName(it.title, code)
      if (n) s.names.set(n, (s.names.get(n) ?? 0) + 1)
    }
  }
  const known = new Set(existing.flatMap((s) => [s.code, ...s.rule.match]).map((c) => spellings(c).joined.toUpperCase()))
  return [...found.values()]
    .filter((s) => !known.has(spellings(s.code).joined.toUpperCase()) && (s.events >= 2 || s.repeats))
    .map(({ names, repeats: _, ...s }) => ({ ...s, name: [...names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '' }))
    .sort((a, b) => b.events - a.events)
}

// ---- Lecture backlog --------------------------------------------------------

export interface SubjectStats {
  subjectId: string
  /** Lectures in the calendar, or the number the user typed in if that is larger. */
  total: number
  held: number
  reviewed: number
  /** None are in the calendar, so the student counts them. When each is held is not known. */
  counted: boolean
  /** What `reviewed` is out of: those held, or all of them when they are counted. */
  outOf: number
  /** Held but not yet reviewed, oldest first. */
  backlog: Occurrence[]
  upcoming: Occurrence[]
}

export function isReviewed(o: Occurrence, subject: Subject | undefined, now: number): boolean {
  return o.done || (!!subject?.autoAttend && o.end <= now)
}

export function subjectStats(subject: Subject, occurrences: Occurrence[], now: number, termStart?: number): SubjectStats {
  const lectures = occurrences
    .filter((o) => o.subjectId === subject.id && o.category === 'lecture' && (termStart === undefined || o.start >= termStart))
    .sort((a, b) => a.start - b.start)
  const held = lectures.filter((o) => o.end <= now)
  if (!lectures.length) {
    const total = Math.max(0, subject.totalLectures ?? 0)
    const reviewed = Math.max(0, Math.min(subject.lecturesDone ?? 0, total))
    return { subjectId: subject.id, total, held: reviewed, reviewed, counted: true, outOf: total, backlog: [], upcoming: [] }
  }
  return {
    subjectId: subject.id,
    total: Math.max(subject.totalLectures ?? 0, lectures.length),
    held: held.length,
    counted: false,
    outOf: held.length,
    // One ticked ahead of time counts once it has been.
    reviewed: held.filter((o) => isReviewed(o, subject, now)).length,
    backlog: held.filter((o) => !isReviewed(o, subject, now)),
    upcoming: lectures.filter((o) => o.end > now)
  }
}
