import { describe, expect, it } from 'vitest'
import { nextLine, noteParts, toggleBoxes } from '../src/core/notes'
import {
  bare,
  bareLine,
  carryOn,
  depthOf,
  enter,
  indent,
  levelOf,
  naming,
  noHistory,
  numbers,
  pieces,
  plainLine,
  readLine,
  readText,
  remember,
  replace,
  setDone,
  setMark,
  shape,
  sliceText,
  step,
  titleAt,
  toggle,
  unmark,
  withMarks,
  wrap,
  writeLine,
  writeText,
  type Line,
  type Span,
  type Spot
} from '../src/core/paper'

const at = (line: number, offset: number): Spot => ({ line, at: offset })
const span = (l0: number, o0: number, l1 = l0, o1 = o0): Span => ({ from: at(l0, o0), to: at(l1, o1) })
/** The text and the caret written as one string, so a test reads like what is on the paper. */
const show = (lines: Line[], caret: Spot): string => {
  const out = lines.map(writeLine)
  const line = out[caret.line]
  const mark = lines[caret.line].mark.length
  out[caret.line] = `${line.slice(0, mark + caret.at)}|${line.slice(mark + caret.at)}`
  return out.join('\n')
}
const after = (edit: { lines: Line[]; caret: Spot }) => show(edit.lines, edit.caret)

// Every odd shape a note that is already saved can have.
const ODD = [
  '',
  '\n',
  '\n\n\n',
  'plain',
  '- ',
  '-',
  '- a',
  '-5 degrees',
  '* star',
  '[ ] boots',
  '[x] coffee',
  '[X] shouting',
  '- [x] both marks',
  '[]',
  '[x]',
  'say [x] out loud',
  'a [ ] b',
  '\t[ ] after a tab',
  '  indented',
  '    - deep dash',
  'trailing spaces   ',
  'windows\r\nlines\r\n',
  'Title\n\nbody with #topic and https://x.no/a#frag',
  '[ ]  two spaces after the box',
  '-   three after the dash',
  'line\n\n\n- \n\n[x] end',
  '\u00e9\u0301 emoji \ud83d\udc69\u200d\ud83d\udcbb and \ud83c\uddf3\ud83c\uddf4',
  '\u05e2\u05d1\u05e8\u05d9\u05ea right to left',
  '- \u05e2\u05d1\u05e8\u05d9\u05ea in a list',
  // Markdown, as an old note may already have it written.
  '# Heading',
  '## Two',
  '###### deeper than three',
  '#',
  '# ',
  '#topic alone',
  '> quoted',
  '>no space',
  '1. first\n2. second\n10. tenth',
  '1995. I was born',
  '1) round',
  '  1. indented number',
  '---',
  '-----',
  '--- and words',
  '**bold**, *italic*, _also_, ~~struck~~ and `code`',
  'a_b_c and snake_case_word',
  '2 * 3 * 4 = 24',
  '[the plan](https://x.no/a_b) and https://x.no/*',
  '*unclosed and **half',
  '- [ ] # not a heading'
]

