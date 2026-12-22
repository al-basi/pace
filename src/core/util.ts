export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (c?.randomUUID) return c.randomUUID().replace(/-/g, '').slice(0, 16)
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

/** Where `id` goes in `list` to become number `to` among the `shown` ones. The rest of the list may be hidden. */
export function indexAmong(list: { id: string }[], shown: string[], id: string, to: number): number {
  const rest = list.filter((x) => x.id !== id)
  const others = shown.filter((x) => x !== id)
  return to < others.length ? rest.findIndex((x) => x.id === others[to]) : rest.findIndex((x) => x.id === others[others.length - 1]) + 1
}

/** Subject colours offered first in pickers. Any colour can still be chosen. */
export const SWATCHES = ['#3D6BFF', '#F0B429', '#FF5D8F', '#16A37B', '#8B5CF6', '#F97316', '#0EA5C6', '#E5484D', '#7C8B2E', '#C2409B']

export function pickColor(used: string[]): string {
  const taken = new Set(used.map((c) => c.toLowerCase()))
  return SWATCHES.find((c) => !taken.has(c.toLowerCase())) ?? SWATCHES[used.length % SWATCHES.length]
}

export function isHexColor(s: unknown): s is string {
  return typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s)
}
