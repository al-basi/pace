// Every change to the document is one of these actions. The reducer is pure,
// which makes undo a matter of keeping the previous document around.

import type { CanvasAnnouncement } from './canvas'
import type { ClassToAdd } from './canvas-classes'
import type { Calendar, ChatMessage, Conversation, Deadline, Doc, FocusEntry, Habit, LocalEvent, Note, Overlay, PlanningRules, Proposal, SavedView, Settings, Subject, Todo, UiState, WidgetInstance } from './types'
import { addMessage, isAnswering } from './conversations'
import { applyTemplate, defaultWidgets } from './defaults'
import { setDone, setOverlay, setTodoDone } from './done'
import { tickLine } from './notes'
import { localEventTimes } from './occurrences'
import { carryName } from './pages'
import { resolveProposal } from './proposals'
import type { TakeOver } from './take-over'
import { newId } from './util'

export type Action =
  /** `instead`: the calendars it does the work of. They are hidden and kept, and what was written on their events comes along. */
  | { type: 'calendar/add'; calendar: Calendar; instead?: TakeOver }
  | { type: 'calendar/update'; id: string; patch: Partial<Calendar> }
  /** `back` is what to put on the calendars it stood in for, which are shown again. */
  | { type: 'calendar/remove'; id: string; back?: TakeOver }
  | { type: 'event/add'; event: LocalEvent }
  | { type: 'event/update'; id: string; patch: Partial<LocalEvent> }
  | { type: 'event/remove'; id: string }
  /**
   * The hours are given up, and it is something to do on that day. A to-do that had set the time aside
   * is that to-do again; any other event becomes a new one, `todoId`. What was written in the event is
   * kept as the note `noteId`.
   */
  | { type: 'event/toTodo'; id: string; dueOn: string; todoId: string; noteId: string; subjectId?: string; at: number }
  /** `series` also tags an existing event, so a repeat and its original belong together. */
  | { type: 'event/addMany'; events: LocalEvent[]; series?: { eventId: string; seriesId: string } }
  /** Removes the events of a repeat series; with `from`, only that event and those after it. */
  | { type: 'event/removeSeries'; seriesId: string; from?: string }
  | { type: 'done/set'; key: string; also?: string[]; done: boolean; at: number }
  | { type: 'overlay/set'; key: string; also?: string[]; patch: Partial<Overlay> }
  | { type: 'subject/add'; subject: Subject }
  | { type: 'subject/update'; id: string; patch: Partial<Omit<Subject, 'id' | 'deadlines'>> }
  | { type: 'subject/remove'; id: string }
  | { type: 'subject/move'; id: string; to: number }
  | { type: 'deadline/add'; subjectId: string; deadline: Deadline }
  | { type: 'deadline/update'; subjectId: string; id: string; patch: Partial<Omit<Deadline, 'id'>> }
  | { type: 'deadline/remove'; subjectId: string; id: string }
  /** Without `to` it goes last. */
  | { type: 'widget/add'; widget: WidgetInstance; to?: number }
  | { type: 'widget/update'; id: string; config: Record<string, unknown> }
  | { type: 'widget/remove'; id: string }
  | { type: 'widget/move'; id: string; to: number }
  | { type: 'widget/reset' }
  | { type: 'widget/layout'; id: string; patch: { w?: number; h?: number } }
  | { type: 'todo/add'; todo: Todo }
  | { type: 'todo/update'; id: string; patch: Partial<Pick<Todo, 'title' | 'subjectId' | 'dueOn' | 'pageId' | 'waits'>> }
  /** Gives open to-dos a new day, all in one undo step. */
  | { type: 'todo/moveMany'; ids: string[]; dueOn: string }
  | { type: 'todo/done'; id: string; also?: string[]; done: boolean; at: number }
  | { type: 'todo/remove'; id: string }
  /** Sets time aside: adds the event and ties the two together. */
  | { type: 'todo/plan'; id: string; event: LocalEvent }
  | { type: 'note/add'; note: Note }
  // `sitting` names one stretch at an open note. Everything written in it is one step back.
  // `renamedFrom` is the name a page had before this text: the links that point at it come
  // with it, in this one step. It is sent once the name is finished, never on a letter.
  | { type: 'note/update'; id: string; patch: Partial<Pick<Note, 'text' | 'subjectId' | 'pinned' | 'showOn' | 'pageId'>>; sitting?: string; renamedFrom?: string }
  | { type: 'habit/add'; habit: Habit }
  | { type: 'habit/update'; id: string; name: string }
  | { type: 'habit/day'; id: string; day: string; done: boolean }
  | { type: 'habit/remove'; id: string }
  | { type: 'note/tick'; id: string; line: number; ticked: boolean }
  | { type: 'note/remove'; id: string }
  /** The note becomes a to-do, and its place among the notes is gone. */
  | { type: 'note/toTodo'; id: string; todo: Todo }
  | { type: 'view/add'; view: SavedView }
  | { type: 'view/update'; id: string; patch: Partial<SavedView> }
  /** The same from its dialog, as a step to undo. A calendar shown or hidden in it is one click to take back. */
  | { type: 'view/edit'; id: string; patch: Partial<SavedView> }
  | { type: 'view/remove'; id: string }
  | { type: 'settings/update'; patch: Partial<Settings> }
  | { type: 'rules/update'; patch: Partial<PlanningRules> }
  | { type: 'instruction/set'; text: string | null }
  | { type: 'ui/update'; patch: Partial<UiState> }
  | { type: 'proposal/add'; proposal: Proposal }
  | { type: 'proposal/editChange'; proposalId: string; changeId: string; start: number; end: number }
  | { type: 'proposal/resolve'; proposalId: string; accept: string[]; reject: string[]; at: number }
  | { type: 'proposal/clearHistory' }
  /** Starts the conversation if the id is new, and shows it. */
  | { type: 'chat/add'; conversationId: string; message: ChatMessage }
  | { type: 'chat/patch'; id: string; patch: Partial<ChatMessage> }
  /** null = a clean page. */
  | { type: 'chat/open'; conversationId: string | null }
  | { type: 'chat/rename'; conversationId: string; title: string }
  | { type: 'chat/remove'; conversationId: string }
  | { type: 'chat/restore'; conversation: Conversation }
  | { type: 'focus/log'; entry: FocusEntry }
  | { type: 'template/apply'; id: string }
  /** null = ignore the course. `create` adds the class first, so both are one undo step. */
  | { type: 'canvas/match'; course: string; classId: string; create?: Subject }
  /** Classes made from courses, or brought back for them. All of them are one undo step. */
  | { type: 'canvas/addClasses'; classes: ClassToAdd[] }
  /** null = Pace decides again. `on` is what the user sees happen. */
  | { type: 'canvas/show'; course: string; choice: 'show' | 'hide' | null; on: boolean }
  | { type: 'canvas/read'; ids: string[] }
  | { type: 'canvas/star'; announcement: CanvasAnnouncement; on: boolean }
  | { type: 'canvas/bringBack' }
  | { type: 'canvas/assistant'; on: boolean }
  /** Takes every hand-in from Canvas out of the classes. */
  | { type: 'canvas/clear' }
  /** Another school: ids mean something else there. What came from the old one stays as the user's own. */
  | { type: 'canvas/newSchool' }

