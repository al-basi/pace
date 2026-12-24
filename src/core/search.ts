// Finds things by what is written in them: notes, to-dos, hand-ins, classes,
// events and announcements. Every word has to match, in any order.

import { fullName } from './subjects'
import { fold, joinedHit, wordHit, wordsIn } from './desk'
import { pageName } from './pages'
import { bareLine } from './paper'
import type { CanvasAnnouncement } from './canvas'
import type { Doc, Occurrence } from './types'

export type Hit = {
  id: string
  title: string
  /** The line that matched, when that was not the title. */
  text?: string
  subjectId?: string
  score: number
} & ({ kind: 'note' | 'class' } | { kind: 'todo'; done: boolean } | { kind: 'handIn'; at: number; done: boolean } | { kind: 'event'; at: number; allDay: boolean; color: string } | { kind: 'news' | 'exam'; at: number })

/**
 * A word that is spelled wrong, or only half typed, still counts. It never beats one that
 * is really there. Three letters or fewer can only count by being there, which the text
 * was already looked through for, so they never come this far.
 */
const misspelled = (word: string, written: string[]) => {
  if (word.length <= 3) return 0
  let best = 0
  written.forEach((w, i) => (best = Math.max(best, wordHit(word, w), i ? joinedHit(word, written[i - 1], w) : 0)))
  return best > 0.4 ? best : 0
}

/** 0 = not found. The start of the text beats the start of a word, which beats the middle of one. */
function rate(words: string[], title: string, more = ''): number {
  const [a, b] = [fold(title), fold(more)]
  // Cut into words only if a word has to be looked for by its spelling, and then only once.
  let written: string[] | null = null
  let total = 0
  for (const w of words) {
    const i = a.indexOf(w)
    const startsWord = i >= 0 && (i === 0 || new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(a))
    const points = i === 0 ? 5 : startsWord ? 4 : i > 0 ? 2 : b.includes(w) ? 1 : misspelled(w, (written ??= wordsIn(`${a} ${b}`)))
    if (!points) return 0
    total += points
  }
  return total / words.length
}

const lineWith = (text: string, words: string[]) => text.split('\n').find((l) => words.some((w) => fold(l).includes(w)))?.trim()

export interface SearchIn {
  doc: Pick<Doc, 'notes' | 'todos' | 'subjects'>
  occurrences: Occurrence[]
  announcements?: (CanvasAnnouncement & { subjectId?: string })[]
  now: number
}

export function search(query: string, { doc, occurrences, announcements = [], now }: SearchIn, limit = 12): Hit[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const hits: Hit[] = []
  const className = new Map(doc.subjects.map((s) => [s.id, [s.alias, s.code, s.name].filter(Boolean).join(' ')]))
  const add = (hit: Hit) => hit.score > 0 && hits.push(hit)

  for (const s of doc.subjects) {
    // The name of a class finds the class first, then what belongs to it.
    const score = Math.max(rate(words, s.code, s.name), rate(words, s.name, s.code), s.alias ? rate(words, s.alias, `${s.code} ${s.name}`) : 0)
    add({ kind: 'class', id: s.id, title: fullName(s), subjectId: s.id, score: score && score + (s.archived ? 0 : 1.5) })
    if (s.examAt && !s.archived) add({ kind: 'exam', id: s.id, title: 'Exam', subjectId: s.id, at: s.examAt, score: rate(words, 'Exam', className.get(s.id)) - (s.examAt < now ? 0.6 : 0) })
    for (const d of s.deadlines) add({ kind: 'handIn', id: d.id, title: d.title, subjectId: s.id, at: d.dueAt, done: !!d.done, score: rate(words, d.title, className.get(s.id)) - (d.done ? 0.5 : 0) })
  }
  for (const n of doc.notes) {
    const [first, ...rest] = n.text.trim().split('\n')
    const score = rate(words, first, `${rest.join('\n')} ${className.get(n.subjectId ?? '') ?? ''}`)
    const line = score ? lineWith(rest.join('\n'), words) : undefined
    // A page is a thing the student built and keeps coming back to, so it answers before a passing note.
    const lead = pageName(n.text) === undefined ? 0.4 : 1.2
    // Shown as words alone: a mark the student wrote is never read out as characters here.
    add({ kind: 'note', id: n.id, title: bareLine(first), ...(line ? { text: bareLine(line) } : {}), subjectId: n.subjectId, score: score && score + lead })
  }
  for (const x of doc.todos) add({ kind: 'todo', id: x.id, title: x.title, subjectId: x.subjectId, done: !!x.doneAt, score: rate(words, x.title, className.get(x.subjectId ?? '')) - (x.doneAt ? 0.5 : 0) })
  for (const a of announcements) add({ kind: 'news', id: a.id, title: a.title, subjectId: a.subjectId, at: a.postedAt, score: rate(words, a.title, className.get(a.subjectId ?? '')) - 0.3 })

  // A weekly lecture is one thing to find: the next time it is on, or else the last.
  const events = new Map<string, Occurrence>()
  for (const o of occurrences) {
    const key = `${o.title}|${o.calendarId}`
    const had = events.get(key)
    const better = !had || (o.end > now ? had.end <= now || o.start < had.start : had.end <= now && o.start > had.start)
    if (better) events.set(key, o)
  }
  const answer = (o: Occurrence) => {
    const about = `${o.location ?? ''} ${className.get(o.subjectId ?? '') ?? ''}`
    // The line of its notes is shown only for a word that is nowhere else in the answer.
    const seen = fold(`${o.label} ${about}`)
    const line = o.notes && lineWith(o.notes, words.filter((w) => !seen.includes(w)))
    const score = rate(words, o.label, `${about} ${o.notes ?? ''}`) - (o.end <= now ? 0.6 : 0)
    return { line, hit: { kind: 'event', id: o.key, title: o.label, ...(line ? { text: bareLine(line) } : {}), subjectId: o.subjectId, at: o.start, allDay: o.allDay, color: o.color, score } satisfies Hit }
  }
  // What was written on one time of it is found on that time, or it could not be found at all.
  const said = new Set<string>()
  for (const [key, o] of events) {
    said.add(`${key}|${o.notes ?? ''}`)
    add(answer(o).hit)
  }
  for (const o of occurrences) {
    const key = `${o.title}|${o.calendarId}|${o.notes}`
    if (!o.notes || said.has(key)) continue
    said.add(key)
    const { line, hit } = answer(o)
    if (line) add(hit)
  }

  const far = (h: Hit) => ('at' in h ? Math.abs(h.at - now) : 0)
  return hits.sort((a, b) => b.score - a.score || far(a) - far(b)).slice(0, limit)
}
