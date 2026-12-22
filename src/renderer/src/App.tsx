import { CalendarPlus, FlaskConical, Rss } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { addDays, startOfWeek, weekdayOf } from '../../core/time'
import type { ViewKind } from '../../core/types'
import { UiContext, shiftDate, type SettingsTab, type Ui } from './app-context'
import { DayPeek } from './DayPeek'
import { Chat, type ChatDraft } from './chat/Chat'
import { Classes } from './Classes'
import { EventPanel } from './EventPanel'
import { Header } from './Header'
import { Home } from './home/Home'
import { focusTimer } from './home/focus-timer'
import { t } from './i18n'
import { LookPanel } from './LookPanel'
import { ProposalBar, proposalDay, sourceName } from './ProposalBar'
import { QuickAdd } from './QuickAdd'
import { Rail } from './Rail'
import { AddCalendar } from './settings/AddCalendar'
import { Settings } from './settings/Settings'
import { Sidebar } from './Sidebar'
import { api, useStore } from './store'
import { SubjectPage } from './SubjectPage'
import { Modal, Toasts, cx } from './ui'
import { ViewEditor } from './ViewEditor'
import defaultPicture from './assets/default-picture.jpg'
import { AgendaView } from './views/AgendaView'
import { MonthView } from './views/MonthView'
import { TimeGrid } from './views/TimeGrid'

type Overlay =
  | { kind: 'settings'; tab?: SettingsTab; subjectId?: string }
  | { kind: 'quick' }
  | { kind: 'calendar' }
  | { kind: 'welcome' }
  | { kind: 'keys' }
  | { kind: 'subject'; id: string }
  | { kind: 'day'; day: string }
  | { kind: 'view'; id: string }
  | null

const SHORTCUTS: [string, string][] = [
  ['N', 'Add an event by typing'],
  ['T', 'Go to today'],
  ['← →', 'Previous and next'],
  ['D W M A', 'Day, week, month, list'],
  ['1 2 3', 'Home, calendar, classes'],
  ['C', 'Open the assistant'],
  ['Ctrl+Z', 'Undo'],
  ['Ctrl+Shift+Z', 'Redo'],
  ['Ctrl+,', 'Settings'],
  ['Enter', 'Open the focused event'],
  ['Space', 'Tick off the focused event'],
  ['Esc', 'Close what is open'],
  ['?', 'Show this list']
]

/** Black or white, whichever reads better on the colour. */
function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
  const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return lum > 0.3 ? '#15161B' : '#FFFFFF'
}

