// Shared data model. Everything here is plain JSON so it can be persisted,
// sent over IPC and exported as a backup without conversion.

import type { CanvasAnnouncement } from './canvas'
import type { Glyph } from './class-icon'
import type { ProblemAction } from './chatgpt'
import type { PictureChoice } from './pictures'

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
  /** Filled in by this school from the codes of the classes, instead of from a link. */
  school?: string
  /** The calendar that does its work now. This one is kept as a backup, and hidden it counts for nothing. */
  replacedBy?: ID
  /** Titles the student chose to see or to leave out. The rest is up to `activitiesOf`. */
  shown?: Record<string, boolean>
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
  /** All-day events: nothing is planned on its days. */
  busy?: boolean
  location?: string
  notes?: string
  done?: boolean
  doneAt?: number
  /** null = no class, whatever the text says. Missing = decided by the class rules. */
  subjectId?: ID | null
  category?: Category
  /** Occurrence keys of lectures this study session covers. */
  linkedLectureKeys?: string[]
  /** Events created together by "Repeat" share this id. */
  seriesId?: ID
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
  /** Set when it comes from the school's Canvas, which then decides the title and the due date. */
  canvas?: CanvasSource
}

export interface CanvasSource {
  id: string
  course: string
  url?: string
  points?: number
  /** Missing when the calendar feed is the source: it does not say. */
  submitted?: boolean
}

/** What the user has decided about Canvas. What Canvas itself says is not part of the document. */
export interface CanvasChoices {
  /** Canvas course to class. Missing = not matched yet. */
  courses: Record<string, ID>
  /** Courses the user shows or hides against what Pace would do. Missing = Pace decides. */
  shown: Record<string, 'show' | 'hide'>
  /** Hand-ins the user removed, by their id in Canvas. */
  removed: string[]
  /** Whether the assistant may read announcements and grades. Not chosen: see `assistantReads`. */
  assistant?: boolean
}

/** Something to do, with no time of its own until it is planned. */
/** An event as a student names it, whichever day it falls on: a kind of class, or a title in a calendar. */
export type Moment = { subjectId: ID; category: Category } | { calendarId: ID; title: string }

export interface Todo {
  id: ID
  title: string
  createdAt: number
  /** Set = done. */
  doneAt?: number
  /** The event that sets time aside for it. The event may since have been deleted. */
  eventId?: ID
  subjectId?: ID
  /** The day it has to be done, YYYY-MM-DD. */
  dueOn?: string
  /** The note it goes with. While that note's first line is a heading, it is a page and this is one of its steps. */
  pageId?: ID
  /** The event it waits for. Which day that is gets worked out each time, so a moved event moves it along. */
  waits?: Moment
}

