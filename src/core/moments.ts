// What waits for a moment rather than a date: "ask about 3b in the exercise class" belongs to
// the next exercise class, whenever that is. Not done when it is over, it waits for the one after.
//
// The words looked for are the names of the student's own events, so this works in any
// language. A guess is only ever offered. It is shown before anything is saved.

import { fold, stem, wordsIn } from './desk'
import { shortTitle } from './subjects'
import type { Category, ID, Occurrence, Subject } from './types'

/** What is waited for. The day is worked out each time, so a moved event moves the thing with it. */
export type Moment = { subjectId: ID; category: Category } | { calendarId: ID; title: string }

const sameTitle = (a: string, b: string) => fold(a).trim() === fold(b).trim()

export const isMoment = (m: Moment, o: Occurrence): boolean =>
  !o.allDay && ('subjectId' in m ? o.subjectId === m.subjectId && o.category === m.category : o.calendarId === m.calendarId && sameTitle(o.title, m.title))

/** The one that is on, or else the next. Nothing when the calendar holds no more of them. */
export function nextOf(m: Moment, occurrences: Occurrence[], now: number): Occurrence | undefined {
  let best: Occurrence | undefined
  for (const o of occurrences) if (o.end > now && isMoment(m, o) && (!best || o.start < best.start)) best = o
  return best
}

/** The same word, or with an ending on it: "lab" and "labben", "class" and "classes". */
const same = (name: string, said: string) => said === name || stem(said) === stem(name) || (name.length > 2 && said.startsWith(name) && said.length - name.length <= 3)

/** Words written with a capital inside the line, where only a name has one. */
const namesIn = (text: string): Set<string> => new Set([...text.matchAll(/(?<=[\p{L}\p{N},;:)]\s+)\p{Lu}\p{L}{2,}/gu)].map((m) => fold(m[0])))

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
    const own = new Set(s ? wordsIn(`${s.code} ${s.name}`) : [])
    const words = wordsIn(shortTitle(o.title, s)).filter((w) => !own.has(w) && !/^\d+$/.test(w))
    if (!words.length) continue
    out.set(key, {
      moment: s ? { subjectId: s.id, category: o.category } : { calendarId: o.calendarId, title: o.title },
      ...(s ? { subjectId: s.id } : {}),
      words,
      names: s ? new Set() : namesIn(`x ${o.title}`)
    })
  }
  return [...out.values()]
}

const keyOf = (m: Moment) => ('subjectId' in m ? `${m.subjectId} ${m.category}` : `${m.calendarId} ${fold(m.title)}`)

/**
 * The moment a line waits for, or nothing. A wrong one costs more than none: the thing would lie
 * under an event it has nothing to do with. So the line has to say the event's whole name, or a
 * person's name that only one event has, and with two classes to choose from it chooses neither.
 */
export function guessMoment(text: string, occurrences: Occurrence[], subjects: Subject[], now: number, subjectId?: ID): Moment | undefined {
  const said = wordsIn(text.replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, ' '))
  if (said.length < 2) return undefined
  const all = kinds(occurrences, subjects, now)
  const one = (list: Kind[]): Moment | undefined => {
    const mine = subjectId ? list.filter((k) => k.subjectId === subjectId) : []
    const found = new Map((mine.length ? mine : list).map((k) => [keyOf(k.moment), k.moment]))
    return found.size === 1 ? [...found.values()][0] : undefined
  }
  const whole = all.filter((k) =>
    // One word alone is as often about the thing as about the event: "lab report 4" is not for
    // the lab. At the end of the line it is where you will be: "bring the goggles to the lab".
    k.words.length === 1 ? same(k.words[0], said[said.length - 1]) : k.words.every((w) => said.some((x) => same(w, x)))
  )
  if (whole.length) return one(whole)
  const named = namesIn(text)
  return one(all.filter((k) => [...k.names].some((n) => named.has(n))))
}