export function App() {
  const store = useStore()
  const { doc, dispatch, tz, today, info, toast, pending, compare } = store
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [panel, setPanel] = useState<{ key: string; anchor?: DOMRect } | null>(null)
  const [draft, setDraft] = useState<ChatDraft | null>(null)
  const { view, date, screen } = doc.ui

  const [editing, setEditing] = useState(false)
  const [lookOpen, setLookOpen] = useState(false)
  const [ownPicture, setOwnPicture] = useState<string | null>(null)
  const { look } = doc.settings

  // ---- The look ----
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = () => setSystemDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const dark = doc.settings.theme === 'dark' || (doc.settings.theme === 'system' && systemDark)
  useEffect(() => {
    if (look.picture === 'own' && !ownPicture) void api.ownPicture().then(setOwnPicture)
  }, [look.picture, ownPicture])
  // A picture that has gone missing falls back to the built-in one.
  const picture = (look.picture === 'own' && ownPicture) || defaultPicture
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = dark ? 'dark' : 'light'
    root.dataset.scene = look.scene
    const set = (name: string, value: string) => root.style.setProperty(name, value)
    set('--spark', doc.settings.accent)
    set('--spark-ink', inkOn(doc.settings.accent))
    set('--blur', `${look.blur}px`)
    set('--tint', `${look.tint}%`)
    set('--r', `${look.corners}px`)
    set('--picture', `url("${picture}")`)
    api.setTitleBar({ symbolColor: dark || look.scene !== 'plain' ? '#FFFFFF' : '#17181B' })
  }, [dark, doc.settings.accent, look, picture])

  const ui: Ui = useMemo(
    () => ({
      openEvent: (key, anchor) => setPanel({ key, anchor }),
      openSettings: (tab, subjectId) => setOverlay({ kind: 'settings', tab, subjectId }),
      openQuickAdd: () => setOverlay({ kind: 'quick' }),
      openAddCalendar: () => setOverlay({ kind: 'calendar' }),
      openSubject: (id) => setOverlay({ kind: 'subject', id }),
      openDay: (day) => setOverlay({ kind: 'day', day }),
      editView: (id) => setOverlay({ kind: 'view', id }),
      askAssistant: (text, send = false) => {
        dispatch({ type: 'ui/update', patch: { dockOpen: true } })
        setDraft({ text, send, nonce: Date.now() })
      },
      goTo: (day, nextView) => dispatch({ type: 'ui/update', patch: { screen: 'calendar', date: day, ...(nextView ? { view: nextView } : {}) } })
    }),
    [dispatch]
  )
  const closePanel = useCallback(() => setPanel(null), [])

  // ---- One-time wiring ----
  useEffect(() => {
    if (info.firstRun && !info.screenshotMode && !localStorage.getItem('chroniq.welcomed')) setOverlay({ kind: 'welcome' })
    focusTimer.onFinish((finished) => {
      if (finished.phase === 'focus') {
        api.dispatch({ type: 'focus/log', entry: { at: Date.now(), minutes: finished.minutes, ...(finished.subjectId ? { subjectId: finished.subjectId } : {}) } })
        try {
          new Notification(t('Focus round done'), { body: t('Time for a break.') })
        } catch {
          /* notifications are optional */
        }
        focusTimer.start('break', doc.settings.breakMinutes)
      } else {
        try {
          new Notification(t('Break is over'), { body: t('Ready for another round?') })
        } catch {
          /* notifications are optional */
        }
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A proposal that arrives from outside (Claude Desktop etc.) brings its week into view.
  useEffect(() => {
    api.onNotify((n) => {
      if (n.kind !== 'proposal') return
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('chroniq:proposal', { detail: n.proposalId })), 50)
    })
  }, [])
  useEffect(() => {
    const on = (e: Event) => {
      const p = doc.proposals.find((x) => x.id === (e as CustomEvent).detail)
      if (!p) return
      toast(t('New suggestions from {who}', { who: sourceName(p.source) }))
      const day = proposalDay(p, doc, tz)
      if (day) dispatch({ type: 'ui/update', patch: { screen: 'calendar', date: day, view: view === 'month' || view === 'agenda' ? 'week' : view } })
    }
    window.addEventListener('chroniq:proposal', on)
    return () => window.removeEventListener('chroniq:proposal', on)
  }, [doc, tz, view, dispatch, toast])

  // ---- Keyboard ----
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      const typing = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault()
        return e.shiftKey ? api.redo() : api.undo()
      }
      if (mod && e.key.toLowerCase() === 'y' && !typing) return api.redo()
      if (mod && e.key === ',') return setOverlay({ kind: 'settings' })
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        return setOverlay({ kind: 'quick' })
      }
      if (e.key === 'Escape' && editing && !overlay && !panel) return setEditing(false)
      if (e.key === 'Escape' && overlay && (overlay.kind === 'subject' || overlay.kind === 'day') && !panel) return setOverlay(null)
      if (typing || mod || e.altKey || overlay || panel) return
      const setView = (v: ViewKind) => dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: v } })
      switch (e.key) {
        case 'n':
        case 'N':
          e.preventDefault()
          return setOverlay({ kind: 'quick' })
        case '1':
          return dispatch({ type: 'ui/update', patch: { screen: 'dashboard' } })
        case '2':
          return dispatch({ type: 'ui/update', patch: { screen: 'calendar' } })
        case '3':
          return dispatch({ type: 'ui/update', patch: { screen: 'classes' } })
        case 't':
        case 'T':
          return ui.goTo(today)
        case 'ArrowLeft':
        case 'k':
          return screen === 'calendar' && ui.goTo(shiftDate(date, view, -1))
        case 'ArrowRight':
        case 'j':
          return screen === 'calendar' && ui.goTo(shiftDate(date, view, 1))
        case 'd':
          return setView('day')
        case 'w':
          return setView('week')
        case 'm':
          return setView('month')
        case 'a':
          return setView('agenda')
        case 'c':
          e.preventDefault()
          return ui.askAssistant('')
        case '?':
          return setOverlay({ kind: 'keys' })
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [overlay, panel, editing, date, view, screen, today, ui, dispatch])

  const days = useMemo(() => {
    if (view === 'day') return [date]
    const start = startOfWeek(date, doc.settings.weekStart)
    const all = Array.from({ length: 7 }, (_, i) => addDays(start, i))
    return doc.settings.showWeekends ? all : all.filter((d) => ![0, 6].includes(weekdayOf(d)))
  }, [view, date, doc.settings.weekStart, doc.settings.showWeekends])

  const closeOverlay = () => setOverlay(null)
  const welcomed = () => {
    localStorage.setItem('chroniq.welcomed', '1')
    closeOverlay()
  }
  // While a proposal is on screen, everything that is not part of it steps back.
  const proposing = pending.length > 0 && !compare
  const closeLook = useCallback(() => setLookOpen(false), [])

  return (
    <UiContext.Provider value={ui}>
      <div className={cx('backdrop', `scene-${look.scene}`)} aria-hidden="true" />
      <div className={cx('app', info.platform === 'darwin' && 'mac')}>
        <Rail lookOpen={lookOpen} onLook={() => setLookOpen(!lookOpen)} />
        <div className="stage">
          <Header editing={editing} onEdit={setEditing} />
          <main className={cx('screen', `screen-${screen}`)} key={screen}>
            {screen === 'dashboard' && <Home editing={editing} onDone={() => setEditing(false)} />}
            {screen === 'classes' && <Classes />}
            {screen === 'calendar' && (
              <>
                {doc.ui.sidebarOpen && <Sidebar />}
                <div className={cx('cal glass', proposing && 'proposing')}>
                  <ProposalBar />
                  <div className="view" key={view}>
                    {view === 'month' ? <MonthView /> : view === 'agenda' ? <AgendaView /> : <TimeGrid days={days} />}
                  </div>
                </div>
              </>
            )}
          </main>
        </div>
        {doc.ui.dockOpen && <Chat draft={draft} onClose={() => dispatch({ type: 'ui/update', patch: { dockOpen: false } })} />}
      </div>
      {lookOpen && <LookPanel onClose={closeLook} onOwnPicture={setOwnPicture} />}

      {overlay?.kind === 'subject' && <SubjectPage id={overlay.id} onClose={closeOverlay} />}
      {overlay?.kind === 'day' && <DayPeek day={overlay.day} onClose={closeOverlay} />}
      {panel && <EventPanel key={panel.key} occKey={panel.key} anchor={panel.anchor} onClose={closePanel} />}
      {overlay?.kind === 'settings' && <Settings tab={overlay.tab} subjectId={overlay.subjectId} onClose={closeOverlay} />}
      {overlay?.kind === 'quick' && <QuickAdd onClose={closeOverlay} />}
      {overlay?.kind === 'calendar' && <AddCalendar onClose={closeOverlay} />}
      {overlay?.kind === 'view' && <ViewEditor id={overlay.id} onClose={closeOverlay} />}
      {overlay?.kind === 'keys' && (
        <Modal title={t('Keyboard shortcuts')} onClose={closeOverlay}>
          <dl className="keys">
            {SHORTCUTS.map(([k, what]) => (
              <div key={k}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{t(what)}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
      {overlay?.kind === 'welcome' && (
        <Modal title={t('Welcome to Chroniq')} onClose={welcomed}>
          <p className="lead">{t('Your timetable, your progress, and an assistant that proposes while you decide.')}</p>
          <div className="templates">
            <button
              type="button"
              onClick={() => {
                localStorage.setItem('chroniq.welcomed', '1')
                setOverlay({ kind: 'calendar' })
              }}
            >
              <strong>
                <Rss size={15} /> {t('Add my timetable')}
              </strong>
              <span>{t('1024 NTNU, Google Calendar or any iCal link.')}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await api.loadDemo()
                welcomed()
              }}
            >
              <strong>
                <FlaskConical size={15} /> {t('Try the demo week')}
              </strong>
              <span>{t('Made-up data you can replace any time.')}</span>
            </button>
            <button type="button" onClick={welcomed}>
              <strong>
                <CalendarPlus size={15} /> {t('Start empty')}
              </strong>
              <span>{t('Press N to add your first event.')}</span>
            </button>
          </div>
        </Modal>
      )}
      <Toasts />
    </UiContext.Provider>
  )
}
