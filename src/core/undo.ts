// Undo reverses what one action changed and leaves everything that happened since
// alone: a suggestion that arrived later, a calendar hidden meanwhile, a new message.

import { reduce, type Action } from './reducer'
import type { Doc } from './types'

/**
 * Whether a change carries on the one before it instead of being a step of its own.
 * Writing on an open note is saved again and again as it is written, and the whole
 * sitting has to come back on one press of undo.
 */
export const carriesOn = (last: Action | undefined, next: Action): boolean =>
  !!last &&
  last.type === 'note/update' &&
  next.type === 'note/update' &&
  last.id === next.id &&
  !!next.sitting &&
  last.sitting === next.sitting &&
  Object.keys(last.patch).join() === 'text' &&
  Object.keys(next.patch).join() === 'text'

/** One step back. */
export interface UndoEntry {
  label: string
  before: Doc
  after: Doc
  /** What made it, so that a change carrying on from it folds into it. */
  action: Action
}

/**
 * Puts a step on the stack, or folds it into the one it carries on from. Folding adds that
 * change alone: whatever else arrived between two saves of a sitting is not part of it.
 */
export function remember(stack: UndoEntry[], entry: UndoEntry): void {
  const last = stack[stack.length - 1]
  if (last && carriesOn(last.action, entry.action)) {
    last.after = reduce(last.after, entry.action)
    last.action = entry.action
  } else stack.push(entry)
  if (stack.length > 100) stack.shift()
}

type Item = { id: string }
type Rec = Record<string, unknown>

const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const isItems = (v: unknown): v is Item[] => Array.isArray(v) && v.every((x) => isRecord(x) && typeof x.id === 'string')

const isNames = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')

/** A list of ids, such as the calendars in a view: what was added goes, what was taken out comes back, the rest stays. */
function mergeNames(current: string[], from: string[], to: string[]): string[] {
  if (current.join('\n') === from.join('\n')) return to
  return [...current.filter((x) => to.includes(x) || !from.includes(x)), ...to.filter((x) => !from.includes(x) && !current.includes(x))]
}

/** `current`, with what differs between `from` and `to` set as in `to`: item by item and field by field, however deep. */
function merge(current: unknown, from: unknown, to: unknown): unknown {
  if (from === to) return current
  if (isItems(current) && isItems(from) && isItems(to)) return mergeItems(current, from, to)
  if (isNames(current) && isNames(from) && isNames(to)) return mergeNames(current, from, to)
  if (isRecord(current) && isRecord(from) && isRecord(to)) return mergeRecord(current, from, to)
  return to
}

function mergeRecord(current: Rec, from: Rec, to: Rec): Rec {
  const out: Rec = { ...current }
  for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (from[k] === to[k]) continue
    if (k in to) out[k] = merge(current[k], from[k], to[k])
    else delete out[k]
  }
  return out
}

function mergeItems(current: Item[], from: Item[], to: Item[]): Item[] {
  const was = new Map(from.map((x) => [x.id, x]))
  const goal = new Map(to.map((x) => [x.id, x]))
  const out = current
    .filter((x) => !was.has(x.id) || goal.has(x.id))
    .map((x) => {
      const [a, b] = [was.get(x.id), goal.get(x.id)]
      return a && b ? (merge(x, a, b) as Item) : x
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
export const travel = (doc: Doc, from: Doc, to: Doc): Doc => merge(doc, from, to) as Doc
