import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { buildOccurrences, termStartOf } from '../../core/occurrences'
import { previewEvent } from '../../core/proposals'
import type { Action } from '../../core/reducer'
import { subjectStats, type SubjectStats } from '../../core/subjects'
import { DAY, dayKey } from '../../core/time'
import type { Calendar, Change, Doc, Feeds, Occurrence, Proposal, Subject } from '../../core/types'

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
}

interface Api {
  getState(): Promise<{ doc: Doc; feeds: Feeds; undo: string | null; redo: string | null; info: AppInfo }>
  dispatch(action: Action): void
  undo(): void
  redo(): void
  onState(cb: (s: { doc: Doc; undo: string | null; redo: string | null; toast?: string }) => void): void
  onFeeds(cb: (f: Feeds) => void): void
  onNotify(cb: (n: { kind: string; proposalId?: string }) => void): void
  addFeed(input: { url: string; name: string; color?: string }): Promise<FeedResult>
  addFeedFile(input: { name: string; color?: string }): Promise<FeedResult>
  refreshFeeds(id?: string): Promise<void>
  exportBackup(): Promise<FileResult>
  importBackup(): Promise<FileResult>
  exportIcs(id: string): Promise<FileResult>
  loadDemo(): Promise<{ ok: boolean }>
  chatProviders(): Promise<ProviderStatus[]>
  chatSend(text: string): void
  chatCancel(): void
  defaultInstruction(): Promise<string>
  connectInfo(): Promise<{ claudeDesktopJson: string; claudeDesktopPath: string; claudeCode: string; codexToml: string }>
  writeClaudeDesktop(): Promise<{ ok: boolean; path: string; error?: string }>
  setTitleBar(colors: { color: string; symbolColor: string }): void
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
}
export interface FileResult {
  ok: boolean
  cancelled?: boolean
  error?: string
  path?: string
}

export const api = (window as unknown as { semester: Api }).semester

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
  /** What the views show: visible calendars plus pending proposals. */
  visible: ViewOcc[]
  /** Local events a pending proposal wants to move or delete. */
  affected: Map<string, 'move' | 'delete'>
  pending: Proposal[]
  subjects: Map<string, Subject>
  calendars: Map<string, Calendar>
  stats: Map<string, SubjectStats>
  dispatch(action: Action): void
  toasts: Toast[]
  toast(text: string, opts?: { undo?: boolean; error?: boolean }): void
  dismissToast(id: number): void
}

const Ctx = createContext<Store | null>(null)
export const useStore = (): Store => useContext(Ctx)!

let toastId = 1

export function StoreProvider({ children }: { children: ReactNode }) {
  const [doc, setDoc] = useState<Doc | null>(null)
  const [feeds, setFeeds] = useState<Feeds>({})
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [labels, setLabels] = useState<{ undo: string | null; redo: string | null }>({ undo: null, redo: null })
  const [now, setNow] = useState(Date.now())
  const [toasts, setToasts] = useState<Toast[]>([])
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
      setLabels((prev) => {
        // A new undo entry means the user just changed something: offer to undo it.
        if (s.undo && !s.toast && s.undo !== prev.undo) toast(s.undo, { undo: true })
        return { undo: s.undo, redo: s.redo }
      })
      if (s.toast) toast(s.toast)
    })
    api.onFeeds(setFeeds)
    const tick = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(tick)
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

  const derived = useMemo(() => {
    const subjects = new Map<string, Subject>()
    const calendars = new Map<string, Calendar>()
    const stats = new Map<string, SubjectStats>()
    const affected = new Map<string, 'move' | 'delete'>()
    if (!doc) return { subjects, calendars, stats, affected, visible: [] as ViewOcc[], pending: [] as Proposal[] }
    for (const s of doc.subjects) subjects.set(s.id, s)
    for (const c of doc.calendars) calendars.set(c.id, c)
    const term = termStartOf(doc)
    for (const s of doc.subjects) stats.set(s.id, subjectStats(s, all, now, term))
    const visible: ViewOcc[] = all.filter((o) => calendars.get(o.calendarId)?.visible)
    const pending = doc.proposals.filter((p) => p.status === 'pending')
    for (const p of pending) {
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
          start: ev.start,
          end: ev.end,
          allDay: false,
          notes: ev.notes,
          location: ev.location,
          done: false,
          subjectId: ev.subjectId,
          category: ev.category ?? 'other',
          linkedLectureKeys: ev.linkedLectureKeys,
          color: subject?.color ?? calendars.get(ev.calendarId)?.color ?? '#8B5CF6',
          ghost: { proposalId: p.id, changeId: ch.id, kind: ch.op === 'create_event' ? 'create' : 'move' }
        })
      }
    }
    return { subjects, calendars, stats, affected, visible, pending }
  }, [doc, all, now])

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
    ...derived,
    dispatch: api.dispatch,
    toasts,
    toast,
    dismissToast
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