/** Something to remember. */
export interface Note {
  id: ID
  text: string
  createdAt: number
  subjectId?: ID
  pinned?: boolean
  /** The day it comes back to the top, YYYY-MM-DD. It stays there until it is sent away. */
  showOn?: string
  /** The page it was written about. That note is a page while its first line is a heading. */
  pageId?: ID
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

/** `plate` is what stands behind a see-through picture. Without it the picture covers the mark. */
export type ClassIcon = { kind: 'glyph'; name: Glyph } | { kind: 'emoji'; value: string } | { kind: 'picture'; dataUrl: string; plate?: 'light' | 'dark' } | { kind: 'letters' }

export interface Subject {
  id: ID
  code: string
  name: string
  /** What the student calls it. It stands in for the code and the name wherever the class is shown. */
  alias?: string
  color: string
  /** Missing = a symbol suggested by the name. */
  icon?: ClassIcon
  examAt?: number
  totalLectures?: number
  /** How many the student has gone through, for a class with no lectures in the calendar to tick. */
  lecturesDone?: number
  deadlines: Deadline[]
  rule: SubjectRule
  /** Lectures count as reviewed as soon as they have been held. */
  autoAttend?: boolean
  archived?: boolean
  /** Types of this subject's events that are kept out of the calendar (e.g. exercises). */
  hide?: Category[]
}

export interface PlanningRules {
  earliestStart: string // HH:MM
  latestEnd: string // HH:MM
  maxStudyHoursPerDay: number
  /** Weekdays with no studying, 0 = Sunday. */
  daysOff: number[]
  /** No studying on Norwegian public holidays, Christmas Eve and New Year's Eve. */
  holidaysOff: boolean
  breakMinutes: number
  bufferMinutes: number
  lectureMinutes: number
  custom: string
}

export type ViewKind = 'month' | 'week' | 'day' | 'agenda'

/** An hour of the week in a class: the lecture on Thursday 12:15, whatever it is about that week. */
export interface LectureSlot {
  subjectId: ID
  category: Category
  /** Only when several run in that hour, to tell the groups apart. */
  title?: string
  /** A group in that hour that stays, so that its topics do too. */
  kept?: true
  /** Sunday is 0. */
  weekday: number
  /** "12:15" */
  time: string
}

/** A saved filter: which calendars, types of events, classes and lectures to show. */
export interface SavedView {
  id: ID
  name: string
  /** null = follow each calendar's own show/hide switch. */
  calendarIds: ID[] | null
  /** null = every type. */
  categories: Category[] | null
  /** Left out by name, so that a class or a lecture that is new shows. */
  hideClasses?: ID[]
  hideLectures?: LectureSlot[]
}
export type ThemeMode = 'light' | 'dark' | 'system'

/** What the window shows behind the glass. 'plain' is neutral black (or white) with no picture. */
export type Scene = 'dawn' | 'dusk' | 'blue' | 'night' | 'plain'

export interface Look {
  scene: Scene
  /** Which picture the scene colours. */
  picture: PictureChoice
  /** Blur behind the panels, in px. */
  blur: number
  /** How solid the panels are, in percent. */
  tint: number
  /** Corner radius of the panels, in px. */
  corners: number
}

export interface Settings {
  /** Dark or light glass. */
  theme: ThemeMode
  look: Look
  /** The one colour: today, "now" and everything the assistant proposes, #RRGGBB. */
  accent: string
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
  /** Off keeps what the notes say away from the assistant and from other apps. */
  shareNotes: boolean
  /** Model per chat provider id. Empty = the CLI's own default. */
  chatModels: Record<string, string>
  /** Chosen intensity per provider id. Missing = the model's own default. */
  chatEfforts: Record<string, string>
  /** False = what the built-in chat suggests is accepted right away, as one undo step. */
  reviewChanges: boolean
  focusMinutes: number
  breakMinutes: number
  /** Minutes ahead for each kind. null = no reminder. */
  reminders: { events: number | null; handIns: number | null; exams: number | null }
  /** Closing the window leaves the app in the tray, so reminders still arrive. */
  keepRunning: boolean
  /** Looks for a new version by itself and downloads it. */
  autoUpdate: boolean
  /** Writing something down from any program. The keys are kept while it is off. */
  capture: { on: boolean; keys: string }
}

export type Screen = 'dashboard' | 'calendar' | 'classes' | 'canvas' | 'notes'

export interface UiState {
  screen: Screen
  view: ViewKind
  /** Active saved view, or null for "Everything". */
  viewId: ID | null
  date: string // YYYY-MM-DD
  dockOpen: boolean
  /** Beside the calendar. It stays as it was left while other screens are open. */
  sidebarOpen: boolean
  /** Whether the classes in it are folded out. */
  sideClasses: boolean
  /** The conversation in the chat. null = a new one, which starts with the next message. */
  conversationId: ID | null
  /** Whether the overdue hand-ins from Canvas are folded out. */
  canvasOverdue: boolean
  /** Whether announcements already seen are listed, or folded to one line. */
  canvasSeen: boolean
}

/** Something to do often. */
export interface Habit {
  id: ID
  name: string
  /** The days it was done, YYYY-MM-DD, oldest first. */
  days: string[]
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
  | 'calDay'
  | 'calWeek'
  | 'calMonth'
  | 'todo'
  | 'habits'
  | 'weekReview'
  | 'freeTime'
  | 'links'

export interface WidgetInstance {
  id: ID
  type: WidgetType
  config: Record<string, unknown>
  /** Size on the dashboard, in grid columns (of 12) and rows. */
  w?: number
  h?: number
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
  /** Move to this calendar by name; it is created on accept if it does not exist yet. */
  toCalendar?: string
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
export interface CreateTodoChange extends ChangeBase {
  op: 'create_todo'
  title: string
  subjectId?: ID
  /** YYYY-MM-DD */
  dueOn?: string
}
export interface UpdateTodoChange extends ChangeBase {
  op: 'update_todo'
  todoId: ID
  /** `dueOn: null` takes the day away. */
  patch: { title?: string; subjectId?: ID; dueOn?: string | null }
  done?: boolean
}
export interface CreateNoteChange extends ChangeBase {
  op: 'create_note'
  text: string
  subjectId?: ID
}
export type Change = CreateEventChange | UpdateEventChange | DeleteEventChange | CreateCalendarChange | CreateTodoChange | UpdateTodoChange | CreateNoteChange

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
  /** File names of pictures sent with the message. */
  images?: string[]
  pending?: boolean
  error?: boolean
  /** The button under a failed answer. */
  action?: ProblemAction
}

export interface Conversation {
  id: ID
  title: string
  startedAt: number
  messages: ChatMessage[]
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
  todos: Todo[]
  notes: Note[]
  habits: Habit[]
  views: SavedView[]
  settings: Settings
  rules: PlanningRules
  /** Custom planning instruction; null = use the built-in default. */
  instruction: string | null
  proposals: Proposal[]
  conversations: Conversation[]
  focusLog: FocusEntry[]
  canvas: CanvasChoices
  /** Announcements read here. Apart from `canvas`, because undoing something else must not make them unread. */
  canvasRead: string[]
  /** Starred announcements, whole: Canvas stops sending the old ones. */
  canvasStarred: CanvasAnnouncement[]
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
  url?: string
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
  /** The same lecture in other calendars. It stands there once, shows when any of them does, and what is ticked or written goes on all. */
  copies?: { calendarId: ID; key: string; title: string }[]
  eventId?: ID
  /** As the calendar has it: what events are recognised by. */
  title: string
  /** As it is shown, with the alias of the class in it. */
  label: string
  start: number
  end: number
  allDay: boolean
  /** All day, and nothing is planned on its days. */
  busy?: boolean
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
