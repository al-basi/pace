// Minimal, forgiving iCalendar (RFC 5545) reader. It extracts what a calendar
// view needs from VEVENTs and never throws on odd input: bad lines are skipped.

import { makeIds } from './feed-ids'
import { classifyText } from './subjects'
import type { FeedData, FeedEvent, IcalTime } from './types'
import { isValidTimeZone, offsetAt } from './time'

interface Line {
  name: string
  params: Record<string, string>
  value: string
}

/** Outlook/Exchange feeds use Windows zone names instead of IANA ones. */
const WINDOWS_ZONES: Record<string, string> = {
  'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'Romance Standard Time': 'Europe/Paris',
  'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'FLE Standard Time': 'Europe/Helsinki',
  'E. Europe Standard Time': 'Europe/Chisinau',
  'GTB Standard Time': 'Europe/Bucharest',
  'Turkey Standard Time': 'Europe/Istanbul',
  'Russian Standard Time': 'Europe/Moscow',
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles',
  'India Standard Time': 'Asia/Kolkata',
  'China Standard Time': 'Asia/Shanghai',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  'SE Asia Standard Time': 'Asia/Bangkok',
  'Singapore Standard Time': 'Asia/Singapore',
  'Korea Standard Time': 'Asia/Seoul',
  'Arabian Standard Time': 'Asia/Dubai',
  'Arab Standard Time': 'Asia/Riyadh',
  'Israel Standard Time': 'Asia/Jerusalem',
  'Egypt Standard Time': 'Africa/Cairo',
  'South Africa Standard Time': 'Africa/Johannesburg',
  'E. South America Standard Time': 'America/Sao_Paulo',
  'Atlantic Standard Time': 'America/Halifax',
  'Alaskan Standard Time': 'America/Anchorage',
  'Hawaiian Standard Time': 'Pacific/Honolulu',
  'US Mountain Standard Time': 'America/Phoenix',
  'New Zealand Standard Time': 'Pacific/Auckland',
  'E. Australia Standard Time': 'Australia/Brisbane',
  'Cen. Australia Standard Time': 'Australia/Adelaide',
  'W. Australia Standard Time': 'Australia/Perth',
  'SA Pacific Standard Time': 'America/Bogota',
  'Argentina Standard Time': 'America/Argentina/Buenos_Aires',
  'Pakistan Standard Time': 'Asia/Karachi',
  'Central America Standard Time': 'America/Guatemala',
  'Central Standard Time (Mexico)': 'America/Mexico_City',
  'Iran Standard Time': 'Asia/Tehran',
  'Morocco Standard Time': 'Africa/Casablanca',
  'Nepal Standard Time': 'Asia/Kathmandu',
  'W. Central Africa Standard Time': 'Africa/Lagos',
  'E. Africa Standard Time': 'Africa/Nairobi',
  'Taipei Standard Time': 'Asia/Taipei',
  'Newfoundland Standard Time': 'America/St_Johns',
  'Canada Central Standard Time': 'America/Regina',
  UTC: 'UTC'
}

export function normalizeZone(tzid: string | undefined): string | null {
  if (!tzid) return null
  // Every line with a time asks, and asking the system is slow.
  const known = zones.get(tzid)
  if (known !== undefined) return known
  const z = tzid.trim().replace(/^"|"$/g, '')
  const parts = z.split('/')
  const found =
    WINDOWS_ZONES[z] ??
    (z === 'Z' || /^(UTC|GMT|Etc\/UTC)$/i.test(z) ? 'UTC' : isValidTimeZone(z) ? z : null) ??
    // Some producers prefix IANA names, e.g. /freeassociation.sourceforge.net/Europe/Oslo
    [3, 2].map((n) => parts.slice(-n).join('/')).find((x) => x.includes('/') && isValidTimeZone(x)) ??
    null
  if (zones.size < 500) zones.set(tzid, found)
  return found
}
const zones = new Map<string, string | null>()

/** "-0530" in minutes. */
const minutesOff = (s: string) => (s[0] === '-' ? -1 : 1) * (Number(s.slice(1, 3)) * 60 + Number(s.slice(3, 5)))

/**
 * The zones a file describes itself, under names of its own such as "Customized Time Zone". Each
 * becomes the known zone that has the same time in winter and in summer.
 */
