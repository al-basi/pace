// Reads the formatting an assistant puts in its answers: headings, lists, tables and code.

export type Block =
  | { kind: 'text'; lines: string[] }
  | { kind: 'heading'; text: string }
  /** `start` is set for a numbered list. `depth` is how far in an item stands. */
  | { kind: 'list'; start?: number; items: { text: string; depth: number }[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'code'; text: string }

const ITEM = /^(\s*)(?:[-*•]|(\d{1,4})[.)])\s+(.*)$/
const FENCE = /^\s*```/
const RULER = /^\s*\|?[\s:|-]*-[\s:|-]*\|[\s:|-]*$/

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim())

/** Never fails: what is not understood, or not finished yet, is text. */
export function readRich(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  /** What the next line may still belong to. */
  let open = null as Block | null
  const add = <B extends Block>(block: B): B => {
    blocks.push((open = block))
    return block
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (FENCE.test(line)) {
      const code: string[] = []
      while (++i < lines.length && !FENCE.test(lines[i])) code.push(lines[i])
      add({ kind: 'code', text: code.join('\n') })
      open = null
      continue
    }
    if (!line.trim()) {
      // An empty line between two numbers does not start the list over.
      if (open?.kind !== 'list') open = null
      continue
    }
    const item = ITEM.exec(line)
    if (item) {
      const depth = Math.min(3, Math.floor(item[1].replace(/\t/g, '  ').length / 2))
      const start = item[2] === undefined ? undefined : Number(item[2])
      const goesOn = open?.kind === 'list' && (depth > 0 || (open.start === undefined) === (start === undefined))
      const list = goesOn && open?.kind === 'list' ? open : add({ kind: 'list', ...(start === undefined ? {} : { start }), items: [] })
      list.items.push({ text: item[3], depth: list.items.length ? depth : 0 })
      continue
    }
    if (line.includes('|') && RULER.test(lines[i + 1] ?? '')) {
      const rows: string[][] = []
      for (i++; lines[i + 1]?.includes('|'); i++) rows.push(cells(lines[i + 1]))
      add({ kind: 'table', head: cells(line), rows })
      open = null
      continue
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line)
    if (heading) {
      add({ kind: 'heading', text: heading[1] })
      open = null
      continue
    }
    if (open?.kind === 'list' && /^\s/.test(line)) open.items[open.items.length - 1].text += ` ${line.trim()}`
    else if (open?.kind === 'text') open.lines.push(line)
    else add({ kind: 'text', lines: [line] })
  }
  return blocks
}
