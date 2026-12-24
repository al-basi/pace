// A sheet of paper: what a written line means, and what typing, Enter, Backspace,
// a paste and a toggle do to it. Nothing here knows about the screen.
//
// The text stays plain all the way through. A box to tick is "[ ] ", a list is "- ",
// and a line keeps the exact characters it was written with, so any text read here
// and written back comes out character for character the same. `src/core/notes.ts`
// reads the same marks from this file.

export type Mark = 'plain' | 'list' | 'tick' | 'head' | 'quote' | 'number' | 'rule'

export interface Line {
  kind: Mark
  /** The characters the mark is written with, as they stand: '', '- ', '  [x] ', '## '. */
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
export const LIST = /^\s*(?:[-*]\s|\[[ xX]?\]\s|\d{1,3}[.)]\s)/
const BULLET = /^\s*[-*]\s+/
const BOX = /\[([ xX]?)\]/
/** "# " to "###### ". A heading needs the space: "#topic" stays a topic. */
const HEAD = /^(#{1,6})[ \t]+/
/** "> " at the start. ">word" is an arrow someone wrote, not a quote. */
const QUOTE = /^(\s*>)[ \t]+/
/** "1. " or "1) ". Three digits at most, so "1995. I was born" keeps its full stop. */
const NUMBER = /^(\s*)(\d{1,3})([.)])[ \t]+/
/** Three dashes alone on a line: a line drawn across the paper. */
const RULE = /^-{3,}$/
/** A line with a shape of its own is never read as the title of a note. */
const NOT_TITLE = /^(?:\s*>[ \t]|-{3,}$)/

const put = <T>(list: T[], at: number, value: T): T[] => {
  const out = list.slice()
  out[at] = value
  return out
}

export const plainLine = (text = ''): Line => ({ kind: 'plain', mark: '', done: false, text })

export function readLine(raw: string): Line {
  const tick = TICK.exec(raw)
  if (tick) return { kind: 'tick', mark: tick[0], done: /x/i.test(tick[2]), text: raw.slice(tick[0].length) }
  const worn = (kind: Mark, m: RegExpExecArray | null): Line | null => (m ? { kind, mark: m[0], done: false, text: raw.slice(m[0].length) } : null)
  return (
    worn('list', BULLET.exec(raw)) ??
    worn('number', NUMBER.exec(raw)) ??
    worn('head', HEAD.exec(raw)) ??
    worn('quote', QUOTE.exec(raw)) ??
    worn('rule', RULE.exec(raw)) ??
    plainLine(raw)
  )
}