describe('a sheet of paper', () => {
  it('writes back every text exactly as it was read', () => {
    for (const text of ODD) expect(writeText(readText(text))).toBe(text)
    // And any mixture of them, so a long note is safe too.
    for (let i = 0; i < ODD.length; i++) {
      const mixed = [ODD[i], ODD[(i * 7 + 3) % ODD.length], ODD[(i * 5 + 1) % ODD.length]].join('\n')
      expect(writeText(readText(mixed))).toBe(mixed)
    }
  })

  it('reads what a line means without losing its spelling', () => {
    expect(readLine('- [x] both marks')).toEqual({ kind: 'tick', mark: '- [x] ', done: true, text: 'both marks' })
    expect(readLine('\t[ ] after a tab')).toEqual({ kind: 'tick', mark: '\t[ ] ', done: false, text: 'after a tab' })
    expect(readLine('-   three')).toEqual({ kind: 'list', mark: '-   ', done: false, text: 'three' })
    expect(readLine('-5 degrees').kind).toBe('plain')
    expect(readLine('say [x] out loud').kind).toBe('plain')
    expect(readLine('[x]').kind).toBe('plain')
  })

  it('ticks a box where it stands', () => {
    expect(writeLine(setDone(readLine('  - [ ]  boots'), true))).toBe('  - [x]  boots')
    expect(writeLine(setDone(readLine('[X] shout'), false))).toBe('[ ] shout')
    expect(setDone(readLine('- a'), true)).toEqual(readLine('- a'))
  })

  it('types, rubs out and pastes', () => {
    const lines = readText('[ ] hello')
    expect(after(replace(lines, span(0, 2), ['y']))).toBe('[ ] hey|llo')
    expect(after(replace(lines, span(0, 1, 0, 4), ['']))).toBe('[ ] h|o')
    // A paste at the start of an empty line brings its own marks.
    expect(after(replace(readText(''), span(0, 0), ['- a', '[x] b', 'c']))).toBe('- a\n[x] b\nc|')
    // In the middle of words it is only text.
    expect(after(replace(lines, span(0, 2), ['a', 'b']))).toBe('[ ] hea\nb|llo')
    // Across lines the second line loses its own mark.
    expect(after(replace(readText('[ ] one\n- two'), span(0, 2, 1, 1), ['']))).toBe('[ ] on|wo')
    // Writing over everything starts again, but writing over one item keeps it an item.
    expect(after(replace(readText('- one\n- two'), span(0, 0, 1, 3), ['new']))).toBe('new|')
    expect(after(replace(readText('- one\n- two'), span(0, 0, 0, 3), ['new']))).toBe('- new|\n- two')
    // Part of the next line is not the whole of it, so the dash of the first one was never picked out.
    expect(after(replace(readText('- one\n- two'), span(0, 0, 1, 1), ['x']))).toBe('- x|wo')
    expect(after(replace(readText('## head\n> said'), span(0, 0, 1, 2), ['x']))).toBe('## x|id')
    // Pulling a line up into an empty item above keeps the item.
    expect(after(replace(readText('- \nfoo'), span(0, 0, 1, 0), ['']))).toBe('- |foo')
  })

  it('gives the same note back when words are cut out and put straight back', () => {
    for (const text of ['Week\n- milk\n[x] eggs\n## Later', 'Deep\n  - one\n  - two\nplain', 'Links\n- see [it](https://x.no)\n> said\n---\n1. first']) {
      const lines = readText(text)
      for (const where of [span(1, 0, 2, 0), span(1, 0, 2, 2), span(1, 0, 3, 0), span(1, 1, 2, 1)]) {
        const whole = !where.from.at && where.to.at >= lines[where.to.line].text.length
        const taken = sliceText(lines, where)
        const gone = replace(lines, where, [''])
        const left = whole ? unmark(gone.lines, gone.caret, true) : gone
        const put = replace(left.lines, { from: left.caret, to: left.caret }, taken.split('\n'))
        expect(writeText(shape(put.lines, put.caret).lines), `${JSON.stringify(text)} at ${JSON.stringify(where)}`).toBe(text)
      }
    }
  })

  it('turns "- " and "[ ] " into what they mean while you write', () => {
    expect(after(shape(readText('- '), at(0, 2)))).toBe('- |')
    expect(after(shape(readText('[ ] '), at(0, 4)))).toBe('[ ] |')
    expect(after(shape(readText('[x] a'), at(0, 5)))).toBe('[x] a|')
    // Half typed, the caret still inside the mark: nothing happens yet.
    expect(after(shape([plainLine('- a')], at(0, 1)))).toBe('-| a')
    expect(shape([plainLine('-5 deg')], at(0, 6)).lines[0].kind).toBe('plain')
    expect(shape([plainLine('say [x] out')], at(0, 11)).lines[0].kind).toBe('plain')
    // A box typed on a line that is already a list wins.
    expect(after(shape(readText('- [ ] milk'), at(0, 10)))).toBe('- [ ] milk|')
  })

  it('carries a list on with Enter and ends it on an empty item', () => {
    expect(after(enter(readText('[x] a'), span(0, 1)))).toBe('[x] a\n[ ] |')
    expect(after(enter(readText('- a\nrest'), span(0, 1)))).toBe('- a\n- |\nrest')
    expect(after(enter(readText('- '), span(0, 0)))).toBe('|')
    expect(after(enter(readText('[ ] '), span(0, 0)))).toBe('|')
    expect(after(enter(readText('plain'), span(0, 5)))).toBe('plain\n|')
    // Enter before the words pushes the item down and leaves an empty one above.
    expect(after(enter(readText('[x] a'), span(0, 0)))).toBe('[ ] \n[x] |a')
    // It says the same as the line editor the cards use.
    for (const [text, caret] of [
      ['[x] a', 5],
      ['- a\nrest', 3],
      ['- ', 2]
    ] as const) {
      const lines = readText(text)
      const line = text.slice(0, caret).split('\n').length - 1
      const start = text.lastIndexOf('\n', caret - 1) + 1
      const edit = enter(lines, span(line, caret - start - lines[line].mark.length))
      expect(writeText(edit.lines)).toBe(nextLine(text, caret)!.text)
    }
  })

  it('takes the mark off when Backspace lands before the words', () => {
    expect(after(unmark(readText('[x] boots'), at(0, 0)))).toBe('|boots')
    expect(after(unmark(readText('  - deep'), at(0, 0)))).toBe('  |deep')
    expect(after(unmark(readText('plain'), at(0, 0)))).toBe('|plain')
  })

  it('puts boxes on the marked lines and takes them off again', () => {
    const lines = readText('List\n- a\nb')
    const on = toggle(lines, span(1, 0, 2, 1), 'tick')
    expect(writeText(on.lines)).toBe('List\n[ ] a\n[ ] b')
    expect(writeText(toggle(on.lines, span(1, 0, 2, 1), 'tick').lines)).toBe('List\na\nb')
    // It says the same as the button on a card.
    expect(writeText(toggle(readText('List\n- a\nb'), span(1, 0, 2, 1), 'tick').lines)).toBe(toggleBoxes('List\n- a\nb', 5, 10).text)
    // The caret keeps its place among the words.
    expect(after(toggle(readText('  a'), span(0, 3), 'list'))).toBe('  - a|')
    // On the title of a note the list starts underneath.
    expect(after(toggle(readText('Cabin\nmore'), span(0, 5), 'tick', true))).toBe('Cabin\n[ ] |\nmore')
    expect(after(toggle(readText('Cabin\nmore'), span(0, 5), 'tick'))).toBe('[ ] Cabin|\nmore')
  })

  it('copies a whole line with its mark and part of one without', () => {
    const lines = readText('[x] one\n- two\nthree')
    expect(sliceText(lines, span(0, 0, 2, 5))).toBe('[x] one\n- two\nthree')
    expect(sliceText(lines, span(0, 0, 0, 3))).toBe('[x] one')
    expect(sliceText(lines, span(0, 1, 0, 3))).toBe('ne')
    expect(sliceText(lines, span(0, 2, 1, 3))).toBe('e\n- two')
  })

  it('agrees with the cards about which line is a title', () => {
    for (const text of [...ODD, 'Cabin\n\n[ ] boots\n- a dash', 'a'.repeat(95) + '\nbody', '- list first\nbody', '\n\ntop\nbody']) {
      const lines = text.trimEnd().split('\n')
      const parts = noteParts(text)
      const top = titleAt(lines)
      expect(top >= 0).toBe(parts.title !== undefined)
      if (top >= 0) expect(lines[top].trim()).toBe(parts.title)
    }
  })

  it('folds a stretch of writing into one step back', () => {
    const was = (text: string) => ({ lines: readText(text), caret: at(0, 0) })
    let h = noHistory()
    h = remember(h, was('a'), 'type', 1000)
    h = remember(h, was('ab'), 'type', 1200)
    h = remember(h, was('abc'), 'type', 1400)
    expect(h.past).toHaveLength(1)
    // A pause starts a new step.
    h = remember(h, was('abcd'), 'type', 2600)
    expect(h.past).toHaveLength(2)
    // A paste never folds, even back to back.
    h = remember(h, was('abcde'), 'paste', 2700)
    h = remember(h, was('abcdef'), 'paste', 2750)
    expect(h.past).toHaveLength(4)

    const back = step(h, was('end'))!
    expect(writeText(back.step.lines)).toBe('abcdef')
    expect(back.history.future.map((s) => writeText(s.lines))).toEqual(['end'])
    const forward = step(back.history, back.step, true)!
    expect(writeText(forward.step.lines)).toBe('end')
    expect(step(noHistory(), was('x'))).toBeNull()
  })

  it('keeps up with a long note', () => {
    const text = Array.from({ length: 300 }, (_, i) => (i % 3 ? `[ ] line ${i} with #topic and some words` : `line ${i}`)).join('\n')
    const lines = readText(text)
    expect(writeText(lines)).toBe(text)
    const started = performance.now()
    let out = lines
    for (let i = 0; i < 200; i++) out = shape(replace(out, span(150, 4), ['x']).lines, at(150, 5)).lines
    const each = (performance.now() - started) / 200
    expect(each).toBeLessThan(4)
    expect(out[150].text).toBe(`line${'x'.repeat(200)} 150`)
  })
})

