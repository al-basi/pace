// Reading data that may be damaged: a half-written file, an old backup, or
// something edited by hand. Everything is checked field by field, bad entries
// are dropped, and missing parts fall back to defaults. This never throws for
// an object; it only rejects input that is not a Pace document at all.

import type { Calendar, CanvasChoices, CanvasSource, Category, Change, ChatMessage, Conversation, Deadline, Doc, FeedData, FeedEvent, Feeds, FocusEntry, Habit, IcalTime, LocalEvent, LectureSlot, Look, Moment, Note, Overlay, Proposal, SavedView, Subject, Todo, WidgetInstance } from './types'
import { PROBLEM_ACTIONS } from './chatgpt'
import { isAnnouncement } from './canvas'
import { readClassIcon } from './class-icon'
import { splitHistory, titleFrom } from './conversations'
import { readPictureChoice } from './pictures'
import { DEFAULT_LOOK, DEFAULT_RULES, DEFAULT_SETTINGS, GRID_COLUMNS, WIDGET_CATALOG, WIDGET_MAX_ROWS, WIDGET_MIN, WIDGET_SIZES, defaultDoc } from './defaults'
import { DEFAULT_CAPTURE, isShortcut } from './shortcut'
import { defaultRule } from './subjects'
import { addDays, isDayKey, isValidTimeZone } from './time'
import { SCHOOLS } from './timetable'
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
    school: SCHOOLS.find((s) => s.id === v.school)?.id,
    replacedBy: optStr(v.replacedBy),
    shown: isObj(v.shown) ? Object.fromEntries(Object.entries(v.shown).filter((x): x is [string, boolean] => typeof x[1] === 'boolean')) : undefined,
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
    busy: v.busy === true || undefined,
    location: optStr(v.location),
    notes: optStr(v.notes),
    done: v.done === true || undefined,
    doneAt: optNum(v.doneAt),
    subjectId: v.subjectId === null ? null : optStr(v.subjectId),
    category: optCategory(v.category),
    linkedLectureKeys: Array.isArray(v.linkedLectureKeys) && v.linkedLectureKeys.length ? strList(v.linkedLectureKeys) : undefined,
    seriesId: optStr(v.seriesId)
  })
}

function canvasSource(v: unknown): CanvasSource | undefined {
  if (!isObj(v) || !optStr(v.id)) return undefined
  return compact({ id: str(v.id), course: str(v.course), url: optStr(v.url), points: optNum(v.points), submitted: typeof v.submitted === 'boolean' ? v.submitted : undefined })
}

function canvasChoices(v: unknown): CanvasChoices {
  const c = isObj(v) ? v : {}
  const entries = (x: unknown) => (isObj(x) ? Object.entries(x) : [])
  return {
    ...(typeof c.assistant === 'boolean' ? { assistant: c.assistant } : {}),
    courses: Object.fromEntries(entries(c.courses).filter((e): e is [string, string] => !!optStr(e[1]))),
    // A hidden course was once a course without a class.
    shown: Object.fromEntries([...entries(c.courses).flatMap(([id, x]) => (x === null ? [[id, 'hide']] : [])), ...entries(c.shown).filter((e) => e[1] === 'show' || e[1] === 'hide')]),
    removed: strList(c.removed)
  }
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
    alias: str(v.alias).trim() || undefined,
    color: isHexColor(v.color) ? v.color : '#3D6BFF',
    icon: readClassIcon(v.icon, v.emoji),
    examAt: optNum(v.examAt),
    totalLectures: optNum(v.totalLectures),
    lecturesDone: optNum(v.lecturesDone),
    deadlines: list(v.deadlines, (d): Deadline | null => (isObj(d) && optStr(d.id) && optNum(d.dueAt) !== undefined ? compact({ id: str(d.id), title: str(d.title, 'Deadline'), dueAt: num(d.dueAt, 0), done: d.done === true || undefined, canvas: canvasSource(d.canvas) }) : null)),
    rule: {
      calendarIds: strList(r.calendarIds),
      match: Array.isArray(r.match) ? strList(r.match) : base.match,
      lectureWords: strList(r.lectureWords),
      excludeWords: strList(r.excludeWords),
      countUnlabeled: r.countUnlabeled === true
    },
    autoAttend: v.autoAttend === true || undefined,
    archived: v.archived === true || undefined,
    hide: Array.isArray(v.hide) && v.hide.length ? v.hide.filter((c): c is Category => CATEGORIES.includes(c as Category)) : undefined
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
        patch: compact({ title: optStr(p.title), start: optNum(p.start), end: optNum(p.end), notes: optStr(p.notes), location: optStr(p.location), subjectId: optStr(p.subjectId), calendarId: optStr(p.calendarId) }),
        ...(optStr(v.toCalendar) ? { toCalendar: str(v.toCalendar) } : {})
      }
    }
    case 'delete_event':
      return optStr(v.eventId) ? { ...base, op: 'delete_event', eventId: str(v.eventId) } : null
    case 'create_todo':
      return optStr(v.title) ? compact({ ...base, op: 'create_todo' as const, title: str(v.title), subjectId: optStr(v.subjectId), dueOn: optStr(v.dueOn) }) : null
    case 'update_todo': {
      if (!optStr(v.todoId) || !isObj(v.patch)) return null
      const p = v.patch
      return compact({
        ...base,
        op: 'update_todo' as const,
        todoId: str(v.todoId),
        patch: compact({ title: optStr(p.title), subjectId: optStr(p.subjectId), dueOn: p.dueOn === null ? null : optStr(p.dueOn) }),
        done: typeof v.done === 'boolean' ? v.done : undefined
      })
    }
    case 'create_note':
      return optStr(v.text) ? compact({ ...base, op: 'create_note' as const, text: str(v.text), subjectId: optStr(v.subjectId) }) : null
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
    images: Array.isArray(v.images) && v.images.length ? strList(v.images) : undefined,
    error: v.error === true || undefined,
    action: PROBLEM_ACTIONS.find((a) => a === v.action)
    // `pending` is deliberately dropped: nothing is still streaming after a restart.
  })
}

