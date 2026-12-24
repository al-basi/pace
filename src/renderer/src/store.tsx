import type { CanvasLogin, CanvasProblem, CanvasView } from '../../core/canvas'
import type { ChatGptCommand, ChatGptView } from '../../core/chatgpt'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { attended, guessMoments, nextOf, type NextOf } from '../../core/moments'
import { buildOccurrences, localEventTimes, termStartOf } from '../../core/occurrences'
import { previewEvent } from '../../core/proposals'
import type { Action } from '../../core/reducer'
import { subjectStats, type SubjectStats } from '../../core/subjects'
import { DAY, dayKey } from '../../core/time'
import type { Calendar, Change, Doc, Feeds, LocalEvent, Moment, Occurrence, Proposal, SavedView, Settings, Subject } from '../../core/types'
import type { UpdateView } from '../../core/update'
import { useNewEvent } from './new-event'

export interface AppInfo {
  version: string
  platform: string
  dataDir: string
  warning?: string
  firstRun: boolean
  screenshotMode: boolean
}

export interface ProviderStatus {
  id: string
  name: string
  installed: boolean
  version?: string
  experimental?: boolean
  note: string
  models: { id: string; label: string }[]
}

export interface ChatAttachment {
  name: string
  dataUrl: string
}

interface Api {
  getState(): Promise<{ doc: Doc; feeds: Feeds; undo: string | null; redo: string | null; info: AppInfo }>
  dispatch(action: Action): void
  undo(): void
  redo(): void
  /** `changed` names what the user just did, if it can be undone. */
  onState(cb: (s: { doc: Doc; undo: string | null; redo: string | null; changed?: string | null; toast?: string }) => void): void
  onFeeds(cb: (f: Feeds) => void): void
  onNotify(cb: (n: { kind: string; proposalId?: string; text?: string }) => void): void
  addFeed(input: { url: string; name: string; color?: string }): Promise<FeedResult>
  addSchool(input: { school: string; codes: string; color?: string }): Promise<FeedResult>
  addFeedFile(input: { name: string; color?: string }): Promise<FeedResult>
  refreshFeeds(id?: string): Promise<void>
  exportBackup(): Promise<FileResult>
  importBackup(): Promise<FileResult>
  exportIcs(id: string): Promise<FileResult>
  loadDemo(): Promise<{ ok: boolean }>
  getChatGpt(): Promise<ChatGptView>
  chatGpt(command: ChatGptCommand): void
  onChatGpt(cb: (view: ChatGptView) => void): void
  getCanvas(): Promise<CanvasView>
  /** null = connected. */
  connectCanvas(login: CanvasLogin): Promise<CanvasProblem | null>
  refreshCanvas(): Promise<void>
  /** Someone is looking at it: asks Canvas again unless that was done just now. */
  canvasShown(): void
  disconnectCanvas(handIns: 'keep' | 'remove'): void
  onCanvas(cb: (view: CanvasView) => void): void
  chatProviders(): Promise<ProviderStatus[]>
  chatSend(text: string, images?: ChatAttachment[]): void
  pickImages(): Promise<ChatAttachment[]>
  chatCancel(): void
  defaultInstruction(): Promise<string>
  connectInfo(): Promise<{ claudeDesktopJson: string; claudeDesktopPath: string; claudeCode: string; codexToml: string }>
  writeClaudeDesktop(): Promise<{ ok: boolean; path: string; error?: string }>
  /** Sets the shortcut for writing from any program, or without `next` looks at the one in use. False = another program has the keys. */
  captureKeys(next?: Settings['capture']): Promise<boolean>
  setTitleBar(colors: { symbolColor: string }): void
  /** The backgrounds the user added, with small copies as data URLs. */
  ownPictures(): Promise<{ id: string; small: string }[]>
  /** One of them in full. Null when the file is gone. */
  ownPicture(id: string): Promise<string | null>
  /** Lets the user choose files; answers with the ids they got. */
  addPictures(): Promise<{ added: string[]; error?: string }>
  removePicture(id: string): Promise<void>
  getUpdate(): Promise<UpdateView>
  checkForUpdate(): Promise<void>
  installUpdate(): void
  onUpdate(cb: (view: UpdateView) => void): void
  openExternal(url: string): void
  showInFolder(path: string): void
}

export interface FeedResult {
  ok: boolean
  cancelled?: boolean
  error?: string
  calendarId?: string
  events?: number
  suggestions?: { code: string; name: string; events: number; lectures: number }[]
  /** Classes the school has nothing for yet. */
  missing?: string[]
  /** Codes that were typed and that it does not have, so no class was made. */
  unknown?: string[]
  /** Names of the calendars it took over from. */
  hid?: string[]
}
export interface FileResult {
  ok: boolean
  cancelled?: boolean
  error?: string
  path?: string
}

