// Thousands of random edits on random notes. Three things must always hold:
// the characters written are the characters read back, an edit touches only the
// lines it is given, and the caret stays inside the text.

import { describe, expect, it } from 'vitest'
import {
  carryOn,
  enter,
  indent,
  plainLine,
  readLine,
  readText,
  replace,
  setDone,
  shape,
  sliceText,
  toggle,
  unmark,
  wrap,
  writeLine,
  writeText,
  type Line,
  type Spot
} from '../src/core/paper'

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Marks, letters outside English, emoji and right-to-left text. */
const PARTS = [
  '',
  'milk',
  'Øving 3',
  '日本語のノート',
  'שלום עולם',
  'العربية',
  '🙂🙃 emoji',
  '**bold**',
  '*it*',
  '_x_',
  '~~out~~',
  '`code`',
  '[words](https://a.b)',
  'snake_case',
  'C# and #1',
  '2 * 3 * 4',
  '5 > 3',
  '1.5 kg',
  '- 5 degrees',
  '**',
  '*half',
  'a_b_c',
  '  '
]
const MARKS = ['', '- ', '* ', '[ ] ', '[x] ', '  - ', '  [ ] ', '# ', '## ', '###### ', '> ', '1. ', '12) ', '  3. ', '---']

function randomText(r: () => number): string {
  const n = 1 + Math.floor(r() * 6)
  const lines: string[] = []
  for (let i = 0; i < n; i++) {
    const mark = MARKS[Math.floor(r() * MARKS.length)]
    const body = mark === '---' ? '' : PARTS[Math.floor(r() * PARTS.length)] + (r() < 0.3 ? PARTS[Math.floor(r() * PARTS.length)] : '')
    lines.push(mark + body)
  }
  return lines.join('\n')
}

const at = (lines: Line[], s: Spot): number =>
  lines.slice(0, s.line).reduce((n, l) => n + writeLine(l).length + 1, 0) + lines[s.line].mark.length + s.at

/** A place in the text that never falls between the two halves of an emoji. */
function spotIn(lines: Line[], r: () => number): Spot {
  const line = Math.floor(r() * lines.length)
  const text = lines[line].text
  let i = Math.floor(r() * (text.length + 1))
  if (i > 0 && i < text.length && text.codePointAt(i - 1)! > 0xffff) i++
  return { line, at: Math.min(i, text.length) }
}

function span(lines: Line[], r: () => number): { from: Spot; to: Spot } {
  const a = spotIn(lines, r)
  const b = r() < 0.4 ? a : spotIn(lines, r)
  return a.line < b.line || (a.line === b.line && a.at <= b.at) ? { from: a, to: b } : { from: b, to: a }
}

function sane(lines: Line[], caret: Spot, end: Spot | undefined, what: string, settled = true): void {
  expect(lines.length, `${what}: no lines left`).toBeGreaterThan(0)
  for (const line of lines) {
    expect(line.mark + line.text, `${what}: a line holds a newline`).not.toContain('\n')
    // A line that wears a mark must wear the mark its own characters ask for, or opening the note
    // again would show something else than the screen shows now. A blank the mark takes over from the
    // words is no such change. A line with no mark, whose words merely look like a mark, is the
    // student's own text: it takes shape only once the caret has passed the mark, which `shape` rules.
    if (settled && line.mark) {
      const read = readLine(writeLine(line))
      const same = read.kind === line.kind && read.mark.trimEnd() === line.mark.trimEnd()
      expect(same, `${what}: ${JSON.stringify(writeLine(line))} reads back as ${read.kind} ${JSON.stringify(read.mark)}, not ${line.kind} ${JSON.stringify(line.mark)}`).toBe(true)
    }
  }
  for (const spot of [caret, end]) {
    if (!spot) continue
    expect(spot.line, `${what}: caret off the end`).toBeLessThan(lines.length)
    expect(spot.line, `${what}: caret before the start`).toBeGreaterThanOrEqual(0)
    expect(spot.at, `${what}: caret past the words`).toBeLessThanOrEqual(lines[spot.line].text.length)
    expect(spot.at, `${what}: caret before the words`).toBeGreaterThanOrEqual(0)
  }
}

/**
 * Writing `insert` over `where` must give exactly the characters a plain splice would.
 * `replace` hands its lines straight on to `shape` or `unmark`, so only the caret is settled here.
 */
function spliced(lines: Line[], where: { from: Spot; to: Spot }, insert: string[], what: string): { lines: Line[]; caret: Spot } {
  const was = writeText(lines)
  // Writing over whole lines, mark and all, starts the first line again: its own mark goes.
  const again = !where.from.at && insert[0] && where.to.line > where.from.line && where.to.at >= lines[where.to.line].text.length
  const head = at(lines, where.from) - (again ? lines[where.from.line].mark.length : 0)
  const want = was.slice(0, head) + insert.join('\n') + was.slice(at(lines, where.to))
  const out = replace(lines, where, insert)
  expect(writeText(out.lines), `${what}: the characters changed`).toBe(want)
  sane(out.lines, out.caret, out.end, what, false)
  return out
}

/** Every character of `want`, in that order, somewhere in `got`. */
function inOrder(want: string, got: string): boolean {
  let i = 0
  for (let j = 0; j < got.length; j++) if (got[j] === want[i]) i++
  return i >= want.length
}

/** No line outside the ones an edit was given may change. */
function elsewhere(was: Line[], now: Line[], from: number, to: number, what: string): void {
  const grew = now.length - was.length
  for (let i = 0; i < from; i++) expect(writeLine(now[i]), `${what}: line ${i} above the edit changed`).toBe(writeLine(was[i]))
  for (let i = to + 1; i < was.length; i++)
    expect(writeLine(now[i + grew]), `${what}: line ${i} below the edit changed`).toBe(writeLine(was[i]))
}