/** A study session goes with the same lecture when that has a new key. */
/** What waits for the next event of a calendar waits in the one that takes its place. */
const waitIn = (todos: Todo[], from: string[], to: string, titles: Record<string, string> = {}): Todo[] =>
  todos.map((t) => (t.waits && 'calendarId' in t.waits && from.includes(t.waits.calendarId) ? { ...t, waits: { calendarId: to, title: titles[t.waits.title] ?? t.waits.title } } : t))

const relink = (e: LocalEvent, keys: Record<string, string>): LocalEvent => (e.linkedLectureKeys?.some((k) => keys[k]) ? { ...e, linkedLectureKeys: e.linkedLectureKeys.map((k) => keys[k] ?? k) } : e)

/** Label shown in the "Undo" toast, or null when the action is not undoable. */
export function undoLabel(a: Action): string | null {
  switch (a.type) {
    case 'calendar/add': return 'Calendar added'
    case 'calendar/update': return 'shown' in a.patch ? 'Timetable changed' : 'visible' in a.patch && Object.keys(a.patch).length === 1 ? null : 'Calendar changed'
    case 'calendar/remove': return 'Calendar removed'
    case 'event/add': return 'Event added'
    case 'event/update': return 'Event changed'
    case 'event/remove': return 'Event deleted'
    case 'event/toTodo': return 'Made into a to-do'
    case 'event/addMany': return a.events.length === 1 ? 'Event added' : 'Events added'
    case 'event/removeSeries': return 'Repeating events deleted'
    case 'view/edit': return 'View changed'
    case 'view/remove': return 'View deleted'
    case 'done/set': return a.done ? 'Marked as done' : 'Marked as not done'
    case 'overlay/set': return 'Event changed'
    case 'subject/add': return 'Class added'
    case 'subject/update': return 'Class changed'
    case 'subject/remove': return 'Class deleted'
    case 'subject/move': return 'Classes reordered'
    case 'deadline/add': return 'Hand-in added'
    case 'deadline/update': return !('done' in a.patch) ? 'Hand-in changed' : a.patch.done ? 'Marked as handed in' : 'Marked as not handed in'
    case 'deadline/remove': return 'Hand-in removed'
    case 'widget/add': return 'Widget added'
    case 'widget/update': return 'Widget changed'
    case 'widget/move': return 'Widget moved'
    case 'widget/layout': return 'Widget resized'
    case 'chat/remove': return 'Conversation deleted'
    case 'widget/remove': return 'Widget removed'
    case 'widget/reset': return 'Layout reset'
    case 'todo/add': return 'To-do added'
    case 'todo/update': return 'To-do changed'
    case 'todo/moveMany': return a.ids.length === 1 ? 'To-do moved' : 'To-dos moved'
    case 'todo/done': return a.done ? 'Marked as done' : 'Marked as not done'
    case 'todo/remove': return 'To-do removed'
    case 'todo/plan': return 'To-do planned'
    case 'note/add': return 'Note saved'
    case 'note/update': return 'Note changed'
    case 'habit/add': return 'Habit added'
    case 'habit/update': return 'Habit changed'
    case 'habit/day': return a.done ? 'Marked as done' : 'Marked as not done'
    case 'habit/remove': return 'Habit removed'
    case 'note/tick': return a.ticked ? 'Marked as done' : 'Marked as not done'
    case 'note/remove': return 'Note deleted'
    case 'note/toTodo': return 'Note made into a to-do'
    case 'proposal/resolve': return a.accept.length ? 'Proposal applied' : 'Proposal rejected'
    case 'template/apply': return 'Template applied'
    case 'rules/update': return 'Planning rules changed'
    case 'instruction/set': return 'Instruction changed'
    case 'canvas/match': return 'Course matched'
    case 'canvas/addClasses': return a.classes.length > 1 ? 'Classes added' : a.classes[0]?.create ? 'Class added' : 'Class brought back'
    case 'canvas/show': return a.on ? 'Course shown' : 'Course hidden'
    case 'canvas/bringBack': return 'Hand-ins brought back'
    case 'canvas/clear': return 'Canvas hand-ins removed'
    default: return null
  }
}

