// A sheet of paper: what a written line means, and what typing, Enter, Backspace,
// a paste and a toggle do to it. Nothing here knows about the screen.
//
// The text stays plain all the way through. A box to tick is "[ ] ", a list is "- ",
// and a line keeps the exact characters it was written with, so any text read here
// and written back comes out character for character the same. `src/core/notes.ts`
// reads the same marks from this file.

export type Mark = 'plain' | 'list' | 'tick'

export interface Line {
  kind: Mark
  /** The characters the mark is written with, as they stand: '', '- ', '  [x] '. */
  mark: string
  /** Only a line with a box. */
  done: boolean
  /** The words after the mark. */
  text: string
}

/** A place in the text: which line, and how far into its words. */
export interface Spot {
  line: number
  at: number
}
export interface Span {
  from: Spot
  to: Spot
}

/** Lines after a change, and where the caret belongs. `end` marks the far end of a selection. */
export interface Edit {
  lines: Line[]
  caret: Spot
  end?: Spot
}

/** A box to tick, with an optional dash before it. */
export const TICK = /^(\s*(?:[-*]\s+)?)\[([ xX]?)\]\s+/
/** Any line that is already a list of some kind. */
export const LIST = /^\s*(?:[-*]\s|\[[ xX]?\]\s)/
const BULLET = /^\s*[-*]\s+/
const BOX = /\[([ xX]?)\]/

const put = <T>(list: T[], at: number, value: T): T[] => {
  const out = list.slice()
  out[at] = value
  return out
}

export const plainLine = (text = ''): Line => ({ kind: 'plain', mark: '', done: false, text })

export function readLine(raw: string): Line {
  const tick = TICK.exec(raw)
  if (tick) return { kind: 'tick', mark: tick[0], done: /x/i.test(tick[2]), text: raw.slice(tick[0].length) }
  const list = BULLET.exec(raw)
  if (list) return { kind: 'list', mark: list[0], done: false, text: raw.slice(list[0].length) }
  return plainLine(raw)
}

export const writeLine = (line: Line): string => line.mark + line.text
export const readText = (text: string): Line[] => text.split('\n').map(readLine)
export const writeText = (lines: Line[]): string => lines.map(writeLine).join('\n')

/** Ticks a box or empties it, leaving everything else about the line alone. */
export const setDone = (line: Line, done: boolean): Line =>
  line.kind === 'tick' ? { ...line, done, mark: line.mark.replace(BOX, `[${done ? 'x' : ' '}]`) } : line

/** Puts a mark on a line or takes it off. `shift` is how far the caret moves with the words. */
export function setMark(line: Line, kind: Mark): { line: Line; shift: number } {
  if (kind === line.kind) return { line, shift: 0 }
  const wasPlain = line.kind === 'plain'
  const lead = /^[ \t]*/.exec(wasPlain ? line.text : line.mark)![0]
  const words = wasPlain ? line.text.slice(lead.length) : line.text
  const text = kind === 'plain' ? lead + words : words
  const done = kind === 'tick' && line.done
  const mark = kind === 'plain' ? '' : kind === 'list' ? `${lead}- ` : `${lead}[${done ? 'x' : ' '}] `
  return { line: { kind, mark, done, text }, shift: text.length - line.text.length }
}

/** The text a selection covers. A line taken whole brings its mark along. */
export function sliceText(lines: Line[], { from, to }: Span): string {
  const some = lines.slice(from.line, to.line + 1)
  return some
    .map((line, i) => {
      const text = i === some.length - 1 ? line.text.slice(0, to.at) : line.text
      return i === 0 && from.at > 0 ? text.slice(from.at) : line.mark + text
    })
    .join('\n')
}

/** Puts text, already cut into lines, where something was marked. */
export function replace(lines: Line[], { from, to }: Span, insert: string[]): Edit {
  const first = lines[from.line]
  const head = first.text.slice(0, from.at)
  const tail = lines[to.line].text.slice(to.at)
  const fresh = insert.map((s, i) => (i ? readLine(s) : { ...first, text: head + s }))
  // Several lines dropped at the very start of a line of their own keep their own marks.
  if (insert.length > 1 && !head && first.kind === 'plain') fresh[0] = readLine(insert[0])
  // Writing over a whole line and on into the next one starts that line again.
  else if (!head && insert[0] && to.line > from.line) fresh[0] = readLine(insert[0])
  const last = fresh.length - 1
  const at = fresh[last].text.length
  fresh[last] = { ...fresh[last], text: fresh[last].text + tail }
  return { lines: [...lines.slice(0, from.line), ...fresh, ...lines.slice(to.line + 1)], caret: { line: from.line + last, at } }
}

/** "- " and "[ ] " at the start of a line turn into the mark they stand for. */
export function shape(lines: Line[], caret: Spot): Edit {
  const line = lines[caret.line]
  const read = readLine(line.text)
  const grew = read.kind === 'tick' ? line.kind !== 'tick' : read.kind === 'list' && line.kind === 'plain'
  if (!grew || caret.at < read.mark.length) return { lines, caret }
  return { lines: put(lines, caret.line, read), caret: { line: caret.line, at: caret.at - read.mark.length } }
}

