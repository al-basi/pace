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

export const DEFAULT_LOOK: Look = { scene: 'dawn', picture: 'default', blur: 22, tint: 58, corners: 20 }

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
  chatModels: {},
  chatEfforts: {},
  reviewChanges: true,
  focusMinutes: 25,
  breakMinutes: 5,
  reminders: { events: 10, handIns: 24 * 60, exams: 24 * 60 },
  keepRunning: false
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
  note: [3, 2],
  calDay: [3, 4],
  calWeek: [6, 3],
  calMonth: [3, 3]
}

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
    views: [],
    settings: { ...DEFAULT_SETTINGS, timezone },
    rules: { ...DEFAULT_RULES },
    instruction: null,
    proposals: [],
    conversations: [],
    focusLog: [],
    canvas: { courses: {}, removed: [] },
    canvasRead: [],
    ui: { screen: 'dashboard', view: 'week', viewId: null, date: today, dockOpen: false, sidebarOpen: false, conversationId: null }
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
    description: 'Keep up with lectures week by week. Adds a study plan and deadline calendar, and widgets for progress and the week ahead.',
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
    description: 'Count down and catch up. Adds an exam prep calendar, longer study days, and widgets for exam status, backlog and focus.',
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
    description: 'A quiet setup with today, deadlines and a notepad.',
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

export const WIDGET_CATALOG: { type: WidgetType; name: string; description: string }[] = [
  { type: 'agenda', name: 'Today', description: 'What is left of today, with check-off.' },
  { type: 'nextLecture', name: 'Now', description: 'What is on now, how long is left, and what comes next.' },
  { type: 'countdown', name: 'Countdown', description: 'Days left to an exam or any date you choose.' },
  { type: 'examStatus', name: 'Exam status', description: 'Per exam: days left, lectures left, and whether your pace gets you there.' },
  { type: 'lectureProgress', name: 'Lectures', description: 'Reviewed, held and total lectures per class.' },
  { type: 'backlog', name: 'Catch-up list', description: 'Unreviewed lectures, oldest first. Tick them off here.' },
  { type: 'progress', name: 'Progress bar', description: 'Done versus planned for a calendar or class, this week or today.' },
  { type: 'deadlines', name: 'To hand in', description: 'Hand-ins and exams coming up.' },
  { type: 'studyLoad', name: 'Study time this week', description: 'Planned study hours against the free time you have left.' },
  { type: 'weekLoad', name: 'Hours this week', description: 'Hours per day, split into teaching, study and everything else.' },
  { type: 'heatmap', name: 'Study heatmap', description: 'Study time per day over the last weeks.' },
  { type: 'streak', name: 'Streak', description: 'Days in a row you reviewed or studied something.' },
  { type: 'focus', name: 'Focus', description: 'A pomodoro timer. Finished rounds count as study time.' },
  { type: 'note', name: 'Note', description: 'A sticky note for whatever you need to remember.' },
  { type: 'calDay', name: 'Day', description: 'Today as a compact timeline.' },
  { type: 'calWeek', name: 'This week', description: 'The whole week, compact.' },
  { type: 'calMonth', name: 'Month', description: 'A small month with a dot on busy days.' }
]