/** How large a heading is: 1, 2 or 3. A deeper one is drawn like the third. 0 on any other line. */
export const levelOf = (line: Line): number => (line.kind === 'head' ? Math.min(3, /^#+/.exec(line.mark)![0].length) : 0)

/** How far a line stands in: two spaces, or one tab, to a step. */
export const depthOf = (line: Line): number => Math.floor(/^[ \t]*/.exec(line.mark)![0].replace(/\t/g, '  ').length / 2)

export const writeLine = (line: Line): string => line.mark + line.text
export const readText = (text: string): Line[] => text.split('\n').map(readLine)
export const writeText = (lines: Line[]): string => lines.map(writeLine).join('\n')

/** Ticks a box or empties it, leaving everything else about the line alone. */
export const setDone = (line: Line, done: boolean): Line =>
  line.kind === 'tick' ? { ...line, done, mark: line.mark.replace(BOX, `[${done ? 'x' : ' '}]`) } : line

/** Puts a mark on a line or takes it off. `shift` is how far the caret moves with the words. */
export function setMark(line: Line, kind: 'plain' | 'list' | 'tick'): { line: Line; shift: number } {
  if (kind === line.kind) return { line, shift: 0 }
  const wasPlain = line.kind === 'plain'
  const lead = /^[ \t]*/.exec(wasPlain ? line.text : line.mark)![0]
  const words = wasPlain ? line.text.slice(lead.length) : line.text
  const text = kind === 'plain' ? lead + words : words
  const done = kind === 'tick' && line.done
  const mark = kind === 'plain' ? '' : kind === 'list' ? `${lead}- ` : `${lead}[${done ? 'x' : ' '}] `
  // A line is what its characters say it is: "- [x] milk" is a box, not a dash, and taking the
  // quote off "> - milk" leaves a dash. It must stand so at once, not only when the note is opened again.
  const read = readLine(mark + text)
  return { line: read, shift: read.text.length - line.text.length }
}

/** The text a selection covers. A line taken whole brings its mark along. */
export function sliceText(lines: Line[], { from, to }: Span): string {
  const some = lines.slice(from.line, to.line + 1)
  // The first line brings its mark along only when the last line goes whole with it, which is when
  // rubbing the same words out takes that mark too. A line left standing keeps its mark, so copying
  // it as well would write it twice over when the words are put back.
  const whole = !from.at && to.at >= lines[to.line].text.length
  return some
    .map((line, i) => {
      const text = i === some.length - 1 ? line.text.slice(0, to.at) : line.text
      if (i > 0) return line.mark + text
      return from.at > 0 ? text.slice(from.at) : whole ? line.mark + text : text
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
  // Writing over whole lines starts the first one again. A line only partly written
  // over keeps the mark it was given: that mark was never picked out, so it stays.
  else if (!head && insert[0] && to.line > from.line && to.at >= lines[to.line].text.length) fresh[0] = readLine(insert[0])
  const last = fresh.length - 1
  // A line the caret leaves behind is read again, so it wears the mark its characters ask for.
  // The line the caret lands on is left to `shape`, which can move the caret with the mark.
  if (last > 0 && first.mark) fresh[0] = readLine(writeLine(fresh[0]))
  const at = fresh[last].text.length
  fresh[last] = { ...fresh[last], text: fresh[last].text + tail }
  return { lines: [...lines.slice(0, from.line), ...fresh, ...lines.slice(to.line + 1)], caret: { line: from.line + last, at } }
}

/** "- ", "[ ] ", "## ", "> ", "1. " and "---" at the start of a line turn into the mark they stand for. */
export function shape(lines: Line[], caret: Spot): Edit {
  const line = lines[caret.line]
  // The whole written line is read again, so not one character moves: only the mark grows or gives way.
  // A mark gives way when the words no longer let it stand: "---" with a letter after it is three dashes.
  const read = readLine(writeLine(line))
  const grew = read.mark.length - line.mark.length
  if (read.kind === line.kind || caret.at < grew) return { lines, caret }
  return { lines: put(lines, caret.line, read), caret: { line: caret.line, at: caret.at - grew } }
}

/** The mark the line under this one gets from Enter. '' when the shape does not carry on. */
export function carryOn(line: Line): string {
  if (line.kind === 'list' || line.kind === 'quote') return line.mark
  if (line.kind === 'tick') return line.mark.replace(BOX, '[ ]')
  if (line.kind === 'number') return line.mark.replace(NUMBER, (_m, lead: string, n: string, dot: string) => `${lead}${Number(n) + 1}${dot} `)
  // A heading and a line across stand alone: under them a student writes ordinary words.
  return ''
}

/** Enter: a list carries on, an empty item ends it, and anything marked is split. */
export function enter(lines: Line[], { from, to }: Span): Edit {
  const line = lines[from.line]
  const flat = from.line === to.line && from.at === to.at
  const on = carryOn(line)
  // An empty item ends the list. A heading or a line across keeps standing, and Enter writes under it.
  if (flat && on && !line.text.trim()) {
    const { line: next, shift } = setMark(line, 'plain')
    return { lines: put(lines, from.line, next), caret: { line: from.line, at: Math.max(0, from.at + shift) } }
  }
  const cut = replace(lines, { from, to }, ['', ''])
  if (line.kind === 'plain') return cut
  const at = cut.caret.line
  const out = cut.lines.slice()
  if (from.at === 0 && line.text) {
    // Enter before the words pushes the line down and leaves an empty one of the same shape above it.
    out[at] = { ...out[at], kind: line.kind, mark: line.mark, done: line.done }
    out[at - 1] = setDone(out[at - 1], false)
  } else if (on) {
    // The next line carries the list on, with nothing ticked yet.
    out[at] = { ...out[at], kind: line.kind, mark: on, done: false }
  }
  return { lines: out, caret: { line: at, at: 0 } }
}

/** The number to draw beside each numbered line: a run counts on from the number its first line was given. */
export function numbers(lines: Line[]): number[] {
  const out: number[] = []
  const run: number[] = []
  /** How far in the last line of a list stood, -1 when the last line was none. */
  let under = -1
  for (const line of lines) {
    const deep = depthOf(line)
    if (line.kind === 'number') {
      const seen = run[deep]
      run.length = deep + 1
      // A run that opens under a line of its own list starts at one; one that opens on its own keeps the number written.
      const first = deep > under && under >= 0 ? 1 : Number(/\d+/.exec(line.mark)![0])
      out.push((run[deep] = seen === undefined ? first : seen + 1))
      under = deep
      continue
    }
    out.push(0)
    // A bullet or a box ends the numbering it stands among; words under it end all of it. An empty line ends nothing.
    if (line.kind === 'list' || line.kind === 'tick') {
      run.length = deep
      under = deep
    } else if (line.text.trim() || line.kind === 'rule') {
      run.length = 0
      under = -1
    }
  }
  return out
}

/** Tab and Shift+Tab: the marked lines step in or out, two spaces at a time, and the words stay where they are. */
export function indent(lines: Line[], { from, to }: Span, by: 1 | -1): Edit | null {
  const nests = (line: Line) => line.kind === 'list' || line.kind === 'tick' || line.kind === 'number'
  if (!lines.slice(from.line, to.line + 1).some(nests)) return null
  // A line may not stand more than one step deeper than the line above it, so no item is left hanging.
  let over = 0
  for (let i = from.line - 1; i >= 0; i--) {
    if (!nests(lines[i])) break
    over = depthOf(lines[i]) + 1
    break
  }
  const room = by > 0 ? Math.max(0, over - depthOf(lines[from.line])) : Math.max(0, depthOf(lines[from.line]))
  if (!room) return null
  const out = lines.slice()
  for (let i = from.line; i <= to.line; i++) {
    const line = out[i]
    if (!nests(line)) continue
    const lead = /^[ \t]*/.exec(line.mark)![0]
    const deep = Math.max(0, depthOf(line) + by)
    out[i] = { ...line, mark: '  '.repeat(deep) + line.mark.slice(lead.length) }
  }
  return { lines: out, caret: from, end: to }
}

/**
 * Backspace at the very start of a marked line takes the mark off instead of joining lines, and the
 * line keeps how far it stood in. `whole` takes that away too, for a line rubbed out altogether:
 * what a cut takes away is then exactly what it copied, so putting it back writes nothing twice.
 */
export function unmark(lines: Line[], caret: Spot, whole = false): Edit {
  if (whole) return { lines: put(lines, caret.line, plainLine(lines[caret.line].text)), caret }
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

/** Ctrl+B and Ctrl+I: the mark goes round the words that are picked out, or comes off when it is already there. */
export function wrap(lines: Line[], { from, to }: Span, mark: string): Edit | null {
  // A line across is the whole line: it holds no words for a mark to go round.
  if (from.line !== to.line || lines[from.line].kind === 'rule') return null
  const text = lines[from.line].text
  let a = Math.min(from.at, to.at)
  let b = Math.max(from.at, to.at)
  // Marks must sit against the words: "** word **" is not bold anywhere.
  while (a < b && !text[a].trim()) a++
  while (b > a && !text[b - 1].trim()) b--
  const m = mark.length
  const at = (i: number) => text.slice(i, i + m) === mark
  const spot = (i: number): Spot => ({ line: from.line, at: i })
  const said = (body: string, start: number, end: number): Edit => ({
    lines: put(lines, from.line, { ...lines[from.line], text: body }),
    caret: spot(start),
    end: spot(end)
  })
  // Already marked, from just outside the words or from the marks themselves: the marks come off.
  if (a < b && at(a - m) && at(b)) return said(text.slice(0, a - m) + text.slice(a, b) + text.slice(b + m), a - m, b - m)
  if (b - a > 2 * m && at(a) && at(b - m)) return said(text.slice(0, a) + text.slice(a + m, b - m) + text.slice(b), a, b - 2 * m)
  const marked = text.slice(0, a) + mark + text.slice(a, b) + mark + text.slice(b)
  // With nothing picked out the marks are written empty and the caret waits between them.
  return said(marked, a + m, a === b ? a + m : b + m)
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
  return full(top + 1) < end && first.length <= 90 && !LIST.test(first) && !NOT_TITLE.test(first) ? top : -1
}

// ---- The marks inside a line ----

export type Shape = 'bold' | 'italic' | 'strike' | 'code' | 'link' | 'page'

export interface Shaped {
  kind: Shape
  /** The whole piece, the marks included. */
  from: number
  to: number
  /** The words inside. The mark characters are [from, open) and [close, to). */
  open: number
  close: number
  kids: Piece[]
  /** Where a link points. */
  href?: string
}
export type Piece = { kind: 'words'; from: number; to: number } | Shaped

const WORDY = /[\p{L}\p{N}]/u
/** Words without one of these characters can hold no shape at all, and are left alone at once. */
export const MARKED = /[*_~`[]/
/** "**" is tried before "*", so three stars are read from the outside in. */
const PAIRS: { mark: string; kind: Shape }[] = [
  { mark: '**', kind: 'bold' },
  { mark: '~~', kind: 'strike' },
  { mark: '*', kind: 'italic' },
  { mark: '_', kind: 'italic' }
]

/** The shape that opens at `i`, if it closes again before the end of `text`. */
function shapeAt(text: string, i: number): Shaped | null {
  const ch = text[i]
  if (ch === '`') {
    // What is inside a code mark is taken as it stands, marks and all.
    const end = text.indexOf('`', i + 2)
    if (end < 0) return null
    return { kind: 'code', from: i, to: end + 1, open: i + 1, close: end, kids: [{ kind: 'words', from: i + 1, to: end }] }
  }
  if (ch === '[') {
    // "[[Name]]" is the page of that name. What stands between the brackets is the name itself,
    // plain words with no mark read inside them, so the name on the screen is the name in the text.
    if (text[i + 1] === '[') {
      const shut = text.indexOf(']]', i + 2)
      const name = shut > 0 ? text.slice(i + 2, shut) : ''
      if (name.trim() && !/[[\]]/.test(name)) return { kind: 'page', from: i, to: shut + 2, open: i + 2, close: shut, kids: [{ kind: 'words', from: i + 2, to: shut }] }
    }
    // The first bracket that shuts is the one that counts, and the address must follow it at once.
    // Otherwise "[1] see [the notes](address)" would draw the whole line as one link.
    const shut = text.indexOf(']', i + 1)
    // With no words there is nothing to see or press: then every character stays in sight.
    if (shut < 0 || text[shut + 1] !== '(' || !text.slice(i + 1, shut).trim()) return null
    const end = text.indexOf(')', shut + 2)
    const href = end > 0 ? text.slice(shut + 2, end) : ''
    if (!href || /\s/.test(href)) return null
    return { kind: 'link', from: i, to: end + 1, open: i + 1, close: shut, kids: pieces(text.slice(0, shut), i + 1), href }
  }
  for (const { mark, kind } of PAIRS) {
    if (!text.startsWith(mark, i)) continue
    const body = i + mark.length
    // A mark that opens has words right after it, and "snake_case" is one word, not an italic.
    if (body >= text.length || !text[body].trim() || text[body] === mark[0] || (mark === '_' && WORDY.test(text[i - 1] ?? ''))) continue
    for (let j = body + 1; j + mark.length <= text.length; j++) {
      if (!text.startsWith(mark, j) || !text[j - 1].trim() || text[j - 1] === mark[0]) continue
      if (mark === '_' && WORDY.test(text[j + mark.length] ?? '')) continue
      return { kind, from: i, to: j + mark.length, open: body, close: j, kids: pieces(text.slice(0, j), body) }
    }
  }
  return null
}

/** A line's words cut into plain pieces and shaped ones. `from` is where `text` starts in the line. */
export function pieces(text: string, from = 0): Piece[] {
  if (!MARKED.test(text)) return from < text.length ? [{ kind: 'words', from, to: text.length }] : []
  const out: Piece[] = []
  let word = from
  const words = (end: number): void => {
    if (end > word) out.push({ kind: 'words', from: word, to: end })
  }
  for (let i = from; i < text.length; ) {
    const made = shapeAt(text, i)
    if (!made) {
      i++
      continue
    }
    words(i)
    out.push(made)
    i = word = made.to
  }
  words(text.length)
  return out
}

/** The words alone, with every mark inside them taken off. */
export function bare(text: string): string {
  const read = (list: Piece[]): string => list.map((p) => (p.kind === 'words' ? text.slice(p.from, p.to) : read(p.kids))).join('')
  return read(pieces(text))
}

/** A line that starts with none of these can wear no mark of its own. */
const MARKABLE = /^[\s\-*#>[\d]/

/** A whole written line as words alone, for a title or a short look where no shape can be drawn. */
export const bareLine = (raw: string): string => (MARKABLE.test(raw) || MARKED.test(raw) ? bare(readLine(raw).text) : raw)

// ---- Naming a page while you write ----

/**
 * What was picked out, with the marks round it. A mark that is folded away cannot be picked out, so
 * the browser stops short of it, and "**bold**" rubbed out would leave two stars nobody could see
 * before. A piece whose words are all taken goes whole. With `inner`, also when nothing but its own
 * words was picked out: without it those words can be written over and stay bold.
 */
export function withMarks(lines: Line[], { from, to }: Span, inner: boolean): Span {
  const grown = (line: number, start: number, end: number): [number, number] => {
    const grow = (list: Piece[]): void => {
      for (const p of list) {
        if (p.kind === 'words') continue
        grow(p.kids)
        if (start > p.open || end < p.close || !(inner || start <= p.from || end >= p.to)) continue
        start = Math.min(start, p.from)
        end = Math.max(end, p.to)
      }
    }
    grow(pieces(lines[line].text))
    return [start, end]
  }
  if (from.line === to.line) {
    if (from.at === to.at) return { from, to }
    const [start, end] = grown(from.line, from.at, to.at)
    return { from: { ...from, at: start }, to: { ...to, at: end } }
  }
  return { from: { ...from, at: grown(from.line, from.at, lines[from.line].text.length)[0] }, to: { ...to, at: to.at ? grown(to.line, 0, to.at)[1] : 0 } }
}

/** The "[[Name]]" pieces of a line, inside bold words and the like as well. Code and web addresses hold none. */
export const pageLinks = (list: Piece[]): Shaped[] => list.flatMap((p) => (p.kind === 'words' ? [] : p.kind === 'page' ? [p] : pageLinks(p.kids)))

/** A name being written after "[[": where the brackets stand, and what has been typed since. */
export interface Naming {
  from: number
  query: string
}

/**
 * The name the caret is writing, if it is writing one. "[[" opens a name until a bracket
 * closes it, so a name that already has its "]]" is left alone: there the student is editing
 * words, not asking for a page. Inside a web address, or inside the address of
 * "[words](address)", two brackets are characters like any other.
 */
export function naming(text: string, at: number): Naming | undefined {
  const head = text.slice(0, at)
  const from = head.lastIndexOf('[[')
  if (from < 0) return undefined
  const query = head.slice(from + 2)
  if (/[[\]]/.test(query)) return undefined
  const tail = text.slice(at)
  const shut = tail.indexOf(']]')
  if (shut >= 0 && !/[[\]]/.test(tail.slice(0, shut))) return undefined
  for (const m of text.matchAll(URL)) if (m.index <= from && from < m.index + m[0].length) return undefined
  // An address holds no space, so the brackets are in one only while no space stands between.
  const address = head.lastIndexOf('](')
  return address >= 0 && address < from && !/[)\s]/.test(head.slice(address + 2)) ? undefined : { from, query }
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