function ownZones(lines: string[], home: string | undefined): Map<string, string> {
  const out = new Map<string, string>()
  let id = '', part = ''
  let rules: Record<string, { to: number; month: number }> = {}
  const rule = () => (rules[part] ??= { to: NaN, month: 0 })
  for (const raw of lines) {
    if (/^BEGIN:VTIMEZONE/i.test(raw)) [id, part, rules] = ['', '', {}]
    else if (/^BEGIN:(STANDARD|DAYLIGHT)/i.test(raw)) part = raw.slice(6).trim().toUpperCase()
    else if (/^BEGIN:VEVENT/i.test(raw)) part = ''
    else if (/^TZID[:;]/i.test(raw)) id = parseLine(raw)?.value.trim() ?? ''
    else if (part && /^TZOFFSETTO:[+-]\d{4}/i.test(raw)) rule().to = minutesOff(raw.slice(11))
    // A file without a rule says the month in the date it begins.
    else if (part && /^DTSTART[^:]*:\d{6}/i.test(raw)) rule().month ||= Number(raw.slice(raw.indexOf(':') + 5).slice(0, 2))
    else if (part && /^RRULE:.*BYMONTH=(\d+)/i.test(raw)) rule().month = Number(/BYMONTH=(\d+)/i.exec(raw)![1])
    else if (/^END:VTIMEZONE/i.test(raw) && id && !normalizeZone(id) && rules.STANDARD?.to !== undefined) {
      const plain = rules.STANDARD.to
      const summer = rules.DAYLIGHT?.to ?? plain
      const [january, july] = (rules.DAYLIGHT?.month ?? 0) > 6 ? [summer, plain] : [plain, summer]
      const year = new Date().getUTCFullYear()
      const fits = (tz: string) => offsetAt(Date.UTC(year, 0, 15), tz) === january * 60_000 && offsetAt(Date.UTC(year, 6, 15), tz) === july * 60_000
      // As far from UTC as here and no word of summer time: a file that says too little about here, not a zone without one.
      const near = (tz: string) => [0, 6].some((m) => offsetAt(Date.UTC(year, m, 15), tz) === plain * 60_000)
      const likeHere = !rules.DAYLIGHT && near(home ?? Intl.DateTimeFormat().resolvedOptions().timeZone)
      const zone = likeHere ? undefined : [...(home ? [home] : []), ...Object.values(WINDOWS_ZONES), ...Intl.supportedValuesOf('timeZone')].find(fits)
      if (zone) out.set(id, zone)
    }
  }
  return out
}

function unfold(text: string): string[] {
  const raw = text.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  for (const line of raw) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && out.length) out[out.length - 1] += line.slice(1)
    else out.push(line)
  }
  return out
}

function parseLine(line: string): Line | null {
  // name *(";" param) ":" value — parameter values may be quoted and contain ':' or ';'
  let i = 0
  let inQuote = false
  for (; i < line.length; i++) {
    const c = line[i]
    if (c === '"') inQuote = !inQuote
    else if (c === ':' && !inQuote) break
  }
  if (i >= line.length) return null
  const head = line.slice(0, i)
  const value = line.slice(i + 1)
  const parts: string[] = []
  let cur = ''
  inQuote = false
  for (const c of head) {
    if (c === '"') inQuote = !inQuote
    if (c === ';' && !inQuote) {
      parts.push(cur)
      cur = ''
    } else cur += c
  }
  parts.push(cur)
  const name = parts[0].toUpperCase()
  if (!name) return null
  const params: Record<string, string> = {}
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=')
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '')
  }
  return { name, params, value }
}

export function unescapeText(s: string): string {
  return s.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c))
}

export function parseIcalTime(value: string, params: Record<string, string>, defaultTz: string | null, own?: Map<string, string>): IcalTime | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim())
  if (!m) return null
  const isDate = !m[4]
  const t: IcalTime = {
    y: +m[1],
    m: +m[2],
    d: +m[3],
    h: +(m[4] ?? 0),
    mi: +(m[5] ?? 0),
    s: +(m[6] ?? 0),
    isDate,
    tz: null
  }
  if (t.m < 1 || t.m > 12 || t.d < 1 || t.d > new Date(Date.UTC(t.y, t.m, 0)).getUTCDate()) return null
  if (!isDate) t.tz = m[7] ? 'UTC' : (normalizeZone(params.TZID) ?? own?.get(params.TZID?.trim()) ?? defaultTz)
  return t
}

