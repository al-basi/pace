// Every change to the document is one of these actions. The reducer is pure,
// which makes undo a matter of keeping the previous document around.

import type { Calendar, ChatMessage, Conversation, Doc, FocusEntry, LocalEvent, Overlay, PlanningRules, Proposal, SavedView, Settings, Subject, UiState, WidgetInstance } from './types'
import { removedHandIn } from './canvas'
import { addMessage } from './conversations'
import { applyTemplate, defaultWidgets } from './defaults'
import { resolveProposal } from './proposals'
import { newId } from './util'

export type Action =
  | { type: 'calendar/add'; calendar: Calendar }
  | { type: 'calendar/update'; id: string; patch: Partial<Calendar> }
  | { type: 'calendar/remove'; id: string }
  | { type: 'event/add'; event: LocalEvent }
  | { type: 'event/update'; id: string; patch: Partial<LocalEvent> }
  | { type: 'event/remove'; id: string }
  /** `series` also tags an existing event, so a repeat and its original belong together. */
  | { type: 'event/addMany'; events: LocalEvent[]; series?: { eventId: string; seriesId: string } }
  /** Removes the events of a repeat series; with `from`, only those starting at or after it. */
  | { type: 'event/removeSeries'; seriesId: string; from?: number }
  | { type: 'done/set'; key: string; done: boolean; at: number }
  | { type: 'overlay/set'; key: string; patch: Partial<Overlay> }
  | { type: 'subject/add'; subject: Subject }
  | { type: 'subject/update'; id: string; patch: Partial<Subject> }
  | { type: 'subject/remove'; id: string }
  | { type: 'subject/move'; id: string; to: number }
  | { type: 'widget/add'; widget: WidgetInstance }
  | { type: 'widget/update'; id: string; config: Record<string, unknown> }
  | { type: 'widget/remove'; id: string }
  | { type: 'widget/move'; id: string; to: number }
  | { type: 'widget/reset' }
  | { type: 'widget/layout'; id: string; patch: { w?: number; h?: number } }
  | { type: 'view/add'; view: SavedView }
  | { type: 'view/update'; id: string; patch: Partial<SavedView> }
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
  | { type: 'canvas/match'; course: string; classId: string | null; create?: Subject }
  | { type: 'canvas/read'; ids: string[] }
  | { type: 'canvas/bringBack' }
  /** Takes every hand-in from Canvas out of the classes. */
  | { type: 'canvas/clear' }
  /** Another school: ids mean something else there. What came from the old one stays as the user's own. */
  | { type: 'canvas/newSchool' }

/** Label shown in the "Undo" toast, or null when the action is not undoable. */
export function undoLabel(a: Action): string | null {
  switch (a.type) {
    case 'calendar/add': return 'Calendar added'
    case 'calendar/update': return 'visible' in a.patch && Object.keys(a.patch).length === 1 ? null : 'Calendar changed'
    case 'calendar/remove': return 'Calendar removed'
    case 'event/add': return 'Event added'
    case 'event/update': return 'Event changed'
    case 'event/remove': return 'Event deleted'
    case 'event/addMany': return a.events.length === 1 ? 'Event added' : 'Events added'
    case 'event/removeSeries': return 'Repeating events deleted'
    case 'view/remove': return 'View deleted'
    case 'done/set': return a.done ? 'Marked as done' : 'Marked as not done'
    case 'overlay/set': return 'Event changed'
    case 'subject/add': return 'Class added'
    case 'subject/update': return 'Class changed'
    case 'subject/remove': return 'Class deleted'
    case 'subject/move': return 'Classes reordered'
    case 'widget/add': return 'Widget added'
    case 'widget/move': return 'Widget moved'
    case 'widget/layout': return 'Widget resized'
    case 'chat/remove': return 'Conversation deleted'
    case 'widget/remove': return 'Widget removed'
    case 'widget/reset': return 'Layout reset'
    case 'proposal/resolve': return a.accept.length ? 'Proposal applied' : 'Proposal rejected'
    case 'template/apply': return 'Template applied'
    case 'canvas/match': return a.classId === null ? 'Course ignored' : 'Course matched'
    case 'canvas/bringBack': return 'Hand-ins brought back'
    case 'canvas/clear': return 'Canvas hand-ins removed'
    default: return null
  }
}

function move<T extends { id: string }>(list: T[], id: string, to: number): T[] {
  const from = list.findIndex((x) => x.id === id)
  if (from < 0) return list
  const copy = [...list]
  const [item] = copy.splice(from, 1)
  copy.splice(Math.max(0, Math.min(copy.length, to)), 0, item)
  return copy
}

function setOverlay(overlays: Doc['overlays'], key: string, patch: Partial<Overlay>): Doc['overlays'] {
  const next: Overlay = { ...overlays[key], ...patch }
  // Keep the map free of empty entries so it does not grow forever.
  for (const k of Object.keys(next) as (keyof Overlay)[]) {
    if (next[k] === undefined || next[k] === false || next[k] === '') delete next[k]
  }
  const copy = { ...overlays }
  if (Object.keys(next).length) copy[key] = next
  else delete copy[key]
  return copy
}