/** Enter: a list carries on, an empty item ends it, and anything marked is split. */
export function enter(lines: Line[], { from, to }: Span): Edit {
  const line = lines[from.line]
  const flat = from.line === to.line && from.at === to.at
  if (flat && line.kind !== 'plain' && !line.text.trim()) {
    const { line: next, shift } = setMark(line, 'plain')
    return { lines: put(lines, from.line, next), caret: { line: from.line, at: Math.max(0, from.at + shift) } }
  }
  const cut = replace(lines, { from, to }, ['', ''])
  if (line.kind === 'plain') return cut
  const at = cut.caret.line
  const out = cut.lines.slice()
  if (from.at > 0) {
    // The next line carries the list on, with nothing ticked yet.
    out[at] = setMark({ ...out[at], done: false }, line.kind).line
  } else {
    // Enter before the words pushes the item down and leaves an empty one above it.
    out[at] = setMark({ ...out[at], done: line.done }, line.kind).line
    out[at - 1] = setDone(out[at - 1], false)
  }
  return { lines: out, caret: { line: at, at: 0 } }
}

/** Backspace at the very start of a marked line takes the mark off instead of joining lines. */
export function unmark(lines: Line[], caret: Spot): Edit {
  const { line, shift } = setMark(lines[caret.line], 'plain')
  return { lines: put(lines, caret.line, line), caret: { line: caret.line, at: Math.max(0, caret.at + shift) } }
}

/** Makes the marked lines a list, or takes the marks off when they all have one. */
export function toggle(lines: Line[], { from, to }: Span, kind: 'list' | 'tick', titled = false): Edit {
  // On the title of a note the list starts under it, never on it.
  if (titled && to.line === 0 && lines[0].kind === 'plain' && lines[0].text.trim()) {
    const made = setMark(plainLine(), kind).line
    return { lines: [lines[0], made, ...lines.slice(1)], caret: { line: 1, at: 0 } }
  }
  const some = lines.slice(from.line, to.line + 1)
  const want: Mark = some.every((l) => l.kind === kind) ? 'plain' : kind
  const out = lines.slice()
  let head = 0
  let foot = 0
  for (let i = from.line; i <= to.line; i++) {
    const { line, shift } = setMark(out[i], want)
    out[i] = line
    if (i === from.line) head = shift
    if (i === to.line) foot = shift
  }
  return { lines: out, caret: { line: from.line, at: Math.max(0, from.at + head) }, end: { line: to.line, at: Math.max(0, to.at + foot) } }
}

/** The line to draw as a title: the first line with words, when more follows it. -1 when there is none. */
export function titleAt(raw: string[]): number {
  let end = raw.length
  while (end > 0 && !raw[end - 1].trim()) end--
  if (end <= 1) return -1
  const full = (i: number) => {
    while (i < end && !raw[i].trim()) i++
    return i
  }
  const top = full(0)
  const first = raw[top].trim()
  return full(top + 1) < end && first.length <= 90 && !LIST.test(first) ? top : -1
}

// ---- One step back is one stretch of writing, not one letter ----

/** What a change was, so that letter after letter folds into one step back and a paste does not. */
export type Doing = 'type' | 'delete' | 'drag' | 'line' | 'mark' | 'tick' | 'paste'

export interface Step {
  lines: Line[]
  caret: Spot
}
export interface History {
  past: Step[]
  future: Step[]
  last: Doing | ''
  when: number
}

/** Letters and rubbing out fold together while they keep coming; everything else stands alone. */
const folds = (doing: Doing) => doing === 'type' || doing === 'delete' || doing === 'drag'
const PAUSE = 900

export const noHistory = (): History => ({ past: [], future: [], last: '', when: 0 })

/** Keeps where the text stood before a change. `now` is a clock reading in milliseconds. */
export function remember(history: History, before: Step, doing: Doing, now: number): History {
  const same = folds(doing) && history.last === doing && now - history.when <= PAUSE
  return {
    past: same ? history.past : [...history.past, before],
    future: same ? history.future : [],
    last: doing,
    when: now
  }
}

/** One step back, or forward when `ahead` is set. null when there is nothing left. */
export function step(history: History, now: Step, ahead = false): { history: History; step: Step } | null {
  const from = ahead ? history.future : history.past
  if (!from.length) return null
  const taken = from[from.length - 1]
  const rest = from.slice(0, -1)
  const other = [...(ahead ? history.past : history.future), now]
  return {
    history: { past: ahead ? other : rest, future: ahead ? rest : other, last: '', when: 0 },
    step: taken
  }
}

// ---- Words worth lighting up ----

const LETTERS: Record<string, string> = { ø: 'o', æ: 'ae', ß: 'ss' }

/** Lower case and without accents, so "oving" lights up "Øving". The one rule, used by the desk too. */
export const fold = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[øæß]/g, (c) => LETTERS[c])

export const WORD = /[\p{L}\p{N}]+/gu
export const TOPIC = /(^|[\s(])#(?=[\p{L}\p{N}_-]*\p{L})([\p{L}\p{N}_-]+)/gu
export const URL = /\bhttps?:\/\/[^\s<>"]+/g
