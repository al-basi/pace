// Undo reverses what one action changed and leaves everything that happened since
// alone: a suggestion that arrived later, a calendar hidden meanwhile, a new message.

import type { Doc } from './types'

type Item = { id: string }
type Rec = Record<string, unknown>

const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const isItems = (v: unknown): v is Item[] => Array.isArray(v) && v.every((x) => isRecord(x) && typeof x.id === 'string')

/** `current`, with the fields that differ between `from` and `to` set as in `to`. */
function mergeRecord<T extends Rec>(current: T, from: Rec, to: Rec): T {
  const out: Rec = { ...current }
  for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (from[k] === to[k]) continue
    if (k in to) out[k] = to[k]
    else delete out[k]
  }
  return out as T
}

function mergeItems(current: Item[], from: Item[], to: Item[]): Item[] {
  const was = new Map(from.map((x) => [x.id, x]))
  const goal = new Map(to.map((x) => [x.id, x]))
  const out = current
    .filter((x) => !was.has(x.id) || goal.has(x.id))
    .map((x) => {
      const [a, b] = [was.get(x.id), goal.get(x.id)]
      return a && b && a !== b ? (mergeRecord(x as unknown as Rec, a as unknown as Rec, b as unknown as Rec) as unknown as Item) : x
    })
  // Items that come back go after the neighbour they stood behind.
  to.forEach((x, i) => {
    if (was.has(x.id) || out.some((o) => o.id === x.id)) return
    const before = to.slice(0, i).reverse().find((p) => out.some((o) => o.id === p.id))
    out.splice(before ? out.findIndex((o) => o.id === before.id) + 1 : 0, 0, x)
  })
  const order = (list: Item[], other: Map<string, Item>) => list.filter((x) => other.has(x.id)).map((x) => x.id)
  if (order(from, goal).join() === order(to, was).join()) return out
  // The action moved things: put those it knew in their old order, in the places they take up now.
  const ranked = to.filter((x) => out.some((o) => o.id === x.id)).map((x) => out.find((o) => o.id === x.id)!)
  let next = 0
  return out.map((x) => (goal.has(x.id) ? ranked[next++] : x))
}

/** Takes the document from one side of an action to the other. Undo is (after, before), redo is (before, after). */
export function travel(doc: Doc, from: Doc, to: Doc): Doc {
  const out = { ...doc } as unknown as Rec
  for (const k of Object.keys(to) as (keyof Doc)[]) {
    const [a, b, now] = [from[k] as unknown, to[k] as unknown, doc[k] as unknown]
    if (a === b) continue
    if (isItems(a) && isItems(b) && isItems(now)) out[k] = mergeItems(now, a, b)
    else if (isRecord(a) && isRecord(b) && isRecord(now)) out[k] = mergeRecord(now, a, b)
    else out[k] = b
  }
  return out as unknown as Doc
}