export const api = (window as unknown as { pace: Api }).pace

/** A proposed change drawn in the calendar before it exists. */
export interface Ghost {
  proposalId: string
  changeId: string
  kind: 'create' | 'move'
}
export type ViewOcc = Occurrence & { ghost?: Ghost; calendarName?: string }

export interface Toast {
  id: number
  text: string
  undo?: boolean
  error?: boolean
}

interface Store {
  doc: Doc
  feeds: Feeds
  info: AppInfo
  undoLabel: string | null
  redoLabel: string | null
  now: number
  tz: string
  today: string
  /** Everything, hidden calendars included. Use for progress and planning. */
  all: Occurrence[]
  /** The next event of the kind a to-do waits for, among the ones the student goes to. */
  nextOf: NextOf
  /** The events a line may wait for. Shown before it is saved, so it can be refused. */
  guessMoments(text: string, subjectId?: string): Moment[]
  /** What the views show: the active view's calendars and types, plus pending proposals. */
  visible: ViewOcc[]
  /** The saved view in use, or null for "Everything". */
  activeView: SavedView | null
  /** While true, proposals are hidden so the calendar shows how things are now. */
  compare: boolean
  setCompare(on: boolean): void
  /** Local events a pending proposal wants to move or delete. */
  affected: Map<string, 'move' | 'delete'>
  pending: Proposal[]
  subjects: Map<string, Subject>
  calendars: Map<string, Calendar>
  stats: Map<string, SubjectStats>
  dispatch(action: Action): void
  /** Shows an event that is saved once something is written in it. */
  startEvent(event: LocalEvent): void
  dropNewEvent(keep?: string): void
  toasts: Toast[]
  toast(text: string, opts?: { undo?: boolean; error?: boolean }): void
  dismissToast(id: number): void
}

const Ctx = createContext<Store | null>(null)

const chatGptListeners = new Set<(view: ChatGptView) => void>()
let chatGptView: ChatGptView | null = null

/** The ChatGPT connection as the main process sees it. Null until it has answered once. */
export function useChatGpt(): ChatGptView | null {
  const [view, setView] = useState(chatGptView)
  useEffect(() => {
    const receive = (v: ChatGptView) => {
      chatGptView = v
      chatGptListeners.forEach((l) => l(v))
    }
    if (!chatGptListeners.size && !chatGptView) {
      api.onChatGpt(receive)
      void api.getChatGpt().then(receive)
    }
    chatGptListeners.add(setView)
    setView(chatGptView)
    return () => void chatGptListeners.delete(setView)
  }, [])
  return view
}
export const useStore = (): Store => useContext(Ctx)!

let toastId = 1

