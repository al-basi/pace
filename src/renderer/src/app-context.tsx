// App-level UI actions shared by the views (opening panels, navigating, creating events).

import { createContext, useContext } from 'react'
import type { Action } from '../../core/reducer'
import { addDays, addMonths } from '../../core/time'
import { STUDY_PLAN } from '../../core/proposals'
import { buildOccurrences } from '../../core/occurrences'
import { shortName } from '../../core/subjects'
import type { Doc, LocalEvent, Occurrence, SavedView, ViewKind } from '../../core/types'
import { newId } from '../../core/util'
import { leavesOut } from '../../core/views'
import { t } from './i18n'

export type SettingsTab = 'general' | 'calendars' | 'subjects' | 'rules' | 'assistant' | 'data'

/** Where a note was opened from, so the sheet can put you back there. */
export interface Back {
  label: string
  go(): void
}

export interface Ui {
  /** Open the details panel for an occurrence, next to the element that shows it. */
  openEvent(key: string, anchor?: DOMRect): void
  openSettings(tab?: SettingsTab, subjectId?: string): void
  openQuickAdd(): void
  /** The subject's page: exam, lectures, exercises, labs, deadlines. */
  openSubject(id: string): void
  openSearch(): void
  /** The notes screen, with this note or to-do open. `back` is the way home from the sheet. */
  openNotes(id: string, back?: Back): void
  /** Side panel with one day's events. */
  openDay(day: string): void
  /** Editor for a saved view; 'new' starts a new one. */
  editView(id: string): void
  openAddCalendar(): void
  /** Open the assistant with this text in its input (or send it right away). `conversationId`: null for a new one, left out for the current one. */
  askAssistant(text: string, send?: boolean, conversationId?: string | null): void
  goTo(date: string, view?: ViewKind): void
}

export const UiContext = createContext<Ui | null>(null)
export const useUi = (): Ui => useContext(UiContext)!

export function shiftDate(date: string, view: ViewKind, dir: 1 | -1): string {
  if (view === 'month') return addMonths(date.slice(0, 8) + '01', dir)
  if (view === 'day') return addDays(date, dir)
  return addDays(date, 7 * dir)
}

export function setDone(dispatch: (a: Action) => void, o: Pick<Occurrence, 'key' | 'copies'>, done: boolean): void {
  dispatch({ type: 'done/set', key: o.key, also: o.copies?.map((c) => c.key), done, at: Date.now() })
}

/** Gives up the hours of an event: it becomes a to-do on that day, or the to-do it was before. */
export const madeTodo = (o: Pick<Occurrence, 'eventId' | 'subjectId'>, dueOn: string): Action => ({ type: 'event/toTodo', id: o.eventId!, dueOn, todoId: newId(), noteId: newId(), subjectId: o.subjectId, at: Date.now() })

const LAST_CALENDAR = 'pace.lastCalendar'

/** Where new events go: the calendar used last, else the first of the user's own that is not for study sessions. One that shows, if there is any. */
export function defaultCalendarId(doc: Doc, view?: SavedView | null): string | null {
  const own = doc.calendars.filter((c) => c.kind === 'local')
  const seen = own.filter((c) => (view?.calendarIds ? view.calendarIds.includes(c.id) : c.visible))
  const local = seen.length ? seen : own
  const last = localStorage.getItem(LAST_CALENDAR)
  return (local.find((c) => c.id === last) ?? local.find((c) => c.name !== STUDY_PLAN) ?? local[0])?.id ?? null
}

export function rememberCalendar(id: string): void {
  localStorage.setItem(LAST_CALENDAR, id)
}

/** An event as the calendar would have it, and why it would not be seen there. */
export function whyHidden(doc: Doc, view: SavedView | null, event: LocalEvent): { first: Occurrence; why?: string } {
  const [first] = buildOccurrences({ ...doc, events: [event] }, {}, { from: -Infinity, to: Infinity, includeHidden: true })
  const calendar = doc.calendars.find((c) => c.id === event.calendarId)
  const subject = doc.subjects.find((s) => s.id === first.subjectId)
  if (view && leavesOut(view, doc.settings.timezone)(first)) return { first, why: t('Hidden by the view "{name}"', { name: view.name }) }
  if (!view?.calendarIds && calendar && !calendar.visible) return { first, why: t('{name} is hidden', { name: calendar.name }) }
  if (subject?.hide?.includes(first.category)) return { first, why: t('{code} hides this type of event', { code: shortName(subject) }) }
  return { first }
}

export function newEvent(calendarId: string, patch: Partial<LocalEvent> & Pick<LocalEvent, 'start' | 'end'>): LocalEvent {
  return { id: newId(), calendarId, title: 'New event', ...patch }
}
