// Reading data that may be damaged: a half-written file, an old backup, or
// something edited by hand. Everything is checked field by field, bad entries
// are dropped, and missing parts fall back to defaults. This never throws for
// an object; it only rejects input that is not a Semester document at all.

import type { Calendar, Category, Change, ChatMessage, Deadline, Doc, FeedData, FeedEvent, Feeds, FocusEntry, IcalTime, LocalEvent, Overlay, Proposal, Subject, WidgetInstance } from './types'
import { DEFAULT_RULES, DEFAULT_SETTINGS, WIDGET_CATALOG, defaultDoc } from './defaults'
import { defaultRule } from './subjects'
import { isDayKey, isValidTimeZone } from './time'
import { isHexColor } from './util'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && isFinite(v) ? v : fallback)
const optStr = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined)
const optNum = (v: unknown): number | undefined => (typeof v === 'number' && isFinite(v) ? v : undefined)
const list = <T>(v: unknown, map: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(map).filter((x): x is T => x !== null) : [])
const strList = (v: unknown): string[] => list(v, (x) => (typeof x === 'string' ? x : null))
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback)
const range = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const n = num(v, fallback)
  return n >= lo && n <= hi ? n : fallback
}

const CATEGORIES: Category[] = ['lecture', 'exercise', 'lab', 'seminar', 'exam', 'study', 'other']
const optCategory = (v: unknown): Category | undefined => (CATEGORIES.includes(v as Category) ? (v as Category) : undefined)

function compact<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]
  return o
}

function calendar(v: unknown): Calendar | null {
  if (!isObj(v) || !optStr(v.id)) return null
  return compact({
    id: str(v.id),
    name: str(v.name, 'Calendar') || 'Calendar',
    color: isHexColor(v.color) ? v.color : '#3D6BFF',
    visible: v.visible !== false,
    kind: oneOf(v.kind, ['local', 'subscribed'] as const, 'local'),
    url: optStr(v.url),
    lastFetched: optNum(v.lastFetched),
    lastError: optStr(v.lastError)
  })
}

function event(v: unknown, calendarIds: Set<string>): LocalEvent | null {
  if (!isObj(v) || !optStr(v.id) || !calendarIds.has(str(v.calendarId))) return null
  const allDay = v.allDay === true && isDayKey(v.date) && isDayKey(v.endDate)
  const start = num(v.start, NaN)
  const end = num(v.end, NaN)
  if (!allDay && (isNaN(start) || isNaN(end) || end < start)) return null
  return compact({
    id: str(v.id),
    calendarId: str(v.calendarId),
    title: str(v.title, '(No title)') || '(No title)',
    start: isNaN(start) ? 0 : start,
    end: isNaN(end) ? 0 : end,
    allDay: allDay || undefined,
    date: allDay ? str(v.date) : undefined,
    endDate: allDay ? str(v.endDate) : undefined,
    location: optStr(v.location),
    notes: optStr(v.notes),
    done: v.done === true || undefined,
    doneAt: optNum(v.doneAt),
    subjectId: optStr(v.subjectId),
    category: optCategory(v.category),
    linkedLectureKeys: Array.isArray(v.linkedLectureKeys) && v.linkedLectureKeys.length ? strList(v.linkedLectureKeys) : undefined
  })
}

function subject(v: unknown): Subject | null {
  if (!isObj(v) || !optStr(v.id)) return null
  const code = str(v.code, 'SUBJ') || 'SUBJ'
  const r = isObj(v.rule) ? v.rule : {}
  const base = defaultRule(code)
  return compact({
    id: str(v.id),
    code,
    name: str(v.name),
    color: isHexColor(v.color) ? v.color : '#3D6BFF',
    emoji: optStr(v.emoji),
    examAt: optNum(v.examAt),
    totalLectures: optNum(v.totalLectures),
    deadlines: list(v.deadlines, (d): Deadline | null => (isObj(d) && optStr(d.id) && optNum(d.dueAt) !== undefined ? compact({ id: str(d.id), title: str(d.title, 'Deadline'), dueAt: num(d.dueAt, 0), done: d.done === true || undefined }) : null)),
    rule: {
      calendarIds: strList(r.calendarIds),
      match: Array.isArray(r.match) ? strList(r.match) : base.match,
      lectureWords: strList(r.lectureWords),
      excludeWords: strList(r.excludeWords),
      countUnlabeled: r.countUnlabeled === true
    },
    autoAttend: v.autoAttend === true || undefined,
    archived: v.archived === true || undefined
  })
}

