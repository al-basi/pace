import { describe, expect, it } from 'vitest'
import { readRich } from '../src/core/rich'

const item = (text: string, depth = 0) => ({ text, depth })

describe('the formatting in an answer', () => {
  it('finds a list right under the sentence that introduces it', () => {
    expect(readRich('You have two things:\n- Lab report\n- Exercise 10\n\nStart with the first.')).toEqual([
      { kind: 'text', lines: ['You have two things:'] },
      { kind: 'list', items: [item('Lab report'), item('Exercise 10')] },
      { kind: 'text', lines: ['Start with the first.'] }
    ])
  })

  it('keeps the numbers of a list, also with empty lines or points in between', () => {
    expect(readRich('3. Read\n\n4. Solve\n   - task a\n   - task b\n5. Rest')).toEqual([{ kind: 'list', start: 3, items: [item('Read'), item('Solve'), item('task a', 1), item('task b', 1), item('Rest')] }])
  })

  it('starts over when points turn into numbers', () => {
    expect(readRich('- a\n1. b').map((b) => b.kind === 'list' && b.start)).toEqual([undefined, 1])
  })

  it('leaves code as it is', () => {
    expect(readRich('Run this:\n```sh\n- not a list\n\n# not a heading\n```\nDone')).toEqual([{ kind: 'text', lines: ['Run this:'] }, { kind: 'code', text: '- not a list\n\n# not a heading' }, { kind: 'text', lines: ['Done'] }])
  })

  it('reads a table, and needs the line under its head', () => {
    expect(readRich('| Day | What |\n|---|:-:|\n| Monday | Lab |')).toEqual([{ kind: 'table', head: ['Day', 'What'], rows: [['Monday', 'Lab']] }])
    expect(readRich('either a | or b')).toEqual([{ kind: 'text', lines: ['either a | or b'] }])
  })

  it('copes with an answer that is still being written', () => {
    expect(readRich('```js\nlet a')).toEqual([{ kind: 'code', text: 'let a' }])
    expect(readRich('| Day |')).toEqual([{ kind: 'text', lines: ['| Day |'] }])
    expect(readRich('')).toEqual([])
    expect(readRich('## Plan\nMonday')).toEqual([{ kind: 'heading', text: 'Plan' }, { kind: 'text', lines: ['Monday'] }])
  })

  it('does not take a dash, a date or a price for a list', () => {
    for (const text of ['-5 degrees', '2026 was fine', '3.5 hours', '*important*']) expect(readRich(text)).toEqual([{ kind: 'text', lines: [text] }])
  })
})