describe('the shapes markdown gives a line', () => {
  it('reads a heading, a quote, a number and a line across without losing a character', () => {
    expect(readLine('## Two')).toEqual({ kind: 'head', mark: '## ', done: false, text: 'Two' })
    expect(levelOf(readLine('# One'))).toBe(1)
    expect(levelOf(readLine('###### six'))).toBe(3)
    expect(readLine('> quoted')).toEqual({ kind: 'quote', mark: '> ', done: false, text: 'quoted' })
    expect(readLine('1. first')).toEqual({ kind: 'number', mark: '1. ', done: false, text: 'first' })
    expect(readLine('  2) in a bit')).toEqual({ kind: 'number', mark: '  2) ', done: false, text: 'in a bit' })
    expect(readLine('---')).toEqual({ kind: 'rule', mark: '---', done: false, text: '' })
    expect(depthOf(readLine('    - deep'))).toBe(2)
  })

  it('leaves alone what only looks like a mark', () => {
    for (const raw of ['#topic alone', '#', '>no space', '1995. I was born', '--- and words', '-5 degrees']) expect(readLine(raw).kind).toBe('plain')
  })

  it('shapes a line the moment the space is typed', () => {
    expect(after(shape(readText('## '), at(0, 3)))).toBe('## |')
    expect(after(shape(readText('# Trip'), at(0, 6)))).toBe('# Trip|')
    expect(after(shape(readText('> '), at(0, 2)))).toBe('> |')
    expect(after(shape(readText('1. '), at(0, 3)))).toBe('1. |')
    expect(after(shape(readText('---'), at(0, 3)))).toBe('---|')
    // A letter written on a line across gives the dashes back: that is what the text says.
    const typed = replace(readText('---'), span(0, 0), ['a'])
    expect(after(shape(typed.lines, typed.caret))).toBe('---a|')
    expect(shape(typed.lines, typed.caret).lines[0]).toEqual(readLine('---a'))
    // Bold and italic have no words to go round there, so they leave it alone.
    expect(wrap(readText('---'), span(0, 0), '**')).toBe(null)
    // Half typed, and "#topic" written at the start of a line, stay as they are.
    expect(shape([plainLine('#')], at(0, 1)).lines[0].kind).toBe('plain')
    expect(shape([plainLine('#topic')], at(0, 6)).lines[0].kind).toBe('plain')
    // A mark written inside a line that already wears one keeps every character.
    expect(writeText(shape(readText('- # both'), at(0, 6)).lines)).toBe('- # both')
  })

  it('takes the shape off again when Backspace lands before the words', () => {
    expect(after(unmark(readText('## Two'), at(0, 0)))).toBe('|Two')
    expect(after(unmark(readText('> quoted'), at(0, 0)))).toBe('|quoted')
    expect(after(unmark(readText('  3. third'), at(0, 0)))).toBe('  |third')
    expect(after(unmark(readText('---'), at(0, 0)))).toBe('|')
  })

  it('carries a list on and counts the numbers up', () => {
    expect(carryOn(readLine('1. first'))).toBe('2. ')
    expect(carryOn(readLine('  9) ninth'))).toBe('  10) ')
    expect(carryOn(readLine('> quoted'))).toBe('> ')
    expect(carryOn(readLine('## Two'))).toBe('')
    expect(carryOn(readLine('---'))).toBe('')
    expect(after(enter(readText('1. first'), span(0, 5)))).toBe('1. first\n2. |')
    expect(after(enter(readText('> said'), span(0, 4)))).toBe('> said\n> |')
    // A heading and a line across are one line each: under them ordinary words are written.
    expect(after(enter(readText('## Two'), span(0, 6)))).toBe('## Two\n|')
    expect(after(enter(readText('---'), span(0, 0)))).toBe('---\n|')
    // An empty item ends the list, an empty heading stays standing.
    expect(after(enter(readText('1. '), span(0, 0)))).toBe('|')
    expect(after(enter(readText('> '), span(0, 0)))).toBe('|')
    expect(after(enter(readText('## '), span(0, 0)))).toBe('## \n|')
  })

  it('draws the numbers a run of lines has earned, whatever stands written', () => {
    expect(numbers(readText('1. a\n1. b\n1. c'))).toEqual([1, 2, 3])
    expect(numbers(readText('3. a\n4. b'))).toEqual([3, 4])
    expect(numbers(readText('1. a\n\n2. b\nwords\n7. c'))).toEqual([1, 0, 2, 0, 7])
    expect(numbers(readText('1. a\n  1. deep\n  1. deeper\n2. b'))).toEqual([1, 1, 2, 2])
    expect(numbers(readText('- dash\n1. a'))).toEqual([0, 1])
    // A line stepped in under its list starts that list again, without the text being rewritten.
    expect(numbers(readText('1. a\n2. b\n  3. c'))).toEqual([1, 2, 1])
  })

  it('steps a list in and out with Tab, and leaves everything else to the keyboard', () => {
    const list = readText('1. a\n1. b\n1. c')
    const once = indent(list, span(1, 0, 2, 0), 1)!
    expect(writeText(once.lines)).toBe('1. a\n  1. b\n  1. c')
    expect(once.caret).toEqual(at(1, 0))
    expect(writeText(indent(once.lines, span(1, 0, 1, 0), -1)!.lines)).toBe('1. a\n1. b\n  1. c')
    // No line may hang more than one step under the one above it, and nothing is on the first line to step under.
    expect(indent(list, span(0, 0), 1)).toBeNull()
    expect(indent(once.lines, span(1, 0), 1)).toBeNull()
    expect(indent(readText('plain words'), span(0, 3), 1)).toBeNull()
    expect(indent(readText('- a\n- b'), span(1, 0), -1)).toBeNull()
    // The words stay exactly where they were, so the caret does not move with the mark.
    expect(numbers(once.lines)).toEqual([1, 1, 2])
  })

  it('never calls a shaped line the title of a note', () => {
    expect(titleAt(['1. first', 'second'])).toBe(-1)
    expect(titleAt(['> quoted', 'more'])).toBe(-1)
    expect(titleAt(['---', 'more'])).toBe(-1)
    // A heading at the top is exactly what a title is.
    expect(titleAt(['# Trip to Oslo', 'more'])).toBe(0)
  })
})

