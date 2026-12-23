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

/** More of the same kind, for when all of those are taken. */
const MORE = Array.from({ length: 72 }, (_, i) => hslToHex((i % 24) * 15, [0.6, 0.5, 0.7][Math.floor(i / 24)], [0.5, 0.36, 0.66][Math.floor(i / 24)]))

function hslToHex(h: number, s: number, l: number): string {
  const part = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round((l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0')
  }
  return `#${part(0)}${part(8)}${part(4)}`.toUpperCase()
}

/** A colour not in use yet. Past the swatches it is the one that looks least like those in use. */
export function pickColor(used: string[]): string {
  const taken = new Set(used.map((c) => c.toLowerCase()))
  const free = SWATCHES.find((c) => !taken.has(c.toLowerCase()))
  if (free) return free
  const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
  const others = used.filter(isHexColor).map(rgb)
  const distance = (c: string) => Math.min(...others.map((o) => Math.hypot(...rgb(c).map((x, i) => x - o[i]))))
  return MORE.reduce((best, c) => (distance(c) > distance(best) ? c : best))
}

export function isHexColor(s: unknown): s is string {
  return typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s)
}
