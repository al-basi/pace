// Shared data model. Everything here is plain JSON so it can be persisted,
// sent over IPC and exported as a backup without conversion.

export type ID = string

export type CalendarKind = 'local' | 'subscribed'

export interface Calendar {
  id: ID
  name: string
  color: string
  visible: boolean
  kind: CalendarKind
  /** Subscribed calendars only. Empty for calendars imported from a file. */
  url?: string
  lastFetched?: number
  lastError?: string
}

export type Category = 'lecture' | 'exercise' | 'lab' | 'seminar' | 'exam' | 'study' | 'other'

export interface LocalEvent {
  id: ID
  calendarId: ID
  title: string
  /** UTC milliseconds. For all-day events these are ignored in favour of date/endDate. */
  start: number
  end: number
  allDay?: boolean
  /** All-day events: first day, YYYY-MM-DD. */
  date?: string
  /** All-day events: day after the last day (exclusive), YYYY-MM-DD. */
  endDate?: string
  location?: string
  notes?: string
  done?: boolean
  doneAt?: number
  subjectId?: ID
  category?: Category
  /** Occurrence keys of lectures this study session covers. */
  linkedLectureKeys?: string[]
}

/** Local additions to a read-only subscribed event, keyed by `uid::recurrenceId`. */
export interface Overlay {
  done?: boolean
  doneAt?: number
  note?: string
  /** `null` means "explicitly no subject", undefined means "use the rules". */
  subjectId?: ID | null
  category?: Category
}

export interface Deadline {
  id: ID
  title: string
  dueAt: number
  done?: boolean
}

export interface SubjectRule {
  /** Limit matching to these calendars. Empty = any calendar. */
  calendarIds: ID[]
  /** Event belongs to the subject if its text contains any of these. */
  match: string[]
  /** Words that mark an event as a lecture. Empty = built-in defaults. */
  lectureWords: string[]
  /** Words that mean "not a lecture" even if a lecture word matches. */
  excludeWords: string[]
  /** Count events with no recognisable type as lectures. */
  countUnlabeled: boolean
}

export interface Subject {
  id: ID
  code: string
  name: string
  color: string
  emoji?: string
  examAt?: number
  totalLectures?: number
  deadlines: Deadline[]
  rule: SubjectRule
  /** Lectures count as reviewed as soon as they have been held. */
  autoAttend?: boolean
  archived?: boolean
}

export interface PlanningRules {
  earliestStart: string // HH:MM
  latestEnd: string // HH:MM
  maxStudyHoursPerDay: number
  /** Weekdays with no studying, 0 = Sunday. */
  daysOff: number[]
  breakMinutes: number
  bufferMinutes: number
  lectureMinutes: number
  custom: string
}

export type ViewKind = 'month' | 'week' | 'day' | 'agenda'
export type ThemeMode = 'light' | 'dark' | 'system'

export interface Settings {
  theme: ThemeMode
  /** Named token set, see renderer/styles/themes.css */
  palette: string
  weekStart: 0 | 1
  dayStartHour: number
  dayEndHour: number
  defaultEventMinutes: number
  timezone: string
  refreshMinutes: number
  hour12: boolean
  showWeekNumbers: boolean
  showWeekends: boolean
  dimPast: boolean
  /** YYYY-MM-DD. Lectures before this date are ignored in progress. */
  termStart?: string
  chatProvider: string
  focusMinutes: number
  breakMinutes: number
}

export interface UiState {
  view: ViewKind
  date: string // YYYY-MM-DD
  /** Which tab the left panel shows. */
  dockTab: 'widgets' | 'calendars'
  dockOpen: boolean
  sidebarOpen: boolean
}

export type WidgetType =
  | 'countdown'
  | 'lectureProgress'
  | 'progress'
  | 'agenda'
  | 'deadlines'
  | 'studyLoad'
  | 'heatmap'
  | 'streak'
  | 'nextLecture'
  | 'examStatus'
  | 'focus'
  | 'note'
  | 'weekLoad'
  | 'backlog'

export interface WidgetInstance {
  id: ID
  type: WidgetType
  config: Record<string, unknown>
}

export type ChangeStatus = 'pending' | 'accepted' | 'rejected'

interface ChangeBase {
  id: ID
  status: ChangeStatus
}
export interface CreateEventChange extends ChangeBase {
  op: 'create_event'
  /** Calendar id, or the name of a local calendar (possibly created in the same proposal). */
  calendar: string
  title: string
  start: number
  end: number
  subjectId?: ID
  category?: Category
  notes?: string
  location?: string
  linkedLectureKeys?: string[]
}
export interface UpdateEventChange extends ChangeBase {
  op: 'update_event'
  eventId: ID
  patch: Partial<Pick<LocalEvent, 'title' | 'start' | 'end' | 'notes' | 'location' | 'subjectId' | 'calendarId'>>
}
export interface DeleteEventChange extends ChangeBase {
  op: 'delete_event'
  eventId: ID
}
export interface CreateCalendarChange extends ChangeBase {
  op: 'create_calendar'
  name: string
  color?: string
}
export type Change = CreateEventChange | UpdateEventChange | DeleteEventChange | CreateCalendarChange

export type ProposalStatus = 'pending' | 'accepted' | 'partial' | 'rejected' | 'undone'

export interface Proposal {
  id: ID
  createdAt: number
  source: string // 'mcp' | 'chat:claude' | 'chat:codex' | 'autoplan'
  rationale: string
  changes: Change[]
  status: ProposalStatus
  resolvedAt?: number
}

export interface ChatMessage {
  id: ID
  role: 'user' | 'assistant' | 'system'
  text: string
  at: number
  provider?: string
  /** Names of calendar tools the assistant used while answering. */
  tools?: string[]
  proposalId?: ID
  pending?: boolean
  error?: boolean
}

export interface FocusEntry {
  at: number
  minutes: number
  subjectId?: ID
}

export interface Doc {
  version: 1
  calendars: Calendar[]
  events: LocalEvent[]
  subjects: Subject[]
  overlays: Record<string, Overlay>
  widgets: WidgetInstance[]
  settings: Settings
  rules: PlanningRules
  /** Custom planning instruction; null = use the built-in default. */
  instruction: string | null
  proposals: Proposal[]
  chat: ChatMessage[]
  focusLog: FocusEntry[]
  ui: UiState
}

// ---- iCalendar feed model -------------------------------------------------

export interface IcalTime {
  y: number
  m: number
  d: number
  h: number
  mi: number
  s: number
  /** DATE value (all-day). */
  isDate: boolean
  /** IANA zone, 'UTC', or null for floating time. */
  tz: string | null
}

export interface FeedEvent {
  uid: string
  summary: string
  description?: string
  location?: string
  start: IcalTime
  end?: IcalTime
  durationMs?: number
  rrule?: string
  exdates?: IcalTime[]
  rdates?: IcalTime[]
  recurrenceId?: IcalTime
  cancelled?: boolean
}

export interface FeedData {
  name?: string
  timezone?: string
  events: FeedEvent[]
  fetchedAt: number
}

export type Feeds = Record<ID, FeedData>

/** One thing on the calendar on one day/time, from any source, ready to render. */
export interface Occurrence {
  /** `l:<eventId>` for local events, `f:<uid>::<recurrenceId>` for subscribed. */
  key: string
  source: 'local' | 'feed'
  calendarId: ID
  eventId?: ID
  title: string
  start: number
  end: number
  allDay: boolean
  location?: string
  notes?: string
  description?: string
  done: boolean
  doneAt?: number
  subjectId?: ID
  category: Category
  linkedLectureKeys?: string[]
  color: string
}