describe('the marks inside a line', () => {
  const shown = (text: string): string => {
    const read = (list: ReturnType<typeof pieces>): string =>
      list.map((p) => (p.kind === 'words' ? text.slice(p.from, p.to) : `<${p.kind}${p.kind === 'link' ? ` ${p.href}` : ''}>${read(p.kids)}</>`)).join('')
    return read(pieces(text))
  }

  it('takes shape only once the mark is closed', () => {
    expect(shown('a **bold** b')).toBe('a <bold>bold</> b')
    expect(shown('**half open')).toBe('**half open')
    expect(shown('*it* and _it_ and ~~out~~ and `x = 1`')).toBe('<italic>it</> and <italic>it</> and <strike>out</> and <code>x = 1</>')
    expect(shown('**bold with *more* inside**')).toBe('<bold>bold with <italic>more</> inside</>')
    expect(shown('[the plan](https://x.no)')).toBe('<link https://x.no>the plan</>')
    // A bracket written earlier in the line is not where the link starts.
    expect(shown('[1] see [the notes](https://x.no)')).toBe('[1] see <link https://x.no>the notes</>')
    expect(shown('array[0] and [docs](https://x.no)')).toBe('array[0] and <link https://x.no>docs</>')
    expect(shown('TODO [ ] and [link](https://x.no)')).toBe('TODO [ ] and <link https://x.no>link</>')
  })

  it('reads "[[Name]]" as the page of that name', () => {
    expect(shown('See [[Money]].')).toBe('See <page>Money</>.')
    expect(shown('[[Flat with Jonas]] and [[Money]]')).toBe('<page>Flat with Jonas</> and <page>Money</>')
    // The name is taken as it stands: no mark is read inside it.
    expect(shown('[[**Money**]]')).toBe('<page>**Money**</>')
    // Half written, or with no name in it, it is only the characters that were typed.
    for (const text of ['[[Money', '[[]]', '[[  ]]', '[[a[b]]', '[[a] (b)']) expect(shown(text)).toBe(text)
    expect(shown('a [[b]] c [[d]]')).toBe('a <page>b</> c <page>d</>')
    // An ordinary link is still an ordinary link.
    expect(shown('see [[Money]] in [the plan](https://x.no)')).toBe('see <page>Money</> in <link https://x.no>the plan</>')
    expect(bare('See [[Money]] today')).toBe('See Money today')
    expect(bareLine('# [[Money]]')).toBe('Money')
  })

  it('leaves the marks alone where they are not marks', () => {
    for (const text of ['snake_case_word and a_b_c', '2 * 3 * 4 = 24', 'https://x.no/a_b_c', 'a ** b', '****', '[]()', '[not a link] (no)', '`unclosed', 'no *  space * here'])
      expect(shown(text)).toBe(text)
    // What is written inside a code mark is taken as it stands.
    expect(shown('`**not bold**`')).toBe('<code>**not bold**</>')
  })

  it('gives the words alone when no shape can be drawn', () => {
    expect(bare('**bold** and *italic* and `code`')).toBe('bold and italic and code')
    expect(bare('[the plan](https://x.no)')).toBe('the plan')
    expect(bare('snake_case stays')).toBe('snake_case stays')
    expect(bareLine('## A **big** day')).toBe('A big day')
    expect(bareLine('1. first')).toBe('first')
    expect(bareLine('plain')).toBe('plain')
  })

  it('puts marks round the words that are picked out and takes them off again', () => {
    const text = (edit: ReturnType<typeof wrap>) => writeText(edit!.lines)
    const lines = readText('a bold word')
    const on = wrap(lines, span(0, 2, 0, 6), '**')!
    expect(text(on)).toBe('a **bold** word')
    expect([on.caret, on.end]).toEqual([at(0, 4), at(0, 8)])
    // The same keys again take them off, from inside the words or from round them.
    expect(text(wrap(on.lines, span(0, 4, 0, 8), '**'))).toBe('a bold word')
    expect(text(wrap(on.lines, span(0, 2, 0, 10), '**'))).toBe('a bold word')
    // Nothing picked out: the marks wait with the caret between them.
    const empty = wrap(lines, span(0, 2), '*')!
    expect(text(empty)).toBe('a **bold word')
    expect([empty.caret, empty.end]).toEqual([at(0, 3), at(0, 3)])
    // Spaces at the edge are left outside, or no mark would hold.
    expect(text(wrap(readText('a bold word'), span(0, 1, 0, 7), '*'))).toBe('a *bold* word')
    expect(wrap(readText('one\ntwo'), span(0, 0, 1, 3), '*')).toBeNull()
  })
})