export function parseDuration(value: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim())
  if (!m) return null
  const ms = ((+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * 24 * 3600 + +(m[4] ?? 0) * 3600 + +(m[5] ?? 0) * 60 + +(m[6] ?? 0)) * 1000
  return m[1] === '-' ? -ms : ms
}

/**
 * Titles are one line. TP writes a second one, often the first again: "Lecture 1", "Lecture".
 * What is left out but says more than the kind of event it is comes back as the topic of the day.
 */
function oneLine(title: string): { title: string; topic: string } {
  const lines = title.split('\n').map((s) => s.trim()).filter(Boolean)
  const words = (s: string) => s.toLowerCase().split(/\s+/)
  const said = (line: string, before: string) => words(line).every((w) => words(before).includes(w))
  const again = (line: string, i: number) => i > 0 && said(line, lines.slice(0, i).join(' '))
  return { title: lines.filter((l, i) => !again(l, i)).join(' '), topic: lines.filter((l, i) => again(l, i) && l !== lines[0] && classifyText(l) === 'other').join(', ') }
}

export function parseIcs(text: string): FeedData {
  // Some programs start the file with a byte order mark.
  const lines = unfold(text.replace(/^\uFEFF/, ''))
  const events: FeedEvent[] = []
  let name: string | undefined
  let timezone: string | undefined
  let sawCalendar = false
  /** TP numbers its events anew every time it is asked. */
  let looseIds = false

  // First pass for calendar-level defaults, since they may appear after events.
  for (const raw of lines) {
    if (raw.startsWith('X-WR-TIMEZONE')) {
      const l = parseLine(raw)
      const z = l && normalizeZone(l.value)
      if (z) timezone = z
    } else if (raw.startsWith('X-WR-CALNAME')) {
      const l = parseLine(raw)
      if (l) name = unescapeText(l.value).trim()
    } else if (/^PRODID:.*\/\/TP\b/i.test(raw)) looseIds = true
    else if (/^BEGIN:VCALENDAR/i.test(raw)) sawCalendar = true
  }
  if (!sawCalendar) throw new Error('Not an iCalendar file (missing BEGIN:VCALENDAR)')

  const own = lines.some((l) => /^BEGIN:VTIMEZONE/i.test(l)) ? ownZones(lines, timezone) : undefined
  const stack: string[] = []
  let cur: (Partial<FeedEvent> & { exdates: IcalTime[]; rdates: IcalTime[]; topic?: string }) | null = null

  for (const raw of lines) {
    if (!raw) continue
    const l = parseLine(raw)
    if (!l) continue
    if (l.name === 'BEGIN') {
      const comp = l.value.trim().toUpperCase()
      stack.push(comp)
      if (comp === 'VEVENT') cur = { exdates: [], rdates: [] }
      continue
    }
    if (l.name === 'END') {
      const comp = l.value.trim().toUpperCase()
      if (comp === 'VEVENT' && cur) {
        if (cur.start && cur.uid === undefined) {
          // UID is required by the spec but not every producer writes one.
          cur.uid = `nouid-${cur.summary ?? ''}-${cur.start.y}${cur.start.m}${cur.start.d}${cur.start.h}${cur.start.mi}`
        }
        if (cur.start && cur.uid) {
          const ev: FeedEvent = { uid: cur.uid, summary: cur.summary ?? '(No title)', start: cur.start }
          const about = [cur.topic, cur.description].filter(Boolean).join('\n')
          if (about) ev.description = about
          if (cur.location) ev.location = cur.location
          if (cur.end) ev.end = cur.end
          if (cur.durationMs != null) ev.durationMs = cur.durationMs
          if (cur.rrule) ev.rrule = cur.rrule
          if (cur.exdates.length) ev.exdates = cur.exdates
          if (cur.rdates.length) ev.rdates = cur.rdates
          if (cur.recurrenceId) ev.recurrenceId = cur.recurrenceId
          if (cur.cancelled) ev.cancelled = true
          if (cur.url) ev.url = cur.url
          events.push(ev)
        }
        cur = null
      }
      const idx = stack.lastIndexOf(comp)
      if (idx >= 0) stack.length = idx
      continue
    }
    // Only read properties directly inside VEVENT (not inside a nested VALARM).
    if (!cur || stack[stack.length - 1] !== 'VEVENT') continue
    const defaultTz = timezone ?? null
    switch (l.name) {
      case 'UID':
        cur.uid = l.value.trim()
        break
      case 'SUMMARY': {
        const { title, topic } = oneLine(unescapeText(l.value))
        cur.summary = title
        cur.topic = topic
        break
      }
      case 'DESCRIPTION':
        cur.description = unescapeText(l.value).trim()
        break
      case 'LOCATION':
        cur.location = unescapeText(l.value).trim()
        break
      case 'DTSTART': {
        const t = parseIcalTime(l.value, l.params, defaultTz, own)
        if (t) cur.start = t
        break
      }
      case 'DTEND': {
        const t = parseIcalTime(l.value, l.params, defaultTz, own)
        if (t) cur.end = t
        break
      }
      case 'DURATION': {
        const d = parseDuration(l.value)
        if (d != null && d >= 0) cur.durationMs = d
        break
      }
      case 'RRULE':
        cur.rrule = l.value.trim()
        break
      case 'EXDATE':
      case 'RDATE':
        for (const v of l.value.split(',')) {
          const t = parseIcalTime(v, l.params, defaultTz, own)
          if (t) (l.name === 'EXDATE' ? cur.exdates : cur.rdates).push(t)
        }
        break
      case 'RECURRENCE-ID': {
        const t = parseIcalTime(l.value, l.params, defaultTz, own)
        if (t) cur.recurrenceId = t
        break
      }
      case 'URL':
        cur.url = l.value.trim()
        break
      case 'STATUS':
        if (l.value.trim().toUpperCase() === 'CANCELLED') cur.cancelled = true
        break
    }
  }
  // Single events with one id between them would share their tick and their note. A series may use it for its changes.
  const inSeries = new Set(events.filter((e) => e.rrule || e.recurrenceId || e.rdates?.length).map((e) => e.uid))
  const alone = new Map<string, FeedEvent[]>()
  for (const e of events) if (!inSeries.has(e.uid)) alone.get(e.uid)?.push(e) ?? alone.set(e.uid, [e])
  for (const same of alone.values()) {
    if (same.length < 2) continue
    // Each by its own time, so that a tick stays where it is when the first of them goes.
    const uids = new Set<string>()
    for (const e of same) {
      e.uid += `@${e.start.y}-${e.start.m}-${e.start.d}T${e.start.h}:${e.start.mi}`
      while (uids.has(e.uid)) e.uid += '+'
      uids.add(e.uid)
    }
  }
  const data: FeedData = { events: looseIds ? makeIds(events) : events, fetchedAt: 0 }
  if (name) data.name = name
  if (timezone) data.timezone = timezone
  return data
}