describe('random edits on random notes', () => {
  const OPS = ['type', 'enter', 'back', 'tab', 'wrap', 'paste', 'toggle', 'unmark', 'tick', 'cut'] as const

  for (const run of [1, 2, 3, 4]) {
    it(`keeps every character, line and caret in run ${run}`, () => {
      const r = rng(run * 7919)
      for (let note = 0; note < 400; note++) {
        let lines = readText(randomText(r))
        expect(writeText(lines)).toBe(writeText(readText(writeText(lines))))
        for (let edit = 0; edit < 12; edit++) {
          const op = OPS[Math.floor(r() * OPS.length)]
          const where = span(lines, r)
          const what = `run ${run} note ${note} edit ${edit} ${op} on ${JSON.stringify(writeText(lines))} at ${JSON.stringify(where)}`
          const was = lines
          if (op === 'type' || op === 'paste') {
            // The sheet writes and then lets the line take shape, in that order, for both.
            const drop = op === 'type' ? [PARTS[Math.floor(r() * PARTS.length)].slice(0, 2) || 'a'] : randomText(r).split('\n')
            const out = spliced(lines, where, drop, what)
            const after = shape(out.lines, out.caret)
            // Taking shape moves no character: only the mark grows or gives way.
            expect(writeText(after.lines), `${what}: taking shape changed the characters`).toBe(writeText(out.lines))
            // A mark whose last characters are still being written waits for the caret to pass them.
            const waiting = readLine(writeLine(after.lines[after.caret.line])).mark.length - after.lines[after.caret.line].mark.length
            sane(after.lines, after.caret, after.end, `${what} shape`, after.caret.at >= waiting)
            lines = after.lines
          } else if (op === 'back' || op === 'cut') {
            const flat = where.from.line === where.to.line && where.from.at === where.to.at
            // A whole line rubbed out or cut goes with its mark, exactly as the sheet does it.
            const whole = !where.from.at && where.to.at >= was[where.to.line].text.length
            const taken = sliceText(was, where)
            if (op === 'cut' && whole && !flat)
              expect(taken.startsWith(was[where.from.line].mark), `${what}: a whole line was taken without its mark`).toBe(true)
            const gone = spliced(lines, where, [''], what)
            const left = whole && !flat ? unmark(gone.lines, gone.caret, true) : gone
            const out = shape(left.lines, left.caret)
            sane(out.lines, out.caret, undefined, `${what} after`)
            // Cutting words out and putting them straight back gives the note it started with.
            if (!flat) {
              const put = replace(out.lines, { from: out.caret, to: out.caret }, taken.split('\n'))
              const back = shape(put.lines, put.caret)
              expect(writeText(back.lines), `${what}: cut and paste did not give the same note back`).toBe(writeText(was))
            }
            lines = out.lines
          } else if (op === 'enter') {
            const flat = where.from.line === where.to.line && where.from.at === where.to.at
            const ends = flat && !!carryOn(was[where.from.line]) && !was[where.from.line].text.trim()
            const made = enter(lines, where)
            sane(made.lines, made.caret, made.end, what)
            elsewhere(was, made.lines, where.from.line, where.to.line, what)
            // Enter carries a mark on to the line below; it never drops a character of its own.
            // An empty item is the one exception: Enter there ends the list and takes its mark off.
            if (!ends) {
              const raw = writeText(was)
              const kept = raw.slice(0, at(was, where.from)) + raw.slice(at(was, where.to))
              expect(inOrder(kept, writeText(made.lines)), `${what}: Enter lost a character`).toBe(true)
            }
            lines = made.lines
          } else if (op === 'tab') {
            const made = indent(lines, where, r() < 0.5 ? 1 : -1)
            if (made) {
              sane(made.lines, made.caret, made.end, what)
              elsewhere(was, made.lines, where.from.line, where.to.line, what)
              for (let i = 0; i < lines.length; i++) expect(made.lines[i].text, `${what}: Tab moved the words`).toBe(lines[i].text)
              lines = made.lines
            }
          } else if (op === 'wrap') {
            const made = wrap(lines, where, r() < 0.5 ? '**' : '*')
            if (made) {
              sane(made.lines, made.caret, made.end, what)
              elsewhere(was, made.lines, where.from.line, where.to.line, what)
              const bare = (s: string) => s.replace(/\*/g, '')
              expect(bare(writeText(made.lines)), `${what}: bold or italic lost a character`).toBe(bare(writeText(lines)))
              lines = made.lines
            }
          } else if (op === 'toggle') {
            const made = toggle(lines, where, r() < 0.5 ? 'list' : 'tick', r() < 0.5)
            sane(made.lines, made.caret, made.end, what)
            // A mark goes on or comes off; every word of every line it touched is still there.
            const whole = writeText(made.lines)
            for (let i = where.from.line; i <= where.to.line; i++)
              expect(whole, `${what}: a toggle lost the words of line ${i}`).toContain(lines[i].text.trim())
            lines = made.lines
          } else if (op === 'unmark') {
            const made = unmark(lines, where.from)
            sane(made.lines, made.caret, made.end, what)
            elsewhere(was, made.lines, where.from.line, where.from.line, what)
            lines = made.lines
          } else if (op === 'tick') {
            const made = setDone(lines[where.from.line], r() < 0.5)
            const out = lines.slice()
            out[where.from.line] = made
            sane(out, where.from, undefined, what)
            expect(made.text, `${what}: ticking changed the words`).toBe(lines[where.from.line].text)
            lines = out
          }
          if (!lines.length) lines = [plainLine()]
        }
      }
    })
  }
})
