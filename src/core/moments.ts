// What waits for a moment rather than a date: "ask about 3b in the exercise class" belongs to
// the next exercise class, whenever that is. Not done when it is over, it waits for the one after.
//
// The words looked for are the names of the student's own events, so this works in any
// language. A guess is only ever offered. It is shown before anything is saved.

import { fold, stem, wordsIn } from './desk'
import { shortTitle, isKindWord } from './subjects'
import type { Category, ID, Moment, Occurrence, Subject, Todo } from './types'
import { inAny } from './views'

const sameTitle = (a: string, b: string) => fold(a).trim() === fold(b).trim()

export const isMoment = (m: Moment, o: Occurrence): boolean =>
  !o.allDay && ('subjectId' in m ? o.subjectId === m.subjectId && o.category === m.category : [o, ...(o.copies ?? [])].some((c) => c.calendarId === m.calendarId && sameTitle(c.title, m.title)))

/** The one that is on, or else the next. Nothing when the calendar holds no more of them. */
export function nextOf(m: Moment, occurrences: Occurrence[], now: number): Occurrence | undefined {
  let best: Occurrence | undefined
  for (const o of occurrences) if (o.end > now && isMoment(m, o) && (!best || o.start < best.start)) best = o
  return best
}

/** Finds the next one of a moment, in the calendar of whoever asks. */
export type NextOf = (m: Moment) => Occurrence | undefined

/** The to-dos to have at hand in an event: those that wait for it, when it is the next of its kind. */
export const waitingFor = (o: Occurrence, todos: Todo[], next: NextOf): Todo[] => todos.filter((x) => x.waits && !x.doneAt && !x.dueOn && isMoment(x.waits, o) && next(x.waits)?.key === o.key)

/** The events a student goes to: none of a hidden calendar, and none of a kind their class leaves out. */
export function attended(occurrences: Occurrence[], calendars: { id: ID; visible: boolean }[], subjects: Subject[]): Occurrence[] {
  const shown = new Set(calendars.filter((c) => c.visible).map((c) => c.id))
  const by = new Map(subjects.map((s) => [s.id, s]))
  return occurrences.filter((o) => {
    const s = o.subjectId ? by.get(o.subjectId) : undefined
    return inAny(shown, o) && !s?.archived && !s?.hide?.includes(o.category)
  })
}

const KINDS: Record<Category, string> = { lecture: 'lecture', exercise: 'exercise class', lab: 'lab', seminar: 'seminar', exam: 'exam', study: 'study session', other: 'event' }

/** What it was waiting for, when the calendar holds no more of them to take the name from. */
export const goneName = (m: Moment): string => ('title' in m ? m.title : KINDS[m.category])

/** The line says it already: "Ask about 3b in the exercise class" needs no "Exercise class" under it. */
export const saysMoment = (line: string, name: string): boolean => {
  const said = wordsIn(line)
  return wordsIn(name).every((w) => said.some((x) => same(w, x)))
}

/** What the moment is called beside the mark of its class: "Exercise class", "Work at the café". */
export function momentName(m: Moment, next: Occurrence, subjects: Subject[]): string {
  if ('title' in m) return m.title
  const s = subjects.find((x) => x.id === m.subjectId)
  const short = shortTitle(next.title, s)
  if (!s?.code || !short.toLowerCase().startsWith(s.code.toLowerCase())) return short
  const rest = short.slice(s.code.length).replace(/^[\s\-–—:,|·]+/, '')
  return rest ? rest[0].toUpperCase() + rest.slice(1) : short
}

/** The same word, or with an ending on it: "lab" and "labben", "class" and "classes". */
const same = (name: string, said: string) => said === name || stem(said) === stem(name) || (name.length > 2 && said.startsWith(name) && said.length - name.length <= 3)

/**
 * Words written with a capital inside the line, where only a name has one. The word a title
 * begins with is none of them: German and its like give every noun a capital, so "Treffen mit
 * Frau Weber" would lend its "Treffen" to every line that says the word.
 */