function overlay(v: unknown): Overlay | null {
  if (!isObj(v)) return null
  const o: Overlay = compact({
    done: v.done === true || undefined,
    doneAt: optNum(v.doneAt),
    note: optStr(v.note),
    subjectId: v.subjectId === null ? null : optStr(v.subjectId),
    category: optCategory(v.category)
  })
  return Object.keys(o).length ? o : null
}

function change(v: unknown): Change | null {
  if (!isObj(v) || !optStr(v.id)) return null
  const base = { id: str(v.id), status: oneOf(v.status, ['pending', 'accepted', 'rejected'] as const, 'rejected') }
  switch (v.op) {
    case 'create_calendar':
      return optStr(v.name) ? compact({ ...base, op: 'create_calendar' as const, name: str(v.name), color: isHexColor(v.color) ? v.color : undefined }) : null
    case 'create_event': {
      const start = num(v.start, NaN)
      const end = num(v.end, NaN)
      if (isNaN(start) || isNaN(end) || end <= start || !optStr(v.calendar)) return null
      return compact({
        ...base,
        op: 'create_event' as const,
        calendar: str(v.calendar),
        title: str(v.title, '(No title)'),
        start,
        end,
        subjectId: optStr(v.subjectId),
        category: optCategory(v.category),
        notes: optStr(v.notes),
        location: optStr(v.location),
        linkedLectureKeys: Array.isArray(v.linkedLectureKeys) ? strList(v.linkedLectureKeys) : undefined
      })
    }
    case 'update_event': {
      if (!optStr(v.eventId) || !isObj(v.patch)) return null
      const p = v.patch
      return {
        ...base,
        op: 'update_event',
        eventId: str(v.eventId),
        patch: compact({ title: optStr(p.title), start: optNum(p.start), end: optNum(p.end), notes: optStr(p.notes), location: optStr(p.location), subjectId: optStr(p.subjectId), calendarId: optStr(p.calendarId) })
      }
    }
    case 'delete_event':
      return optStr(v.eventId) ? { ...base, op: 'delete_event', eventId: str(v.eventId) } : null
    default:
      return null
  }
}

function proposal(v: unknown): Proposal | null {
  if (!isObj(v) || !optStr(v.id)) return null
  const changes = list(v.changes, change)
  if (!changes.length) return null
  return compact({
    id: str(v.id),
    createdAt: num(v.createdAt, 0),
    source: str(v.source, 'mcp'),
    rationale: str(v.rationale),
    changes,
    status: oneOf(v.status, ['pending', 'accepted', 'partial', 'rejected', 'undone'] as const, 'rejected'),
    resolvedAt: optNum(v.resolvedAt)
  })
}

function chatMessage(v: unknown): ChatMessage | null {
  if (!isObj(v) || !optStr(v.id)) return null
  return compact({
    id: str(v.id),
    role: oneOf(v.role, ['user', 'assistant', 'system'] as const, 'assistant'),
    text: str(v.text),
    at: num(v.at, 0),
    provider: optStr(v.provider),
    tools: Array.isArray(v.tools) ? strList(v.tools) : undefined,
    proposalId: optStr(v.proposalId),
    error: v.error === true || undefined
    // `pending` is deliberately dropped: nothing is still streaming after a restart.
  })
}

const WIDGET_TYPES = new Set<string>(WIDGET_CATALOG.map((w) => w.type))

