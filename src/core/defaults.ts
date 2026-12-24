import { FIRST_PICTURE } from './pictures'
import { DEFAULT_CAPTURE } from './shortcut'
import type { Calendar, Doc, Look, PlanningRules, Settings, WidgetInstance, WidgetType } from './types'
import { newId } from './util'

export const DEFAULT_RULES: PlanningRules = {
  earliestStart: '08:00',
  latestEnd: '20:00',
  maxStudyHoursPerDay: 4,
  daysOff: [0],
  holidaysOff: true,
  breakMinutes: 15,
  bufferMinutes: 15,
  lectureMinutes: 90,
  custom: ''
}

export const DEFAULT_LOOK: Look = { scene: 'dawn', picture: FIRST_PICTURE, blur: 22, tint: 58, corners: 20 }

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  look: DEFAULT_LOOK,
  accent: '#FFD79A',
  weekStart: 1,
  dayStartHour: 7,
  dayEndHour: 22,
  defaultEventMinutes: 60,
  timezone: 'Europe/Oslo',
  refreshMinutes: 60,
  hour12: false,
  showWeekNumbers: true,
  showWeekends: true,
  dimPast: true,
  chatProvider: 'chatgpt',
  shareNotes: true,
  chatModels: {},
  chatEfforts: {},
  reviewChanges: true,
  focusMinutes: 25,
  breakMinutes: 5,
  reminders: { events: 10, handIns: 24 * 60, exams: 24 * 60 },
  keepRunning: false,
  autoUpdate: true,
  capture: DEFAULT_CAPTURE
}

/** Home grid: 12 columns, and rows that let six of them fill the window. Sizes are [columns, rows]. */
export const GRID_COLUMNS = 12
export const GRID_ROWS = 6
export const WIDGET_SIZES: Record<WidgetType, [number, number]> = {
  agenda: [3, 4],
  nextLecture: [3, 2],
  countdown: [3, 2],
  examStatus: [3, 3],
  lectureProgress: [3, 3],
  backlog: [3, 3],
  progress: [3, 2],
  deadlines: [3, 3],
  studyLoad: [3, 2],
  weekLoad: [3, 3],
  heatmap: [3, 3],
  streak: [3, 2],
  focus: [3, 3],
  note: [3, 3],
  calDay: [3, 4],
  calWeek: [6, 3],
  calMonth: [3, 3],
  todo: [3, 3],
  habits: [3, 3],
  weekReview: [3, 4],
  freeTime: [3, 3],
  links: [3, 2]
}

/** The smallest a widget can be and still say something. */
export const WIDGET_MIN: Record<WidgetType, [number, number]> = {
  agenda: [2, 1],
  nextLecture: [2, 1],
  countdown: [2, 1],
  examStatus: [2, 1],
  lectureProgress: [2, 1],
  backlog: [2, 1],
  progress: [2, 1],
  deadlines: [2, 1],
  studyLoad: [2, 1],
  weekLoad: [2, 1],
  heatmap: [2, 1],
  streak: [2, 1],
  focus: [2, 1],
  note: [2, 1],
  calDay: [2, 2],
  calWeek: [3, 2],
  calMonth: [2, 2],
  todo: [2, 2],
  habits: [2, 2],
  weekReview: [2, 2],
  freeTime: [2, 1],
  links: [2, 1]
}
export const WIDGET_MAX_ROWS = 8

export const widget = (type: WidgetType, config: Record<string, unknown> = {}): WidgetInstance => ({
  id: newId(),
  type,
  config,
  w: WIDGET_SIZES[type][0],
  h: WIDGET_SIZES[type][1]
})

export function defaultWidgets(): WidgetInstance[] {
  // These seven fill the 12 by 6 grid exactly.
  return (['agenda', 'calWeek', 'focus', 'deadlines', 'weekLoad', 'lectureProgress', 'nextLecture'] as WidgetType[]).map((t) => widget(t))
}

export function defaultDoc(today: string, timezone = DEFAULT_SETTINGS.timezone): Doc {
  const calendars: Calendar[] = [
    { id: newId(), name: 'Personal', color: '#3D6BFF', visible: true, kind: 'local' },
    { id: newId(), name: 'Study plan', color: '#8B5CF6', visible: true, kind: 'local' }
  ]
  return {
    version: 1,
    calendars,
    events: [],
    subjects: [],
    overlays: {},
    widgets: defaultWidgets(),
    todos: [],
    notes: [],
    habits: [],
    views: [],
    settings: { ...DEFAULT_SETTINGS, timezone },
    rules: { ...DEFAULT_RULES },
    instruction: null,
    proposals: [],
    conversations: [],
    focusLog: [],
    canvas: { courses: {}, shown: {}, removed: [] },
    canvasRead: [],
    canvasStarred: [],
    ui: { screen: 'dashboard', view: 'week', viewId: null, date: today, dockOpen: false, sidebarOpen: false, sideClasses: true, conversationId: null, canvasOverdue: false, canvasSeen: false }
  }
}