function toTodo(doc: Doc, a: Extract<Action, { type: 'event/toTodo' }>): Doc {
  const e = doc.events.find((x) => x.id === a.id)
  // A to-do has no place for the lectures a study session covers.
  if (!e || e.linkedLectureKeys?.length) return doc
  const own = doc.todos.find((t) => t.eventId === e.id)
  const words = [e.location, e.notes].filter(Boolean).join('\n')
  const about = own ? own.subjectId : a.subjectId
  const note: Note[] = words ? [{ id: a.noteId, text: `${e.title}\n${words}`, createdAt: a.at, ...(about ? { subjectId: about } : {}), ...(own?.pageId ? { pageId: own.pageId } : {}) }] : []
  const { eventId: _, ...todo }: Todo = own ?? { id: a.todoId, title: e.title, createdAt: a.at, ...(e.done ? { doneAt: e.doneAt ?? a.at } : {}), ...(about ? { subjectId: about } : {}) }
  const next: Todo = { ...todo, dueOn: a.dueOn, ...(note.length && !todo.pageId ? { pageId: a.noteId } : {}) }
  return { ...doc, events: doc.events.filter((x) => x !== e), todos: own ? doc.todos.map((t) => (t === own ? next : t)) : [...doc.todos, next], notes: [...doc.notes, ...note] }
}

