// Reading a date or a time someone typed into a field. The field shows what was
// understood in words, so a misread date is seen at once.

import { dayKey, diffDays, isDayKey, parseDayKey, weekdayOf, MONTHS, WEEKDAYS } from './time'

const pad = (n: number) => String(n).padStart(2, '0')

/** "14:30", "14.30", "1430", "9", "2:30 pm", "0230p" to "HH:MM"; null if it is not a time. */
export function readTime(text: string): string | null {
  const m = /^(\d{1,2})(?:[:.\s]?(\d{2}))?\s*(?:([ap])\.?\s*m?\.?)?$/i.exec(text.trim().replace(/^kl\.?\s*/i, ''))
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2] ?? 0)
  if (m[3]) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0)
  }
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : null
}

/** English and Norwegian month names share their first three letters except these. */
const NORWEGIAN: Record<string, number> = { mai: 5, okt: 10, des: 12 }
const monthOf = (word: string): number => {
  const w = word.toLowerCase().slice(0, 3)
  return NORWEGIAN[w] ?? MONTHS.findIndex((m) => m.toLowerCase().slice(0, 3) === w) + 1
}

/** A real day or null. Without a year, the one that puts it closest to `near`. */
function dayOf(y: number | null, m: number, d: number, near: string): string | null {
  const key = (year: number) => `${year}-${pad(m)}-${pad(d)}`
  const real = (k: string) => isDayKey(k) && parseDayKey(k).d === d && dayKey(Date.parse(`${k}T12:00Z`), 'UTC') === k
  if (y !== null) return y < 1900 || y > 2200 ? null : real(key(y)) ? key(y) : null
  const at = Number(near.slice(0, 4))
  return [at, at - 1, at + 1].map(key).filter(real).sort((a, b) => Math.abs(diffDays(near, a)) - Math.abs(diffDays(near, b)))[0] ?? null
}

/** "5 jan", "5. januar 2027", "Jan 5", "05.01.2027", "5/1", "05012027", "2027-01-05". Day comes before month. */
export function readDay(text: string, near: string): string | null {
  const s = text.trim().toLowerCase().replace(/^\p{L}+day,?\s+(?=\d)|^\p{L}{2,3}\.?,?\s+(?=\d{1,2}\.?\s+\p{L})/u, '')
  const year = (v?: string) => (v ? (v.length === 2 ? 2000 + Number(v) : Number(v)) : null)
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (m) return dayOf(Number(m[1]), Number(m[2]), Number(m[3]), near)
  m = /^(\d{1,2})[./\-\s](\d{1,2})\.?(?:[./\-\s]?(\d{4}|\d{2}))?$/.exec(s) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s)
  if (m) return dayOf(year(m[3]), Number(m[2]), Number(m[1]), near)
  m = /^(\d{1,2})\.?\s*(\p{L}{3,})\.?,?\s*(\d{4}|\d{2})?$/u.exec(s)
  if (m && monthOf(m[2])) return dayOf(year(m[3]), monthOf(m[2]), Number(m[1]), near)
  m = /^(\p{L}{3,})\.?\s*(\d{1,2})(?:,?\s+(\d{4}))?$/u.exec(s)
  if (m && monthOf(m[1])) return dayOf(year(m[3]), monthOf(m[1]), Number(m[2]), near)
  return null
}

/** "Tue 5 Jan 2027": reads back with `readDay`. */
export function showDay(day: string): string {
  const { y, m, d } = parseDayKey(day)
  return `${WEEKDAYS[weekdayOf(day)].slice(0, 3)} ${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`
}