// ---- Writing (export of local calendars) -----------------------------------

function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

function fold(line: string): string {
  const out: string[] = []
  let rest = line
  while (rest.length > 74) {
    // Not in the middle of an emoji, which is two characters long here.
    const at = /[\uD800-\uDBFF]/.test(rest[73]) ? 73 : 74
    out.push(rest.slice(0, at))
    rest = ' ' + rest.slice(at)
  }
  out.push(rest)
  return out.join('\r\n')
}

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

export interface ExportEvent {
  id: string
  title: string
  start: number
  end: number
  allDay?: boolean
  date?: string
  endDate?: string
  location?: string
  notes?: string
}

export function writeIcs(name: string, events: ExportEvent[], now: number): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pace//Study calendar//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${escapeText(name)}`]
  for (const e of events) {
    // The app's first name. A calendar that has imported these before knows them by it.
    lines.push('BEGIN:VEVENT', `UID:${e.id}@chroniq`, `DTSTAMP:${stamp(now)}`)
    if (e.allDay && e.date && e.endDate) {
      lines.push(`DTSTART;VALUE=DATE:${e.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${e.endDate.replace(/-/g, '')}`)
    } else {
      lines.push(`DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`)
    }
    lines.push(`SUMMARY:${escapeText(e.title)}`)
    if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`)
    if (e.notes) lines.push(`DESCRIPTION:${escapeText(e.notes)}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