describe('marks a line can wear', () => {
  it('keeps the words still when a mark goes on or off', () => {
    expect(setMark(readLine('  hello'), 'list')).toEqual({ line: { kind: 'list', mark: '  - ', done: false, text: 'hello' }, shift: -2 })
    expect(setMark(readLine('  - hello'), 'plain')).toEqual({ line: { kind: 'plain', mark: '', done: false, text: '  hello' }, shift: 2 })
    expect(setMark(readLine('[x] a'), 'list').line).toEqual({ kind: 'list', mark: '- ', done: false, text: 'a' })
    // A mark the words then take over is the mark the line wears, at once and not only once it is opened again.
    expect(setMark(readLine('1. [x] milk'), 'list').line).toEqual(readLine('- [x] milk'))
    expect(setMark(readLine('> - milk'), 'plain').line).toEqual(readLine('- milk'))
    expect(replace(readText('- one'), span(0, 0, 0, 0), ['[x] a', 'b']).lines[0]).toEqual(readLine('- [x] a'))
    expect(setMark(readLine('- a'), 'list').shift).toBe(0)
  })
})

describe('writing the name of a page', () => {
  const asked = (line: string) => naming(line, line.indexOf('|') < 0 ? line.length : line.indexOf('|'))

  it('opens where "[[" was typed and keeps what follows it', () => {
    expect(asked('See [[')).toEqual({ from: 4, query: '' })
    expect(asked('See [[Mon')).toEqual({ from: 4, query: 'Mon' })
    expect(asked('See [[Flat with ')).toEqual({ from: 4, query: 'Flat with ' })
    // The one being written is the last one opened.
    expect(asked('[[Money]] and [[Fl')).toEqual({ from: 14, query: 'Fl' })
  })

  it('stays shut where "[[" is not a name being written', () => {
    for (const line of ['plain words', 'See [[Money]] today', '[[Money]]|', 'See [[Mo|ney]]', 'array[0]']) expect(asked(line)).toBeUndefined()
    // Not inside a web address, and not inside the address of an ordinary link.
    expect(asked('https://x.no/a[[b')).toBeUndefined()
    expect(asked('[the plan](https://x.no/[[')).toBeUndefined()
    // With the address closed, the brackets after it are a name again.
    expect(asked('[the plan](https://x.no) [[Mo')).toEqual({ from: 25, query: 'Mo' })
  })
})