export function sanitizeDoc(input: unknown, today: string): Doc {
  if (!isObj(input)) throw new Error('Not a Semester data file.')
  const base = defaultDoc(today)
  const hasAnything = ['calendars', 'events', 'settings', 'subjects'].some((k) => k in input)
  if (!hasAnything) throw new Error('Not a Semester data file.')

  const calendars = list(input.calendars, calendar)
  const seen = new Set<string>()
  const uniqueCalendars = calendars.filter((c) => !seen.has(c.id) && seen.add(c.id))
  const calendarIds = new Set(uniqueCalendars.map((c) => c.id))
  const localIds = new Set(uniqueCalendars.filter((c) => c.kind === 'local').map((c) => c.id))
  const s = isObj(input.settings) ? input.settings : {}
  const r = isObj(input.rules) ? input.rules : {}
  const ui = isObj(input.ui) ? input.ui : {}
  const hhmm = (v: unknown, fallback: string) => (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? v : fallback)
  const overlays: Doc['overlays'] = {}
  if (isObj(input.overlays)) {
    for (const [k, v] of Object.entries(input.overlays)) {
      const o = overlay(v)
      if (o) overlays[k] = o
    }
  }
  void calendarIds
  const dayStartHour = Math.round(range(s.dayStartHour, 0, 23, DEFAULT_SETTINGS.dayStartHour))
  const dayEndHour = Math.round(range(s.dayEndHour, 1, 24, DEFAULT_SETTINGS.dayEndHour))

  return {
    version: 1,
    calendars: uniqueCalendars.length ? uniqueCalendars : base.calendars,
    events: list(input.events, (e) => event(e, localIds)),
    subjects: list(input.subjects, subject),
    overlays,
    widgets: Array.isArray(input.widgets)
      ? list(input.widgets, (w): WidgetInstance | null => (isObj(w) && optStr(w.id) && WIDGET_TYPES.has(str(w.type)) ? { id: str(w.id), type: w.type as WidgetInstance['type'], config: isObj(w.config) ? w.config : {} } : null))
      : base.widgets,
    settings: compact({
      theme: oneOf(s.theme, ['light', 'dark', 'system'] as const, DEFAULT_SETTINGS.theme),
      palette: str(s.palette, DEFAULT_SETTINGS.palette),
      weekStart: s.weekStart === 0 ? 0 : 1,
      dayStartHour: dayStartHour < dayEndHour ? dayStartHour : DEFAULT_SETTINGS.dayStartHour,
      dayEndHour: dayStartHour < dayEndHour ? dayEndHour : DEFAULT_SETTINGS.dayEndHour,
      defaultEventMinutes: range(s.defaultEventMinutes, 5, 720, DEFAULT_SETTINGS.defaultEventMinutes),
      timezone: typeof s.timezone === 'string' && isValidTimeZone(s.timezone) ? s.timezone : DEFAULT_SETTINGS.timezone,
      refreshMinutes: range(s.refreshMinutes, 5, 24 * 60, DEFAULT_SETTINGS.refreshMinutes),
      hour12: s.hour12 === true,
      showWeekNumbers: s.showWeekNumbers !== false,
      showWeekends: s.showWeekends !== false,
      dimPast: s.dimPast !== false,
      termStart: isDayKey(s.termStart) ? s.termStart : undefined,
      chatProvider: str(s.chatProvider, DEFAULT_SETTINGS.chatProvider),
      focusMinutes: range(s.focusMinutes, 1, 180, DEFAULT_SETTINGS.focusMinutes),
      breakMinutes: range(s.breakMinutes, 1, 60, DEFAULT_SETTINGS.breakMinutes)
    }),
    rules: {
      earliestStart: hhmm(r.earliestStart, DEFAULT_RULES.earliestStart),
      latestEnd: hhmm(r.latestEnd, DEFAULT_RULES.latestEnd),
      maxStudyHoursPerDay: range(r.maxStudyHoursPerDay, 0, 24, DEFAULT_RULES.maxStudyHoursPerDay),
      daysOff: Array.isArray(r.daysOff) ? r.daysOff.filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6) : DEFAULT_RULES.daysOff,
      breakMinutes: range(r.breakMinutes, 0, 240, DEFAULT_RULES.breakMinutes),
      bufferMinutes: range(r.bufferMinutes, 0, 240, DEFAULT_RULES.bufferMinutes),
      lectureMinutes: range(r.lectureMinutes, 15, 480, DEFAULT_RULES.lectureMinutes),
      custom: str(r.custom)
    },
    instruction: typeof input.instruction === 'string' && input.instruction.trim() ? input.instruction : null,
    proposals: list(input.proposals, proposal),
    chat: list(input.chat, chatMessage),
    focusLog: list(input.focusLog, (f): FocusEntry | null => (isObj(f) && optNum(f.at) !== undefined && optNum(f.minutes) !== undefined ? compact({ at: num(f.at, 0), minutes: num(f.minutes, 0), subjectId: optStr(f.subjectId) }) : null)),
    ui: {
      view: oneOf(ui.view, ['month', 'week', 'day', 'agenda'] as const, 'week'),
      date: isDayKey(ui.date) ? ui.date : today,
      dockTab: oneOf(ui.dockTab, ['widgets', 'calendars'] as const, 'widgets'),
      dockOpen: ui.dockOpen !== false,
      sidebarOpen: ui.sidebarOpen !== false
    }
  }
}