function conversation(v: unknown): Conversation | null {
  if (!isObj(v) || !optStr(v.id)) return null
  const messages = list(v.messages, chatMessage)
  return messages.length ? { id: str(v.id), title: str(v.title).trim() || titleFrom(messages[0]), startedAt: num(v.startedAt, messages[0].at), messages } : null
}

const WIDGET_TYPES = new Set<string>(WIDGET_CATALOG.map((w) => w.type))

function widgetInstance(w: unknown): WidgetInstance | null {
  if (!isObj(w) || !optStr(w.id) || !WIDGET_TYPES.has(str(w.type))) return null
  const type = w.type as WidgetInstance['type']
  const [dw, dh] = WIDGET_SIZES[type]
  const [minW, minH] = WIDGET_MIN[type]
  return compact({
    id: str(w.id),
    type,
    config: isObj(w.config) ? w.config : {},
    w: Math.max(minW, Math.round(range(w.w, 1, GRID_COLUMNS, dw))),
    h: Math.max(minH, Math.round(range(w.h, 1, WIDGET_MAX_ROWS, dh)))
  })
}

function moment(v: unknown): Moment | undefined {
  if (!isObj(v)) return undefined
  const category = optCategory(v.category)
  if (optStr(v.subjectId) && category) return { subjectId: str(v.subjectId), category }
  return optStr(v.calendarId) && str(v.title).trim() ? { calendarId: str(v.calendarId), title: str(v.title) } : undefined
}

function todo(v: unknown): Todo | null {
  if (!isObj(v) || !optStr(v.id) || !str(v.title).trim()) return null
  return compact({ id: str(v.id), title: str(v.title).trim(), createdAt: num(v.createdAt, 0), doneAt: optNum(v.doneAt), eventId: optStr(v.eventId), subjectId: optStr(v.subjectId), dueOn: isDayKey(v.dueOn) ? v.dueOn : undefined, pageId: optStr(v.pageId), waits: moment(v.waits) })
}

function habit(v: unknown): Habit | null {
  if (!isObj(v) || !optStr(v.id) || !str(v.name).trim()) return null
  return { id: str(v.id), name: str(v.name).trim(), days: [...new Set((Array.isArray(v.days) ? v.days : []).filter(isDayKey))].sort() }
}

function note(v: unknown): Note | null {
  if (!isObj(v) || !optStr(v.id) || !str(v.text).trim()) return null
  return compact({ id: str(v.id), text: str(v.text), createdAt: num(v.createdAt, 0), subjectId: optStr(v.subjectId), pinned: v.pinned === true || undefined, showOn: isDayKey(v.showOn) ? v.showOn : undefined, pageId: optStr(v.pageId) })
}

