// App-level UI actions shared by the views (opening panels, navigating, creating events).

import { createContext, useContext } from 'react'
import type { Action } from '../../core/reducer'
import { addDays, addMonths } from '../../core/time'
import { STUDY_PLAN } from '../../core/proposals'
import type { Doc, LocalEvent, Occurrence, ViewKind } from '../../core/types'
import { newId } from '../../core/util'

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

export function setDone(dispatch: (a: Action) => void, o: Pick<Occurrence, 'key'>, done: boolean): void {
  dispatch({ type: 'done/set', key: o.key, done, at: Date.now() })
}

const LAST_CALENDAR = 'pace.lastCalendar'

/** Where new events go: the calendar used last, else the first of the user's own that is not for study sessions. */
export function defaultCalendarId(doc: Doc): string | null {
  const local = doc.calendars.filter((c) => c.kind === 'local')
  const last = localStorage.getItem(LAST_CALENDAR)
  return (local.find((c) => c.id === last) ?? local.find((c) => c.visible && c.name !== STUDY_PLAN) ?? local.find((c) => c.visible) ?? local[0])?.id ?? null
}

export function rememberCalendar(id: string): void {
  localStorage.setItem(LAST_CALENDAR, id)
}

export function newEvent(calendarId: string, patch: Partial<LocalEvent> & Pick<LocalEvent, 'start' | 'end'>): LocalEvent {
  return { id: newId(), calendarId, title: 'New event', ...patch }
}