it('never folds away a link that has no words', () => {
  for (const s of ['[](https://a.b)', 'see [](https://a.b) here', '[ ](https://a.b)']) expect(bare(s)).toBe(s)
  expect(bare('see [the notes](https://a.b)')).toBe('see the notes')
})

describe('marks that are folded away', () => {
  const at = (line: number, x: number) => ({ line, at: x })
  const taken = (text: string, from: [number, number], to: [number, number], inner = true) => {
    const lines = readText(text)
    return sliceText(lines, withMarks(lines, { from: at(...from), to: at(...to) }, inner))
  }
  it('go with the words they are round', () => {
    // As the browser gives it: the end stands before the two stars.
    expect(taken('last **bold**', [0, 0], [0, 11])).toBe('last **bold**')
    expect(taken('**bold** first', [0, 2], [0, 14])).toBe('**bold** first')
    expect(taken('see [words](https://a.b/c) now', [0, 5], [0, 10])).toBe('[words](https://a.b/c)')
    expect(taken('**_both_**', [0, 3], [0, 7])).toBe('**_both_**')
    expect(taken('one **two**\nthree `four`', [0, 6], [1, 11])).toBe('**two**\nthree `four`')
  })
  it('stay when only some of the words are taken, or the words are written over', () => {
    expect(taken('last **bold**', [0, 7], [0, 9])).toBe('bo')
    expect(taken('last **bold** word', [0, 7], [0, 11], false)).toBe('bold')
    expect(taken('last **bold**', [0, 0], [0, 11], false)).toBe('last **bold**')
    expect(taken('a\n**b**', [0, 0], [1, 0])).toBe('a\n')
  })
})