/** Earlier a note was the text inside a widget. It becomes a note like the others, once: its id comes from the widget. */
function takeWidgetNotes(widgets: WidgetInstance[], notes: Note[]): { widgets: WidgetInstance[]; notes: Note[] } {
  const found = widgets.flatMap((w) => (w.type === 'note' && str(w.config.text).trim() ? [{ id: `widget-${w.id}`, text: str(w.config.text), createdAt: 0, pinned: true }] : []))
  return {
    widgets: widgets.map((w) => {
      if (w.type !== 'note' || !('text' in w.config)) return w
      const { text: _, ...config } = w.config
      return { ...w, config }
    }),
    notes: [...notes, ...found.filter((f) => !notes.some((n) => n.id === f.id))]
  }
}

const lectureSlot = (v: unknown): LectureSlot | null =>
  isObj(v) && optStr(v.subjectId) && CATEGORIES.includes(v.category as Category) && [0, 1, 2, 3, 4, 5, 6].includes(v.weekday as number) && /^\d\d:\d\d$/.test(str(v.time))
    ? compact({ subjectId: str(v.subjectId), category: v.category as Category, title: optStr(v.title), kept: v.kept === true || undefined, weekday: v.weekday as number, time: str(v.time) })
    : null

function savedView(v: unknown, calendarIds: Set<string>): SavedView | null {
  if (!isObj(v) || !optStr(v.id)) return null
  const [classes, lectures] = [strList(v.hideClasses), list(v.hideLectures, lectureSlot)]
  return {
    id: str(v.id),
    name: str(v.name, 'View') || 'View',
    calendarIds: Array.isArray(v.calendarIds) ? strList(v.calendarIds).filter((id) => calendarIds.has(id)) : null,
    categories: Array.isArray(v.categories) ? v.categories.filter((c): c is Category => CATEGORIES.includes(c as Category)) : null,
    ...(classes.length && { hideClasses: classes }),
    ...(lectures.length && { hideLectures: lectures })
  }
}

const perProvider = (v: unknown): Record<string, string> => (isObj(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length < 80)) : {})

function look(v: unknown): Look {
  const l = isObj(v) ? v : {}
  return {
    scene: oneOf(l.scene, ['dawn', 'dusk', 'blue', 'night', 'plain'] as const, DEFAULT_LOOK.scene),
    picture: readPictureChoice(l.picture, DEFAULT_LOOK.picture),
    blur: Math.round(range(l.blur, 0, 40, DEFAULT_LOOK.blur)),
    tint: Math.round(range(l.tint, 30, 95, DEFAULT_LOOK.tint)),
    corners: Math.round(range(l.corners, 0, 28, DEFAULT_LOOK.corners))
  }
}

/** The widgets every document started with before the Summit look. Untouched, they give way to the new layout. */
const OLD_DEFAULT_WIDGETS = 'calWeek,agenda,examStatus,lectureProgress,backlog,deadlines,studyLoad,streak,focus'

