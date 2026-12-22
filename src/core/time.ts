// Time zone aware date helpers built on Intl, so there is no tz database to ship.
// Convention: instants are UTC milliseconds, calendar days are 'YYYY-MM-DD' keys.

export const MIN = 60_000
export const HOUR = 3_600_000
export const DAY = 86_400_000

export interface Parts {
  y: number
  m: number // 1-12
  d: number
  h: number
  mi: number
  s: number
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
    formatters.set(tz, f)
  }
  return f
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Wall-clock parts of an instant in a zone. */
export function zonedParts(ms: number, tz: string): Parts {
  if (tz === 'UTC') {
    const d = new Date(ms)
    return {
      y: d.getUTCFullYear(),
      m: d.getUTCMonth() + 1,
      d: d.getUTCDate(),
      h: d.getUTCHours(),
      mi: d.getUTCMinutes(),
      s: d.getUTCSeconds()
    }
  }
  const out: Record<string, number> = {}
  for (const p of formatter(tz).formatToParts(ms)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value)
  }
  return { y: out.year, m: out.month, d: out.day, h: out.hour, mi: out.minute, s: out.second }
}

/** Parts as if they were UTC. Useful for wall-clock arithmetic. */
export function partsToFake(p: Parts): number {
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s)
}

export function fakeToParts(fake: number): Parts {
  return zonedParts(fake, 'UTC')
}

export function offsetAt(ms: number, tz: string): number {
  if (tz === 'UTC') return 0
  return partsToFake(zonedParts(ms, tz)) - Math.floor(ms / 1000) * 1000
}

/**
 * The instant at which a zone's clock shows the given wall time.
 * Times skipped by a DST jump resolve to the instant after the jump;
 * ambiguous times resolve to the first occurrence.
 */
export function zonedToUtc(p: Parts, tz: string): number {
  const fake = partsToFake(p)
  if (tz === 'UTC') return fake
  // Try the offsets in force on either side of any nearby transition.
  const before = fake - offsetAt(fake - DAY, tz)
  const after = fake - offsetAt(fake + DAY, tz)
  const valid = (t: number) => partsToFake(zonedParts(t, tz)) === fake
  if (valid(before)) return before
  if (valid(after)) return after
  return before
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

export function dayKeyOf(p: { y: number; m: number; d: number }): string {
  return `${pad(p.y, 4)}-${pad(p.m)}-${pad(p.d)}`
}

export function dayKey(ms: number, tz: string): string {
  return dayKeyOf(zonedParts(ms, tz))
}

export function parseDayKey(key: string): { y: number; m: number; d: number } {
  const [y, m, d] = key.split('-').map(Number)
  return { y, m, d }
}

export function isDayKey(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)))
}

export function addDays(key: string, n: number): string {
  const { y, m, d } = parseDayKey(key)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return dayKeyOf({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() })
}

export function addMonths(key: string, n: number): string {
  const { y, m, d } = parseDayKey(key)
  const first = new Date(Date.UTC(y, m - 1 + n, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  return dayKeyOf({ y: first.getUTCFullYear(), m: first.getUTCMonth() + 1, d: Math.min(d, last) })
}

export function diffDays(a: string, b: string): number {
  const pa = parseDayKey(a)
  const pb = parseDayKey(b)
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / DAY)
}

/** 0 = Sunday. */
export function weekdayOf(key: string): number {
  const { y, m, d } = parseDayKey(key)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function startOfWeek(key: string, weekStart: number): string {
  return addDays(key, -((weekdayOf(key) - weekStart + 7) % 7))
}

export function startOfMonth(key: string): string {
  return key.slice(0, 8) + '01'
}

/** Instant of local midnight at the start of a day. */
export function dayStart(key: string, tz: string): number {
  return zonedToUtc({ ...parseDayKey(key), h: 0, mi: 0, s: 0 }, tz)
}

export function atTime(key: string, minutes: number, tz: string): number {
  return zonedToUtc({ ...parseDayKey(key), h: Math.floor(minutes / 60), mi: Math.floor(minutes % 60), s: 0 }, tz)
}

/** Minutes since local midnight for an instant. */
export function minutesOfDay(ms: number, tz: string): number {
  const p = zonedParts(ms, tz)
  return p.h * 60 + p.mi
}

export function parseHHMM(s: string, fallback = 0): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s).trim())
  if (!m) return fallback
  const v = Number(m[1]) * 60 + Number(m[2])
  return v >= 0 && v <= 24 * 60 ? v : fallback
}

export function fmtHHMM(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

/** ISO week number (weeks start Monday, week 1 contains Jan 4th). */
export function isoWeek(key: string): number {
  const { y, m, d } = parseDayKey(key)
  const date = new Date(Date.UTC(y, m - 1, d))
  const dow = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - dow + 3)
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4))
  return 1 + Math.round(((date.getTime() - firstThursday.getTime()) / DAY - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7)
}

/** The number of the week a day is in. A week is named after its Thursday, also when it starts on Sunday. */
export function weekNumber(key: string, weekStart: number): number {
  return isoWeek(addDays(startOfWeek(key, weekStart), 3))
}

/** Local ISO string with offset, e.g. 2026-11-16T10:15:00+01:00. */
export function toLocalIso(ms: number, tz: string): string {
  const p = zonedParts(ms, tz)
  const off = Math.round(offsetAt(ms, tz) / MIN)
  const sign = off < 0 ? '-' : '+'
  const a = Math.abs(off)
  return `${dayKeyOf(p)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
}

/**
 * Parse a timestamp from the outside world. Strings without an offset are
 * wall time in `tz`. Returns NaN if it cannot be understood.
 */
export function parseLocalIso(input: unknown, tz: string): number {
  if (typeof input === 'number') return input
  if (typeof input !== 'string') return NaN
  const s = input.trim()
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(s)
  if (!m) return NaN
  const p: Parts = { y: +m[1], m: +m[2], d: +m[3], h: +(m[4] ?? 0), mi: +(m[5] ?? 0), s: +(m[6] ?? 0) }
  if (p.m < 1 || p.m > 12 || p.d < 1 || p.d > 31 || p.h > 24 || p.mi > 59) return NaN
  if (m[7]) {
    if (m[7] === 'Z') return partsToFake(p)
    const sign = m[7][0] === '-' ? -1 : 1
    const digits = m[7].slice(1).replace(':', '')
    return partsToFake(p) - sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2))) * MIN
  }
  return zonedToUtc(p, tz)
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function fmtTime(ms: number, tz: string, hour12 = false): string {
  const p = zonedParts(ms, tz)
  if (!hour12) return `${pad(p.h)}:${pad(p.mi)}`
  const h = p.h % 12 || 12
  return `${h}${p.mi ? ':' + pad(p.mi) : ''}${p.h < 12 ? 'am' : 'pm'}`
}

export function fmtDayLong(key: string): string {
  const { m, d } = parseDayKey(key)
  return `${WEEKDAYS[weekdayOf(key)]} ${d} ${MONTHS[m - 1]}`
}

export function fmtDayShort(key: string): string {
  const { m, d } = parseDayKey(key)
  return `${WEEKDAYS[weekdayOf(key)].slice(0, 3)} ${d} ${MONTHS[m - 1].slice(0, 3)}`
}

export function fmtDuration(minutes: number): string {
  const m = Math.round(minutes)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h} h ${r} min` : `${h} h`
}