function icalTime(v: unknown): IcalTime | null {
  if (!isObj(v)) return null
  const t = { y: num(v.y, NaN), m: num(v.m, NaN), d: num(v.d, NaN), h: num(v.h, 0), mi: num(v.mi, 0), s: num(v.s, 0), isDate: v.isDate === true, tz: typeof v.tz === 'string' ? v.tz : null }
  return isNaN(t.y) || isNaN(t.m) || isNaN(t.d) ? null : t
}

function feedEvent(v: unknown): FeedEvent | null {
  if (!isObj(v) || !optStr(v.uid)) return null
  const start = icalTime(v.start)
  if (!start) return null
  return compact({
    uid: str(v.uid),
    summary: str(v.summary, '(No title)'),
    description: optStr(v.description),
    location: optStr(v.location),
    start,
    end: icalTime(v.end) ?? undefined,
    durationMs: optNum(v.durationMs),
    rrule: optStr(v.rrule),
    exdates: Array.isArray(v.exdates) ? list(v.exdates, icalTime) : undefined,
    rdates: Array.isArray(v.rdates) ? list(v.rdates, icalTime) : undefined,
    recurrenceId: icalTime(v.recurrenceId) ?? undefined,
    cancelled: v.cancelled === true || undefined
  })
}

export function sanitizeFeed(v: unknown): FeedData | null {
  if (!isObj(v) || !Array.isArray(v.events)) return null
  return compact({ name: optStr(v.name), timezone: optStr(v.timezone), events: list(v.events, feedEvent), fetchedAt: num(v.fetchedAt, 0) })
}

export function sanitizeFeeds(v: unknown): Feeds {
  const out: Feeds = {}
  if (!isObj(v)) return out
  for (const [id, f] of Object.entries(v)) {
    const feed = sanitizeFeed(f)
    if (feed) out[id] = feed
  }
  return out
}

export interface Backup {
  app: 'semester'
  backupVersion: 1
  exportedAt: number
  doc: Doc
  feeds: Feeds
}

export function makeBackup(doc: Doc, feeds: Feeds, now: number): Backup {
  return { app: 'semester', backupVersion: 1, exportedAt: now, doc, feeds }
}

/** Accepts a backup file, or a bare document. Throws with a readable message if it is neither. */
export function readBackup(text: string, today: string): { doc: Doc; feeds: Feeds } {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('This file is not valid JSON, so it cannot be a Semester backup.')
  }
  if (isObj(parsed) && isObj(parsed.doc)) return { doc: sanitizeDoc(parsed.doc, today), feeds: sanitizeFeeds(parsed.feeds) }
  return { doc: sanitizeDoc(parsed, today), feeds: {} }
}