function setDone(doc: Doc, key: string, done: boolean, at: number, cascade: boolean): Doc {
  if (key.startsWith('f:')) {
    return { ...doc, overlays: setOverlay(doc.overlays, key.slice(2), { done, doneAt: done ? at : undefined }) }
  }
  const id = key.slice(2)
  const ev = doc.events.find((e) => e.id === id)
  if (!ev) return doc
  let next: Doc = {
    ...doc,
    events: doc.events.map((e) => {
      if (e.id !== id) return e
      const copy: LocalEvent = { ...e, done, doneAt: at }
      if (!done) {
        delete copy.done
        delete copy.doneAt
      }
      return copy
    })
  }
  // Finishing a study session reviews the lectures it covers.
  if (cascade) for (const linked of ev.linkedLectureKeys ?? []) next = setDone(next, linked, done, at, false)
  return next
}

export function reduce(doc: Doc, a: Action): Doc {
  switch (a.type) {
    case 'calendar/add':
      return { ...doc, calendars: [...doc.calendars, a.calendar] }
    case 'calendar/update':
      return { ...doc, calendars: doc.calendars.map((c) => (c.id === a.id ? { ...c, ...a.patch, id: c.id, kind: c.kind } : c)) }
    case 'calendar/remove':
      return {
        ...doc,
        calendars: doc.calendars.filter((c) => c.id !== a.id),
        events: doc.events.filter((e) => e.calendarId !== a.id),
        views: doc.views.map((v) => (v.calendarIds?.includes(a.id) ? { ...v, calendarIds: v.calendarIds.filter((c) => c !== a.id) } : v)),
        subjects: doc.subjects.map((s) => (s.rule.calendarIds.includes(a.id) ? { ...s, rule: { ...s.rule, calendarIds: s.rule.calendarIds.filter((c) => c !== a.id) } } : s))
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
      return { ...doc, events: doc.events.map((e) => (e.id === a.id ? { ...e, ...a.patch, id: e.id } : e)) }
    }
    case 'event/remove':
      return { ...doc, events: doc.events.filter((e) => e.id !== a.id) }
    case 'event/addMany': {
      const local = new Set(doc.calendars.filter((c) => c.kind === 'local').map((c) => c.id))
      const events = a.events.filter((e) => local.has(e.calendarId))
      if (!events.length) return doc
      const tagged = a.series ? doc.events.map((e) => (e.id === a.series!.eventId ? { ...e, seriesId: a.series!.seriesId } : e)) : doc.events
      return { ...doc, events: [...tagged, ...events] }
    }
    case 'event/removeSeries':
      return { ...doc, events: doc.events.filter((e) => e.seriesId !== a.seriesId || (a.from !== undefined && e.start < a.from)) }
    case 'done/set':
      return setDone(doc, a.key, a.done, a.at, true)
    case 'overlay/set':
      return { ...doc, overlays: setOverlay(doc.overlays, a.key, a.patch) }
    case 'subject/add':
      return { ...doc, subjects: [...doc.subjects, a.subject] }
    case 'subject/update': {
      const next = { ...doc, subjects: doc.subjects.map((s) => (s.id === a.id ? { ...s, ...a.patch, id: s.id } : s)) }
      const before = doc.subjects.find((s) => s.id === a.id)
      const gone = before && a.patch.deadlines ? removedHandIn(before.deadlines, a.patch.deadlines) : null
      return gone ? { ...next, canvas: { ...doc.canvas, removed: [...doc.canvas.removed, gone] } } : next
    }
    case 'subject/remove': {
      const overlays = { ...doc.overlays }
      for (const [k, v] of Object.entries(overlays)) {
        if (v.subjectId === a.id) overlays[k] = { ...v, subjectId: undefined }
      }
      return {
        ...doc,
        subjects: doc.subjects.filter((s) => s.id !== a.id),
        events: doc.events.map((e) => (e.subjectId === a.id ? { ...e, subjectId: undefined } : e)),
        overlays
      }
    }
    case 'subject/move':
      return { ...doc, subjects: move(doc.subjects, a.id, a.to) }
    case 'widget/add':
      return { ...doc, widgets: [...doc.widgets, a.widget] }
    case 'widget/update':
      return { ...doc, widgets: doc.widgets.map((w) => (w.id === a.id ? { ...w, config: { ...w.config, ...a.config } } : w)) }
    case 'widget/remove':
      return { ...doc, widgets: doc.widgets.filter((w) => w.id !== a.id) }
    case 'widget/move':
      return { ...doc, widgets: move(doc.widgets, a.id, a.to) }
    case 'widget/reset':
      return { ...doc, widgets: defaultWidgets() }
    case 'widget/layout':
      return { ...doc, widgets: doc.widgets.map((w) => (w.id === a.id ? { ...w, ...a.patch } : w)) }
    case 'view/add':
      return { ...doc, views: [...doc.views, a.view] }
    case 'view/update':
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
    case 'canvas/read': {
      const ids = a.ids.filter((id) => !doc.canvasRead.includes(id))
      return ids.length ? { ...doc, canvasRead: [...doc.canvasRead, ...ids].slice(-2000) } : doc
    }
    case 'canvas/bringBack':
      return { ...doc, canvas: { ...doc.canvas, removed: [] } }
    case 'canvas/clear':
      return { ...doc, subjects: doc.subjects.map((s) => (s.deadlines.some((d) => d.canvas) ? { ...s, deadlines: s.deadlines.filter((d) => !d.canvas) } : s)) }
    case 'canvas/newSchool':
      return { ...doc, subjects: doc.subjects.map((s) => (s.deadlines.some((d) => d.canvas) ? { ...s, deadlines: s.deadlines.map(({ canvas, ...d }) => (canvas ? { ...d, id: newId() } : d)) } : s)), canvas: { courses: {}, removed: [] }, canvasRead: [] }
    default:
      return doc
  }
}
