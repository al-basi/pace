// Plain-text event entry: "Math exercise fri 14-16", "Dentist tomorrow 9:30 for 45min",
// "Hand in report 25.11". Whatever is not understood as a date or time becomes the title.

import { addDays, dayKeyOf, isDayKey, parseDayKey, weekdayOf } from './time'

export interface QuickAddResult {
  title: string
  date: string
  allDay: boolean
  /** Minutes from local midnight; present when not all-day. */
  startMin?: number
  endMin?: number
  /** Text after '#', to be matched against calendar names. */
  calendarHint?: string
}

const DAYS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6
}
const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
}

function clock(h: string, m: string | undefined, ap: string | undefined): number | null {
  let hour = Number(h)
  const min = Number(m ?? 0)
  if (ap) {
    if (hour < 1 || hour > 12) return null
    if (ap.toLowerCase() === 'pm' && hour < 12) hour += 12
    if (ap.toLowerCase() === 'am' && hour === 12) hour = 0
  }
  if (hour > 24 || min > 59) return null
  return hour * 60 + min
}

/** A date without a year means the next time that date comes around. */
function resolveYearless(day: number, month: number, today: string): string | null {
  const t = parseDayKey(today)
  for (const y of [t.y, t.y + 1]) {
    const key = dayKeyOf({ y, m: month, d: day })
    if (isDayKey(key) && parseDayKey(key).d === day && new Date(Date.UTC(y, month - 1, day)).getUTCMonth() === month - 1 && key >= today) return key
  }
  return null
}

export function parseQuickAdd(input: string, today: string, defaultMinutes = 60): QuickAddResult | null {
  let text = ` ${input.trim()} `
  if (!text.trim()) return null
  let date: string | null = null
  let startMin: number | undefined
  let endMin: number | undefined
  let duration: number | undefined
  let calendarHint: string | undefined

  const take = (re: RegExp, fn: (m: RegExpExecArray) => boolean | void) => {
    // Try every match until one is accepted ("3 exercise" is not a date, "25 nov" is).
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
    let m: RegExpExecArray | null
    while ((m = g.exec(text))) {
      if (fn(m) !== false) {
        text = text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)
        return
      }
      g.lastIndex = m.index + 1
    }
  }

  take(/\s#([\p{L}\p{N}_-]+)/u, (m) => {
    calendarHint = m[1]
  })

  // Durations: "for 2h", "90min", "1.5 hours"
  take(/\s(?:for\s+)?(\d+(?:[.,]\d+)?)\s*(h|hr|hrs|hour|hours|t|timer)(?=\s)/i, (m) => {
    duration = Math.round(parseFloat(m[1].replace(',', '.')) * 60)
  })
  take(/\s(?:for\s+)?(\d+)\s*(m|min|mins|minutes)(?=\s)/i, (m) => {
    duration = (duration ?? 0) + Number(m[1])
  })

  // Dates
  take(/\s(\d{4})-(\d{2})-(\d{2})(?=\s)/, (m) => {
    const key = `${m[1]}-${m[2]}-${m[3]}`
    if (!isDayKey(key)) return false
    date = key
  })
  if (!date)
    take(/\s(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\.?(?=\s)/, (m) => {
      const d = Number(m[1])
      const mo = Number(m[2])
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return false
      if (m[3]) {
        const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
        date = dayKeyOf({ y, m: mo, d })
      } else {
        const r = resolveYearless(d, mo, today)
        if (!r) return false
        date = r
      }
    })
  if (!date)
    take(/\s(?:(\d{1,2})(?:st|nd|rd|th)?\.?\s+([a-z]{3,9})|([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?)(?=\s)/i, (m) => {
      const mo = MONTHS[(m[2] ?? m[3]).toLowerCase()]
      const d = Number(m[1] ?? m[4])
      if (!mo || d < 1 || d > 31) return false
      const r = resolveYearless(d, mo, today)
      if (!r) return false
      date = r
    })
  if (!date)
    take(/\s(today|tonight|tomorrow|tmrw|tmr)(?=\s)/i, (m) => {
      date = /^to(day|night)$/i.test(m[1]) ? today : addDays(today, 1)
    })
  if (!date)
    take(/\s(?:(next|on)\s+)?(sun|mon|tues?|wed|weds|thu|thurs?|fri|sat)(?:day|sday|nesday|urday)?(?=\s)/i, (m) => {
      const wd = DAYS[m[2].toLowerCase()]
      if (wd === undefined) return false
      let ahead = (wd - weekdayOf(today) + 7) % 7
      if (m[1]?.toLowerCase() === 'next') ahead += 7
      date = addDays(today, ahead)
    })

  // Time ranges: "14-16", "14:00-16:30", "2-4pm", "9am-11am"
  take(/\s(?:at\s+|from\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|to|until)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?(?=\s)/i, (m) => {
    const endAp = m[6]
    const startAp = m[3] ?? (endAp && Number(m[1]) <= Number(m[4]) ? endAp : undefined)
    const s = clock(m[1], m[2], startAp)
    const e = clock(m[4], m[5], endAp)
    if (s === null || e === null || e <= s) return false
    startMin = s
    endMin = e
  })
  if (startMin === undefined)
    take(/\s(?:at\s+|kl\.?\s*)?(\d{1,2})[:.](\d{2})\s*(am|pm)?(?=\s)/i, (m) => {
      const s = clock(m[1], m[2], m[3])
      if (s === null) return false
      startMin = s
    })
  if (startMin === undefined)
    take(/\s(?:at\s+)?(\d{1,2})\s*(am|pm)(?=\s)/i, (m) => {
      const s = clock(m[1], undefined, m[2])
      if (s === null) return false
      startMin = s
    })
  if (startMin === undefined)
    take(/\s(?:at|kl\.?)\s+(\d{1,2})(?=\s)/i, (m) => {
      const s = clock(m[1], undefined, undefined)
      if (s === null) return false
      startMin = s
    })

  const title = text.replace(/\s+/g, ' ').replace(/\s+(on|at|from)$/i, '').trim()
  if (!title) return null
  const result: QuickAddResult = { title, date: date ?? today, allDay: startMin === undefined }
  if (startMin !== undefined) {
    result.startMin = startMin
    result.endMin = Math.min(24 * 60, endMin ?? startMin + (duration ?? defaultMinutes))
  }
  if (calendarHint) result.calendarHint = calendarHint
  return result
}