function move<T extends { id: string }>(list: T[], id: string, to: number): T[] {
  const from = list.findIndex((x) => x.id === id)
  if (from < 0) return list
  const copy = [...list]
  const [item] = copy.splice(from, 1)
  copy.splice(Math.max(0, Math.min(copy.length, to)), 0, item)
  return copy
}

/** Changes one class's hand-ins and keeps them in the order they are due. `change` returns null for "nothing to do". */
function setDeadlines(doc: Doc, subjectId: string, change: (list: Deadline[]) => Deadline[] | null): Doc {
  const subject = doc.subjects.find((s) => s.id === subjectId)
  const deadlines = subject && change(subject.deadlines)?.sort((a, b) => a.dueAt - b.dueAt)
  return deadlines ? { ...doc, subjects: doc.subjects.map((s) => (s === subject ? { ...s, deadlines } : s)) } : doc
}

/** Three years of a daily habit. */
const HABIT_DAYS = 1100

export function reduce(doc: Doc, a: Action): Doc {
  switch (a.type) {
    case 'calendar/add': {
      if (!a.instead) return { ...doc, calendars: [...doc.calendars, a.calendar] }
      const { calendars, partly, overlays, keys } = a.instead
      const withNew = (ids: string[]) => (ids.some((id) => calendars.includes(id) || partly.includes(id)) ? [...ids, a.calendar.id] : ids)
      return {
        ...doc,
        calendars: [...doc.calendars.map((c) => (calendars.includes(c.id) ? { ...c, visible: false, replacedBy: a.calendar.id } : c)), a.calendar],
        events: doc.events.map((e) => relink(e, keys)),
        overlays: { ...overlays, ...doc.overlays },
        todos: waitIn(doc.todos, calendars, a.calendar.id, a.instead.titles),
        views: doc.views.map((v) => (v.calendarIds ? { ...v, calendarIds: withNew(v.calendarIds).filter((id) => !calendars.includes(id)) } : v)),
        subjects: doc.subjects.map((s) => ({ ...s, rule: { ...s.rule, calendarIds: withNew(s.rule.calendarIds) } }))
      }
    }
    case 'calendar/update':
      return { ...doc, calendars: doc.calendars.map((c) => (c.id === a.id ? { ...c, ...a.patch, id: c.id, kind: c.kind } : c)) }
    case 'calendar/remove': {
      const again = doc.calendars.filter((c) => c.replacedBy === a.id).map((c) => c.id)
      return {
        ...doc,
        calendars: doc.calendars.filter((c) => c.id !== a.id).map((c) => (again.includes(c.id) ? { ...c, visible: true, replacedBy: undefined } : c)),
        events: doc.events.filter((e) => e.calendarId !== a.id).map((e) => relink(e, a.back?.keys ?? {})),
        // Nothing on it means that what was there is gone.
        overlays: Object.entries(a.back?.overlays ?? {}).reduce((o, [key, v]) => { const { [key]: _, ...rest } = o; return Object.keys(v).length ? { ...rest, [key]: v } : rest }, doc.overlays),
        todos: again.length ? waitIn(doc.todos, [a.id], again[0], a.back?.titles) : doc.todos,
        views: doc.views.map((v) => (v.calendarIds?.includes(a.id) ? { ...v, calendarIds: [...new Set([...v.calendarIds.filter((c) => c !== a.id), ...again])] } : v)),
        subjects: doc.subjects.map((s) => (s.rule.calendarIds.includes(a.id) ? { ...s, rule: { ...s.rule, calendarIds: s.rule.calendarIds.filter((c) => c !== a.id) } } : s))
      }
    }
    case 'event/add': {
      const cal = doc.calendars.find((c) => c.id === a.event.calendarId)
      if (!cal || cal.kind !== 'local') return doc
      return { ...doc, events: [...doc.events, a.event] }
    }
    case 'event/update': {
      if (a.patch.calendarId) {
        const cal = doc.calendars.find((c) => c.id === a.patch.calendarId)
        if (!cal || cal.kind !== 'local') return doc
      }
      const was = doc.events.find((e) => e.id === a.id)
      if (!was) return doc
      const { title, subjectId } = a.patch
      // A to-do and its time are one thing to the student, so they have one name and one class. Time that was used is history.
      const same = was.done ? {} : { ...(title ? { title } : {}), ...(subjectId !== undefined ? { subjectId: subjectId ?? undefined } : {}) }
      return {
        ...doc,
        events: doc.events.map((e) => (e.id === a.id ? { ...e, ...a.patch, id: e.id } : e)),
        todos: Object.keys(same).length ? doc.todos.map((t) => (t.eventId === a.id ? { ...t, ...same } : t)) : doc.todos
      }
    }
    case 'event/remove':
      return { ...doc, events: doc.events.filter((e) => e.id !== a.id) }
    case 'event/toTodo':
      return toTodo(doc, a)
    case 'event/addMany': {
      const local = new Set(doc.calendars.filter((c) => c.kind === 'local').map((c) => c.id))
      const events = a.events.filter((e) => local.has(e.calendarId))
      if (!events.length) return doc
      const tagged = a.series ? doc.events.map((e) => (e.id === a.series!.eventId ? { ...e, seriesId: a.series!.seriesId } : e)) : doc.events
      return { ...doc, events: [...tagged, ...events] }
    }
    case 'event/removeSeries': {
      const from = doc.events.find((e) => e.id === a.from)
      if (a.from !== undefined && !from) return doc
      const tz = doc.settings.timezone
      return { ...doc, events: doc.events.filter((e) => e.seriesId !== a.seriesId || (from && localEventTimes(e, tz).start < localEventTimes(from, tz).start)) }
    }
    case 'done/set':
      return [a.key, ...(a.also ?? [])].reduce((d, key) => setDone(d, key, a.done, a.at, true), doc)
    case 'overlay/set':
      return { ...doc, overlays: [a.key, ...(a.also ?? [])].reduce((o, key) => setOverlay(o, key, a.patch), doc.overlays) }
    case 'subject/add':
      return { ...doc, subjects: [...doc.subjects, a.subject] }
    case 'subject/update':
      // A field that closes with its class has nothing left to change, and must not become a step to undo.
      const now = doc.subjects.find((s) => s.id === a.id)
      if (!now || (Object.keys(a.patch) as (keyof typeof a.patch)[]).every((k) => now[k] === a.patch[k])) return doc
      return { ...doc, subjects: doc.subjects.map((s) => (s.id === a.id ? { ...s, ...a.patch, id: s.id } : s)) }
    case 'subject/remove': {
      const overlays = { ...doc.overlays }
      for (const [k, v] of Object.entries(overlays)) {
        if (v.subjectId === a.id) overlays[k] = { ...v, subjectId: undefined }
      }
      return {
        ...doc,
        subjects: doc.subjects.filter((s) => s.id !== a.id),
        events: doc.events.map((e) => (e.subjectId === a.id ? { ...e, subjectId: undefined } : e)),
        todos: doc.todos.map((t) => (t.subjectId === a.id ? { ...t, subjectId: undefined } : t)),
        notes: doc.notes.map((n) => (n.subjectId === a.id ? { ...n, subjectId: undefined } : n)),
        views: doc.views.map((v) => ({ ...v, hideClasses: v.hideClasses?.filter((id) => id !== a.id), hideLectures: v.hideLectures?.filter((l) => l.subjectId !== a.id) })),
        overlays
      }
    }
    case 'subject/move':
      return { ...doc, subjects: move(doc.subjects, a.id, a.to) }
    case 'deadline/add':
      return setDeadlines(doc, a.subjectId, (list) => (list.some((d) => d.id === a.deadline.id) ? null : [...list, a.deadline]))
    case 'deadline/update':
      return setDeadlines(doc, a.subjectId, (list) => (list.some((d) => d.id === a.id) ? list.map((d) => (d.id === a.id ? { ...d, ...a.patch, id: d.id } : d)) : null))
    case 'deadline/remove': {
      const gone = doc.subjects.find((s) => s.id === a.subjectId)?.deadlines.find((d) => d.id === a.id)
      if (!gone) return doc
      const next = setDeadlines(doc, a.subjectId, (list) => list.filter((d) => d !== gone))
      // Canvas still has it, and would put it back at the next refresh.
      return gone.canvas ? { ...next, canvas: { ...next.canvas, removed: [...next.canvas.removed, gone.canvas.id] } } : next
    }
    case 'widget/add':
      return { ...doc, widgets: a.to === undefined ? [...doc.widgets, a.widget] : [...doc.widgets.slice(0, a.to), a.widget, ...doc.widgets.slice(a.to)] }
    case 'widget/update':
      return { ...doc, widgets: doc.widgets.map((w) => (w.id === a.id ? { ...w, config: { ...w.config, ...a.config } } : w)) }
    case 'widget/remove':
      return { ...doc, widgets: doc.widgets.filter((w) => w.id !== a.id) }
    case 'widget/move':
      return { ...doc, widgets: move(doc.widgets, a.id, a.to) }
    case 'widget/reset':
      // A widget that is in both layouts stays the same widget, so it moves into place.
      return { ...doc, widgets: defaultWidgets().map((w) => ({ ...w, id: doc.widgets.find((x) => x.type === w.type)?.id ?? w.id })) }
    case 'widget/layout':
      return { ...doc, widgets: doc.widgets.map((w) => (w.id === a.id ? { ...w, ...a.patch } : w)) }
    case 'todo/add':
      return { ...doc, todos: [...doc.todos, a.todo] }
    case 'todo/update': {
      const title = a.patch.title?.trim()
      if (title === '' || !doc.todos.some((t) => t.id === a.id)) return doc
      const eventId = doc.todos.find((t) => t.id === a.id)!.eventId
      const same = { ...(title ? { title } : {}), ...('subjectId' in a.patch ? { subjectId: a.patch.subjectId ?? null } : {}) }
      return {
        ...doc,
        todos: doc.todos.map((t) => (t.id === a.id ? { ...t, ...a.patch, ...(title ? { title } : {}) } : t)),
        events: eventId && Object.keys(same).length ? doc.events.map((e) => (e.id === eventId && !e.done ? { ...e, ...same } : e)) : doc.events
      }
    }
    case 'todo/moveMany': {
      const moves = (t: Todo) => !t.doneAt && t.dueOn !== a.dueOn && a.ids.includes(t.id)
      return doc.todos.some(moves) ? { ...doc, todos: doc.todos.map((t) => (moves(t) ? { ...t, dueOn: a.dueOn } : t)) } : doc
    }
    case 'todo/done':
      return (a.also ?? []).reduce((d, key) => setDone(d, key, a.done, a.at, false), setTodoDone(doc, a.id, a.done, a.at))
    case 'todo/remove': {
      const eventId = doc.todos.find((t) => t.id === a.id)?.eventId
      // Its time goes with it, or the calendar would keep something nobody has to do. Time that was used stays.
      return { ...doc, todos: doc.todos.filter((t) => t.id !== a.id), events: eventId ? doc.events.filter((e) => e.id !== eventId || e.done) : doc.events }
    }
    case 'todo/plan': {
      const todo = doc.todos.find((t) => t.id === a.id)
      if (!todo) return doc
      // One to-do has one event: asked again, the one it has is moved, and says what the to-do says now.
      const has = doc.events.find((e) => e.id === todo.eventId && !e.done)
      const { start, end, title, subjectId } = a.event
      if (has) return { ...doc, events: doc.events.map((e) => (e === has ? { ...e, start, end, title, subjectId: subjectId ?? null, allDay: undefined, date: undefined, endDate: undefined } : e)) }
      const added = reduce(doc, { type: 'event/add', event: { ...a.event, subjectId: subjectId ?? null } })
      return added === doc ? doc : { ...added, todos: added.todos.map((t) => (t.id === a.id ? { ...t, eventId: a.event.id } : t)) }
    }
    case 'note/add':
      return a.note.text.trim() ? { ...doc, notes: [...doc.notes, a.note] } : doc
    case 'note/update': {
      if (!doc.notes.some((n) => n.id === a.id)) return doc
      const notes = doc.notes.map((n) => (n.id === a.id ? { ...n, ...a.patch } : n))
      return { ...doc, notes: a.renamedFrom ? carryName(notes, a.id, a.renamedFrom) : notes }
    }
    case 'habit/add':
      return a.habit.name.trim() ? { ...doc, habits: [...doc.habits, { ...a.habit, name: a.habit.name.trim() }] } : doc
    case 'habit/update':
      return a.name.trim() ? { ...doc, habits: doc.habits.map((h) => (h.id === a.id ? { ...h, name: a.name.trim() } : h)) } : doc
    case 'habit/day':
      return {
        ...doc,
        habits: doc.habits.map((h) => {
          if (h.id !== a.id) return h
          const others = h.days.filter((d) => d !== a.day)
          return { ...h, days: a.done ? [...others, a.day].sort().slice(-HABIT_DAYS) : others }
        })
      }
    case 'habit/remove':
      return { ...doc, habits: doc.habits.filter((h) => h.id !== a.id) }
    case 'note/tick':
      return { ...doc, notes: doc.notes.map((n) => (n.id === a.id ? { ...n, text: tickLine(n.text, a.line, a.ticked) } : n)) }
    case 'note/remove':
      return { ...doc, notes: doc.notes.filter((n) => n.id !== a.id) }
    case 'note/toTodo':
      return doc.notes.some((n) => n.id === a.id) ? { ...reduce(doc, { type: 'todo/add', todo: a.todo }), notes: doc.notes.filter((n) => n.id !== a.id) } : doc
    case 'view/add':
      return { ...doc, views: [...doc.views, a.view] }
    case 'view/update':
    case 'view/edit':
      return { ...doc, views: doc.views.map((v) => (v.id === a.id ? { ...v, ...a.patch, id: v.id } : v)) }
    case 'view/remove':
      return { ...doc, views: doc.views.filter((v) => v.id !== a.id), ui: doc.ui.viewId === a.id ? { ...doc.ui, viewId: null } : doc.ui }
    case 'settings/update':
      return { ...doc, settings: { ...doc.settings, ...a.patch } }
    case 'rules/update':
      return { ...doc, rules: { ...doc.rules, ...a.patch } }
    case 'instruction/set':
      return { ...doc, instruction: a.text }
    case 'ui/update':
      return { ...doc, ui: { ...doc.ui, ...a.patch } }
    case 'proposal/add':
      return { ...doc, proposals: [...doc.proposals, a.proposal].slice(-60) }
    case 'proposal/editChange':
      return {
        ...doc,
        proposals: doc.proposals.map((p) =>
          p.id !== a.proposalId
            ? p
            : {
                ...p,
                changes: p.changes.map((c) => {
                  if (c.id !== a.changeId || c.status !== 'pending' || a.end <= a.start) return c
                  if (c.op === 'create_event') return { ...c, start: a.start, end: a.end }
                  if (c.op === 'update_event') return { ...c, patch: { ...c.patch, start: a.start, end: a.end } }
                  return c
                })
              }
        )
      }
    case 'proposal/resolve':
      return resolveProposal(doc, a.proposalId, a.accept, a.reject, a.at)
    case 'proposal/clearHistory':
      return { ...doc, proposals: doc.proposals.filter((p) => p.status === 'pending') }
    case 'chat/add':
      return addMessage(doc, a.conversationId, a.message)
    case 'chat/patch':
      return {
        ...doc,
        conversations: doc.conversations.map((c) => (c.messages.some((m) => m.id === a.id) ? { ...c, messages: c.messages.map((m) => (m.id === a.id ? { ...m, ...a.patch } : m)) } : c))
      }
    case 'chat/open':
      return a.conversationId === doc.ui.conversationId ? doc : { ...doc, ui: { ...doc.ui, conversationId: a.conversationId } }
    case 'chat/rename':
      return { ...doc, conversations: doc.conversations.map((c) => (c.id === a.conversationId ? { ...c, title: a.title.trim() || c.title } : c)) }
    case 'chat/remove':
      // An answer on its way needs somewhere to land.
      if (doc.conversations.some((c) => c.id === a.conversationId && isAnswering({ conversations: [c] }))) return doc
      return {
        ...doc,
        conversations: doc.conversations.filter((c) => c.id !== a.conversationId),
        ui: doc.ui.conversationId === a.conversationId ? { ...doc.ui, conversationId: null } : doc.ui
      }
    case 'chat/restore':
      return doc.conversations.some((c) => c.id === a.conversation.id) ? doc : { ...doc, conversations: [...doc.conversations, a.conversation] }
    case 'focus/log':
      return { ...doc, focusLog: [...doc.focusLog, a.entry].slice(-5000) }
    case 'template/apply':
      return applyTemplate(doc, a.id)
    case 'canvas/match':
      return { ...doc, subjects: a.create ? [...doc.subjects, a.create] : doc.subjects, canvas: { ...doc.canvas, courses: { ...doc.canvas.courses, [a.course]: a.classId } } }
    case 'canvas/addClasses': {
      const has = (id: string) => doc.subjects.some((s) => s.id === id)
      // Pressed twice before the window has heard back: the courses have their classes already.
      const classes = a.classes.filter((c) => has(c.classId) === !c.create && !c.courses.some((id) => has(doc.canvas.courses[id])))
      if (!classes.length) return doc
      const back = new Set(classes.filter((c) => !c.create).map((c) => c.classId))
      return {
        ...doc,
        subjects: [...doc.subjects.map((s) => (back.has(s.id) ? { ...s, archived: undefined } : s)), ...classes.flatMap((c) => c.create ?? [])],
        canvas: { ...doc.canvas, courses: { ...doc.canvas.courses, ...Object.fromEntries(classes.flatMap((c) => c.courses.map((id) => [id, c.classId]))) } }
      }
    }
    case 'canvas/show': {
      const { [a.course]: _was, ...rest } = doc.canvas.shown
      return { ...doc, canvas: { ...doc.canvas, shown: a.choice ? { ...rest, [a.course]: a.choice } : rest } }
    }
    case 'canvas/read': {
      const ids = a.ids.filter((id) => !doc.canvasRead.includes(id))
      return ids.length ? { ...doc, canvasRead: [...doc.canvasRead, ...ids].slice(-2000) } : doc
    }
    case 'canvas/star': {
      const rest = doc.canvasStarred.filter((x) => x.id !== a.announcement.id)
      return { ...doc, canvasStarred: a.on ? [...rest, a.announcement] : rest }
    }
    case 'canvas/bringBack':
      return { ...doc, canvas: { ...doc.canvas, removed: [] } }
    case 'canvas/assistant':
      return { ...doc, canvas: { ...doc.canvas, assistant: a.on } }
    case 'canvas/clear':
      return { ...doc, subjects: doc.subjects.map((s) => (s.deadlines.some((d) => d.canvas) ? { ...s, deadlines: s.deadlines.filter((d) => !d.canvas) } : s)) }
    case 'canvas/newSchool':
      return { ...doc, subjects: doc.subjects.map((s) => (s.deadlines.some((d) => d.canvas) ? { ...s, deadlines: s.deadlines.map(({ canvas, ...d }) => (canvas ? { ...d, id: newId() } : d)) } : s)), canvas: { courses: {}, shown: {}, removed: [] }, canvasRead: [], canvasStarred: [] }
    default:
      return doc
  }
}