// ---- Templates --------------------------------------------------------------

export interface Template {
  id: string
  name: string
  description: string
  calendars: { name: string; color: string }[]
  widgets: WidgetType[]
  rules?: Partial<PlanningRules>
}

export const TEMPLATES: Template[] = [
  {
    id: 'semester',
    name: 'Regular semester',
    description: 'The week, the lectures to go through and what to hand in',
    calendars: [
      { name: 'Study plan', color: '#8B5CF6' },
      { name: 'Deadlines', color: '#E5484D' },
      { name: 'Events', color: '#16A37B' }
    ],
    widgets: ['calWeek', 'agenda', 'nextLecture', 'lectureProgress', 'backlog', 'deadlines', 'studyLoad', 'weekLoad', 'streak'],
    rules: { maxStudyHoursPerDay: 4, daysOff: [0] }
  },
  {
    id: 'exam',
    name: 'Exam period',
    description: 'Longer study days, a countdown and what is left to learn',
    calendars: [
      { name: 'Exam prep', color: '#F97316' },
      { name: 'Study plan', color: '#8B5CF6' }
    ],
    widgets: ['examStatus', 'countdown', 'backlog', 'calDay', 'lectureProgress', 'focus', 'heatmap', 'streak', 'agenda'],
    rules: { maxStudyHoursPerDay: 7, daysOff: [], latestEnd: '21:00' }
  },
  {
    id: 'minimal',
    name: 'Just a calendar',
    description: 'The month, today, hand-ins and notes',
    calendars: [{ name: 'Personal', color: '#3D6BFF' }],
    widgets: ['calMonth', 'agenda', 'deadlines', 'note']
  }
]

export function applyTemplate(doc: Doc, templateId: string): Doc {
  const t = TEMPLATES.find((x) => x.id === templateId)
  if (!t) return doc
  const calendars = [...doc.calendars]
  for (const c of t.calendars) {
    if (!calendars.some((x) => x.name.toLowerCase() === c.name.toLowerCase())) {
      calendars.push({ id: newId(), name: c.name, color: c.color, visible: true, kind: 'local' })
    }
  }
  return { ...doc, calendars, widgets: t.widgets.map((type) => widget(type)), rules: { ...doc.rules, ...t.rules } }
}

export type WidgetGroup = 'day' | 'calendar' | 'classes' | 'study'
/** `many` = more than one of them makes sense, because each is set up on its own. */
export const WIDGET_CATALOG: { type: WidgetType; group: WidgetGroup; name: string; description: string; many?: true }[] = [
  { type: 'agenda', group: 'day', name: 'Today', description: 'What is left of today, and tomorrow' },
  { type: 'nextLecture', group: 'day', name: 'Now', description: 'What is on, and what comes next' },
  { type: 'todo', group: 'day', name: 'To do', description: 'Write it down, tick it off, find time for it' },
  { type: 'habits', group: 'day', name: 'Habits', description: 'Small things to do often, day by day' },
  { type: 'freeTime', group: 'day', name: 'Free time', description: 'The gaps today and the days after' },
  { type: 'links', group: 'day', name: 'Links', description: 'Pages you open every day', many: true },
  { type: 'note', group: 'day', name: 'Notes', description: 'The latest ones, from everything or one class', many: true },
  { type: 'calWeek', group: 'calendar', name: 'This week', description: 'The whole week, small' },
  { type: 'calDay', group: 'calendar', name: 'Day', description: 'Today, hour by hour' },
  { type: 'calMonth', group: 'calendar', name: 'Month', description: 'A dot on busy days' },
  { type: 'deadlines', group: 'classes', name: 'To hand in', description: 'Hand-ins and exams coming up' },
  { type: 'lectureProgress', group: 'classes', name: 'Lectures', description: 'Reviewed, held and total per class' },
  { type: 'backlog', group: 'classes', name: 'Catch-up list', description: 'Unreviewed lectures, oldest first' },
  { type: 'examStatus', group: 'classes', name: 'Exam status', description: 'Whether your pace gets you there' },
  { type: 'countdown', group: 'classes', name: 'Countdown', description: 'Days left to an exam or any date', many: true },
  { type: 'focus', group: 'study', name: 'Focus', description: 'A timer that counts as study time' },
  { type: 'weekReview', group: 'study', name: 'Week review', description: 'What got done, what is left and what is coming' },
  { type: 'weekLoad', group: 'study', name: 'Hours this week', description: 'Teaching, study and the rest, per day' },
  { type: 'studyLoad', group: 'study', name: 'Study time', description: 'Planned and done against free time' },
  { type: 'heatmap', group: 'study', name: 'Study heatmap', description: 'Study time per day, week by week' },
  { type: 'streak', group: 'study', name: 'Streak', description: 'Days in a row you got something done' },
  { type: 'progress', group: 'study', name: 'Progress', description: 'Done of planned, for a calendar or class', many: true }
]