export function sanitizeDoc(input: unknown, today: string): Doc {
  if (!isObj(input)) throw new Error('Not a Pace data file.')
  const base = defaultDoc(today)
  const hasAnything = ['calendars', 'events', 'settings', 'subjects'].some((k) => k in input)
  if (!hasAnything) throw new Error('Not a Pace data file.')

  const calendars = list(input.calendars, calendar)
  const seen = new Set<string>()
  const uniqueCalendars = calendars.filter((c) => !seen.has(c.id) && seen.add(c.id))
  const calendarIds = new Set(uniqueCalendars.map((c) => c.id))
  const localIds = new Set(uniqueCalendars.filter((c) => c.kind === 'local').map((c) => c.id))
  const s = isObj(input.settings) ? input.settings : {}
  // Saved before the Summit look: its colours, theme and layout belonged to a different design.
  const preSummit = !isObj(s.look)
  const { widgets, notes } = takeWidgetNotes(Array.isArray(input.widgets) ? list(input.widgets, widgetInstance) : base.widgets, list(input.notes, note))
  const r = isObj(input.rules) ? input.rules : {}
  const ui = isObj(input.ui) ? input.ui : {}
  const hhmm = (v: unknown, fallback: string) => (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? v : fallback)
  const leads = isObj(s.reminders) ? s.reminders : {}
  const lead = (k: keyof Doc['settings']['reminders']) => (leads[k] === null ? null : range(leads[k], 0, 7 * 24 * 60, DEFAULT_SETTINGS.reminders[k]!))
  const overlays: Doc['overlays'] = {}
  if (isObj(input.overlays)) {
    for (const [k, v] of Object.entries(input.overlays)) {
      const o = overlay(v)
      if (o) overlays[k] = o
    }
  }
  const dayStartHour = Math.round(range(s.dayStartHour, 0, 23, DEFAULT_SETTINGS.dayStartHour))
  const dayEndHour = Math.round(range(s.dayEndHour, 1, 24, DEFAULT_SETTINGS.dayEndHour))
  const timezone = typeof s.timezone === 'string' && isValidTimeZone(s.timezone) ? s.timezone : DEFAULT_SETTINGS.timezone
  // Earlier versions had one chat without end.
  const conversations = Array.isArray(input.conversations) ? list(input.conversations, conversation) : splitHistory(list(input.chat, chatMessage), timezone)

  // A to-do whose time was made "all day" stood in the calendar as an event with no way back. Without hours it is a to-do on that day.
  let events = list(input.events, (e) => event(e, localIds))
  const bare = new Map(events.filter((e) => e.allDay && e.date && !e.done && !e.notes && !e.location && !e.linkedLectureKeys?.length && (!e.endDate || e.endDate <= addDays(e.date, 1))).map((e) => [e.id, e.date!]))
  const given = new Set<string>()
  const todos = list(input.todos, todo).map((x) => {
    const dueOn = x.eventId && !x.doneAt ? bare.get(x.eventId) : undefined
    if (!dueOn) return x
    given.add(x.eventId!)
    const { eventId: _, ...rest } = x
    return { ...rest, dueOn: x.dueOn ?? dueOn }
  })
  if (given.size) events = events.filter((e) => !given.has(e.id))

  return {
    version: 1,
    calendars: uniqueCalendars.length ? uniqueCalendars : base.calendars,
    events,
    subjects: list(input.subjects, subject),
    overlays,
    widgets: preSummit && widgets.map((w) => w.type).join() === OLD_DEFAULT_WIDGETS ? base.widgets : widgets,
    todos,
    notes,
    habits: list(input.habits, habit),
    views: list(input.views, (v) => savedView(v, calendarIds)),
    settings: compact({
      theme: preSummit ? DEFAULT_SETTINGS.theme : oneOf(s.theme, ['light', 'dark', 'system'] as const, DEFAULT_SETTINGS.theme),
      look: look(s.look),
      accent: !preSummit && isHexColor(s.accent) ? s.accent : DEFAULT_SETTINGS.accent,
      weekStart: s.weekStart === 0 ? 0 : 1,
      dayStartHour: dayStartHour < dayEndHour ? dayStartHour : DEFAULT_SETTINGS.dayStartHour,
      dayEndHour: dayStartHour < dayEndHour ? dayEndHour : DEFAULT_SETTINGS.dayEndHour,
      defaultEventMinutes: range(s.defaultEventMinutes, 5, 720, DEFAULT_SETTINGS.defaultEventMinutes),
      timezone,
      refreshMinutes: range(s.refreshMinutes, 5, 24 * 60, DEFAULT_SETTINGS.refreshMinutes),
      hour12: s.hour12 === true,
      showWeekNumbers: s.showWeekNumbers !== false,
      showWeekends: s.showWeekends !== false,
      dimPast: s.dimPast !== false,
      termStart: isDayKey(s.termStart) ? s.termStart : undefined,
      chatProvider: preSummit ? DEFAULT_SETTINGS.chatProvider : str(s.chatProvider, DEFAULT_SETTINGS.chatProvider),
      shareNotes: s.shareNotes !== false,
      chatModels: perProvider(s.chatModels),
      chatEfforts: perProvider(s.chatEfforts),
      reviewChanges: s.reviewChanges !== false,
      focusMinutes: range(s.focusMinutes, 1, 180, DEFAULT_SETTINGS.focusMinutes),
      breakMinutes: range(s.breakMinutes, 1, 60, DEFAULT_SETTINGS.breakMinutes),
      reminders: { events: lead('events'), handIns: lead('handIns'), exams: lead('exams') },
      keepRunning: s.keepRunning === true,
      autoUpdate: s.autoUpdate !== false,
      capture: isObj(s.capture) && isShortcut(s.capture.keys) ? { on: s.capture.on === true, keys: s.capture.keys } : DEFAULT_CAPTURE
    }),
    rules: {
      earliestStart: hhmm(r.earliestStart, DEFAULT_RULES.earliestStart),
      latestEnd: hhmm(r.latestEnd, DEFAULT_RULES.latestEnd),
      maxStudyHoursPerDay: range(r.maxStudyHoursPerDay, 0, 24, DEFAULT_RULES.maxStudyHoursPerDay),
      daysOff: Array.isArray(r.daysOff) ? r.daysOff.filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6) : DEFAULT_RULES.daysOff,
      // Older files do not say. The holidays are Norwegian, so only assume them there.
      holidaysOff: typeof r.holidaysOff === 'boolean' ? r.holidaysOff : timezone === 'Europe/Oslo',
      breakMinutes: range(r.breakMinutes, 0, 240, DEFAULT_RULES.breakMinutes),
      bufferMinutes: range(r.bufferMinutes, 0, 240, DEFAULT_RULES.bufferMinutes),
      lectureMinutes: range(r.lectureMinutes, 15, 480, DEFAULT_RULES.lectureMinutes),
      custom: str(r.custom)
    },
    instruction: typeof input.instruction === 'string' && input.instruction.trim() ? input.instruction : null,
    proposals: list(input.proposals, proposal),
    conversations,
    focusLog: list(input.focusLog, (f): FocusEntry | null => (isObj(f) && optNum(f.at) !== undefined && optNum(f.minutes) !== undefined ? compact({ at: num(f.at, 0), minutes: num(f.minutes, 0), subjectId: optStr(f.subjectId) }) : null)),
    canvas: canvasChoices(input.canvas),
    canvasRead: strList(input.canvasRead),
    canvasStarred: list(input.canvasStarred, (a) => (isAnnouncement(a) ? a : null)),
    ui: {
      screen: preSummit ? 'dashboard' : oneOf(ui.screen, ['dashboard', 'calendar', 'classes', 'canvas', 'notes'] as const, 'dashboard'),
      viewId: typeof ui.viewId === 'string' && Array.isArray(input.views) && input.views.some((v) => isObj(v) && v.id === ui.viewId) ? ui.viewId : null,
      view: oneOf(ui.view, ['month', 'week', 'day', 'agenda'] as const, 'week'),
      date: isDayKey(ui.date) ? ui.date : today,
      dockOpen: ui.dockOpen === true && !preSummit,
      sidebarOpen: ui.sidebarOpen === true && !preSummit,
      sideClasses: ui.sideClasses !== false,
      conversationId: conversations.find((c) => c.id === ui.conversationId)?.id ?? null,
      canvasOverdue: ui.canvasOverdue === true,
      canvasSeen: ui.canvasSeen === true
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
    cancelled: v.cancelled === true || undefined,
    url: optStr(v.url)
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
  app: 'pace'
  backupVersion: 1
  exportedAt: number
  doc: Doc
  feeds: Feeds
}

export function makeBackup(doc: Doc, feeds: Feeds, now: number): Backup {
  return { app: 'pace', backupVersion: 1, exportedAt: now, doc, feeds }
}

/**
 * What the assistant may do is decided now, not in an old file: a backup from before notes were
 * closed to it, or before suggestions had to be accepted, never opens either again, and neither
 * does one from when it could read Canvas. One that is stricter than today is followed.
 */
export function keepGuards(restored: Doc, now: Pick<Doc, 'settings' | 'canvas'>): Doc {
  const { settings: s, canvas } = restored
  const { shareNotes, reviewChanges } = now.settings
  return { ...restored, canvas: { ...canvas, assistant: canvas.assistant === false ? false : now.canvas.assistant }, settings: { ...s, shareNotes: s.shareNotes && shareNotes, reviewChanges: s.reviewChanges || reviewChanges } }
}

/** Accepts a backup file, or a bare document. Throws with a readable message if it is neither. */
export function readBackup(text: string, today: string): { doc: Doc; feeds: Feeds } {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('This file is not valid JSON, so it cannot be a Pace backup.')
  }
  if (isObj(parsed) && isObj(parsed.doc)) return { doc: sanitizeDoc(parsed.doc, today), feeds: sanitizeFeeds(parsed.feeds) }
  return { doc: sanitizeDoc(parsed, today), feeds: {} }
}