export function StoreProvider({ children }: { children: ReactNode }) {
  const [saved, setDoc] = useState<Doc | null>(null)
  const { doc, dispatch, startEvent, dropNewEvent } = useNewEvent(saved, api.dispatch)
  const [feeds, setFeeds] = useState<Feeds>({})
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [labels, setLabels] = useState<{ undo: string | null; redo: string | null }>({ undo: null, redo: null })
  const [now, setNow] = useState(Date.now())
  const [toasts, setToasts] = useState<Toast[]>([])
  const [compare, setCompare] = useState(false)
  const timers = useRef(new Map<number, number>())

  const toast = (text: string, opts: { undo?: boolean; error?: boolean } = {}) => {
    const id = toastId++
    // One toast at a time for undo, so the button always refers to the latest change.
    setToasts((list) => [...list.filter((x) => !(opts.undo && x.undo)).slice(-2), { id, text, ...opts }])
    timers.current.set(id, window.setTimeout(() => dismissToast(id), opts.error ? 9000 : 5500))
  }
  const dismissToast = (id: number) => {
    window.clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setToasts((list) => list.filter((x) => x.id !== id))
  }

  useEffect(() => {
    void api.getState().then((s) => {
      setDoc(s.doc)
      setFeeds(s.feeds)
      setInfo(s.info)
      setLabels({ undo: s.undo, redo: s.redo })
      if (s.info.warning) toast(s.info.warning, { error: true })
    })
    api.onState((s) => {
      setDoc(s.doc)
      setLabels({ undo: s.undo, redo: s.redo })
      if (s.changed) toast(s.changed, { undo: true })
      if (s.toast) toast(s.toast)
    })
    api.onFeeds(setFeeds)
    api.onNotify((n) => n.kind === 'canvas' && n.text && toast(n.text))
    const refresh = () => setNow(Date.now())
    const tick = window.setInterval(refresh, 30_000)
    // Timers slow down while the window is hidden; it may be another day when the user comes back.
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(tick)
      window.removeEventListener('focus', refresh)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const tz = doc?.settings.timezone ?? 'Europe/Oslo'
  const today = dayKey(now, tz)

  // One wide window around the date on screen; quantised so scrolling months does not rebuild it.
  const anchor = doc?.ui.date ?? today
  const windowKey = anchor.slice(0, 4)
  const all = useMemo(() => {
    if (!doc) return []
    const center = Date.UTC(Number(windowKey), 6, 1)
    const from = Math.min(center - 400 * DAY, now - 400 * DAY)
    const to = Math.max(center + 400 * DAY, now + 400 * DAY)
    return buildOccurrences(doc, feeds, { from, to, includeHidden: true })
    // `now` is left out on purpose: the window is wide enough that a tick never changes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.events, doc?.calendars, doc?.subjects, doc?.overlays, doc?.settings.timezone, feeds, windowKey])

  const moments = useMemo(() => {
    const mine = doc ? attended(all, doc.calendars, doc.subjects) : []
    // Far enough ahead for anything that comes back, near enough to be read on every key press.
    const soon = mine.filter((o) => o.end > now && o.start < now + 90 * DAY)
    const known = new Map<string, Occurrence | undefined>()
    return {
      nextOf: (m: Moment) => {
        const key = JSON.stringify(m)
        if (!known.has(key)) known.set(key, nextOf(m, mine, now))
        return known.get(key)
      },
      guessMoments: (text: string, subjectId?: string) => guessMoments(text, soon, doc?.subjects ?? [], now, subjectId)
    }
  }, [all, doc?.calendars, doc?.subjects, now])

  const derived = useMemo(() => {
    const subjects = new Map<string, Subject>()
    const calendars = new Map<string, Calendar>()
    const stats = new Map<string, SubjectStats>()
    const affected = new Map<string, 'move' | 'delete'>()
    if (!doc) return { subjects, calendars, stats, affected, visible: [] as ViewOcc[], pending: [] as Proposal[], activeView: null as SavedView | null }
    for (const s of doc.subjects) subjects.set(s.id, s)
    for (const c of doc.calendars) calendars.set(c.id, c)
    const term = termStartOf(doc)
    for (const s of doc.subjects) stats.set(s.id, subjectStats(s, all, now, term))
    const activeView = doc.views.find((v) => v.id === doc.ui.viewId) ?? null
    const viewCalendars = activeView?.calendarIds ? new Set(activeView.calendarIds) : null
    const viewTypes = activeView?.categories ? new Set(activeView.categories) : null
    const visible: ViewOcc[] = all.filter((o) => {
      if (viewCalendars ? !viewCalendars.has(o.calendarId) : !calendars.get(o.calendarId)?.visible) return false
      if (viewTypes && !viewTypes.has(o.category)) return false
      // Types a subject keeps out of the calendar, e.g. exercise classes you never go to.
      if (o.subjectId && subjects.get(o.subjectId)?.hide?.includes(o.category)) return false
      return true
    })
    const pending = doc.proposals.filter((p) => p.status === 'pending')
    for (const p of compare ? [] : pending) {
      for (const ch of p.changes as Change[]) {
        if (ch.status !== 'pending') continue
        if (ch.op === 'delete_event') affected.set(ch.eventId, 'delete')
        if (ch.op !== 'create_event' && ch.op !== 'update_event') continue
        const ev = previewEvent(ch, doc)
        if (!ev) continue
        if (ch.op === 'update_event') affected.set(ch.eventId, 'move')
        const subject = ev.subjectId ? subjects.get(ev.subjectId) : undefined
        visible.push({
          key: `g:${ch.id}`,
          source: 'local',
          calendarId: ev.calendarId,
          calendarName: ev.calendarName,
          title: ev.title,
          ...localEventTimes(ev, tz),
          allDay: !!ev.allDay,
          notes: ev.notes,
          location: ev.location,
          done: false,
          subjectId: ev.subjectId ?? undefined,
          category: ev.category ?? 'other',
          linkedLectureKeys: ev.linkedLectureKeys,
          color: subject?.color ?? calendars.get(ev.calendarId)?.color ?? '#8B5CF6',
          ghost: { proposalId: p.id, changeId: ch.id, kind: ch.op === 'create_event' ? 'create' : 'move' }
        })
      }
    }
    return { subjects, calendars, stats, affected, visible, pending, activeView }
  }, [doc, all, now, compare])

  // Nothing left to compare once the proposals are gone.
  useEffect(() => {
    if (compare && !derived.pending.length) setCompare(false)
  }, [compare, derived.pending.length])

  if (!doc || !info) return null

  const value: Store = {
    doc,
    feeds,
    info,
    undoLabel: labels.undo,
    redoLabel: labels.redo,
    now,
    tz,
    today,
    all,
    ...moments,
    ...derived,
    compare,
    setCompare,
    dispatch,
    startEvent,
    dropNewEvent,
    toasts,
    toast,
    dismissToast
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