const namesIn = (text: string): Set<string> => new Set([...text.matchAll(/(?<=[\p{L}\p{N},;:.)]\s+)\p{Lu}\p{L}{2,}/gu)].map((m) => fold(m[0])))

/** An event as it is asked for: the words of its name, without its class. */
interface Kind {
  moment: Moment
  subjectId?: ID
  words: string[]
  names: Set<string>
}

function kinds(occurrences: Occurrence[], subjects: Subject[], now: number): Kind[] {
  const out = new Map<string, Kind>()
  for (const o of occurrences) {
    if (o.allDay || o.end <= now) continue
    const s = o.subjectId ? subjects.find((x) => x.id === o.subjectId) : undefined
    const key = s ? `${s.id} ${o.category} ${fold(o.title)}` : `${o.calendarId} ${fold(o.title)}`
    if (out.has(key)) continue
    const own = new Set(s ? wordsIn(`${s.alias && !isKindWord(s.alias) ? s.alias : ''} ${s.code} ${s.name}`) : [])
    // Groups, rooms and what stands in brackets are not what anybody calls it.
    const words = wordsIn(shortTitle(o.title, s).replace(/\([^)]*\)/g, ' ')).filter((w) => !own.has(w) && !/\d/.test(w))
    if (!words.length) continue
    out.set(key, {
      moment: s ? { subjectId: s.id, category: o.category } : { calendarId: o.calendarId, title: o.title },
      ...(s ? { subjectId: s.id } : {}),
      words,
      // A title of one word stands for itself, so it counts as a name of its own.
      names: s ? new Set() : namesIn(words.length === 1 ? `x ${o.title}` : o.title)
    })
  }
  return [...out.values()]
}

export const keyOf = (m: Moment) => ('subjectId' in m ? `${m.subjectId} ${m.category}` : `${m.calendarId} ${fold(m.title)}`)

/**
 * German and Dutch put the verb last: "3b in der Übung fragen", "3b in het college vragen". Both
 * write compounds as one word, so what stands between "in the" and that verb is a place and never
 * half of another thing, as it would be in "in the lab report".
 */
const VERB_LAST = /(?<!\p{L})(?:im|beim|in (?:der|dem|den|het)|bei (?:der|dem|den)|bij (?:de|het))\s+(\p{L}+)\s+\p{L}+\s*[.!?]?\s*$/iu

/**
 * The moments a line may wait for. One is a guess to show, several are a question: two classes
 * have a lab, and only the student knows which. A wrong one costs more than none, since the thing
 * would lie under an event it has nothing to do with. So the line has to say the event's whole
 * name, or a person's name that is in it.
 */
export function guessMoments(text: string, occurrences: Occurrence[], subjects: Subject[], now: number, subjectId?: ID): Moment[] {
  const said = wordsIn(text.replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, ' '))
  if (said.length < 2) return []
  const all = kinds(occurrences, subjects, now)
  const each = (list: Kind[]): Moment[] => {
    const mine = subjectId ? list.filter((k) => k.subjectId === subjectId) : []
    return [...new Map((mine.length ? mine : list).map((k) => [keyOf(k.moment), k.moment])).values()]
  }
  const last = VERB_LAST.exec(text)
  const places = [said[said.length - 1], ...(last ? wordsIn(last[1]) : [])]
  const whole = all.filter((k) =>
    // One word alone is as often about the thing as about the event: "lab report 4" is not for
    // the lab. At the end of the line it is where you will be: "bring the goggles to the lab".
    k.words.length === 1 ? places.some((w) => same(k.words[0], w)) : k.words.every((w) => said.some((x) => same(w, x)))
  )
  if (whole.length) return each(whole)
  const named = namesIn(text)
  return each(all.filter((k) => [...k.names].some((n) => named.has(n))))
}
