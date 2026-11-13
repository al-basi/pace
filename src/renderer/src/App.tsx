import { CalendarPlus, FlaskConical, Rss } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { addDays, startOfWeek, weekdayOf } from '../../core/time'
import type { ViewKind } from '../../core/types'
import { UiContext, shiftDate, type SettingsTab, type Ui } from './app-context'
import { Dock } from './dock/Dock'
import type { ChatDraft } from './dock/Chat'
import { focusTimer } from './dock/focus-timer'
import { EventPanel } from './EventPanel'
import { t } from './i18n'
import { ProposalBar, proposalDay, sourceName } from './ProposalBar'
import { QuickAdd } from './QuickAdd'
import { AddCalendar } from './settings/AddCalendar'
import { Settings } from './settings/Settings'
import { Sidebar } from './Sidebar'
import { api, useStore } from './store'
import { TopBar } from './TopBar'
import { Modal, Toasts, cx } from './ui'
import { AgendaView } from './views/AgendaView'
import { MonthView } from './views/MonthView'
import { TimeGrid } from './views/TimeGrid'

type Overlay = { kind: 'settings'; tab?: SettingsTab; subjectId?: string } | { kind: 'quick' } | { kind: 'calendar' } | { kind: 'welcome' } | { kind: 'keys' } | null

const SHORTCUTS: [string, string][] = [
  ['N', 'Add an event by typing'],
  ['T', 'Go to today'],
  ['← →', 'Previous and next'],
  ['D W M A', 'Day, week, month, agenda'],
  ['C', 'Open the assistant'],
  ['Ctrl+Z', 'Undo'],
  ['Ctrl+Shift+Z', 'Redo'],
  ['Ctrl+,', 'Settings'],
  ['Enter', 'Open the focused event'],
  ['Space', 'Tick off the focused event'],
  ['Esc', 'Close what is open'],
  ['?', 'Show this list']
]

export function App() {
  const store = useStore()
  const { doc, dispatch, tz, today, info, toast } = store
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [panel, setPanel] = useState<{ key: string; anchor?: DOMRect } | null>(null)
  const [draft, setDraft] = useState<ChatDraft | null>(null)
  const { view, date } = doc.ui

  // ---- Theme ----
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = () => setSystemDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const dark = doc.settings.theme === 'dark' || (doc.settings.theme === 'system' && systemDark)
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = dark ? 'dark' : 'light'
    root.dataset.palette = doc.settings.palette
    const css = getComputedStyle(root)
    api.setTitleBar({ color: css.getPropertyValue('--paper').trim(), symbolColor: css.getPropertyValue('--muted').trim() })
  }, [dark, doc.settings.palette])

  const ui: Ui = useMemo(
    () => ({
      openEvent: (key, anchor) => setPanel({ key, anchor }),
      openSettings: (tab, subjectId) => setOverlay({ kind: 'settings', tab, subjectId }),
      openQuickAdd: () => setOverlay({ kind: 'quick' }),
      openAddCalendar: () => setOverlay({ kind: 'calendar' }),
      askAssistant: (text, send = false) => {
        dispatch({ type: 'ui/update', patch: { dockOpen: true, dockTab: 'assistant' } })
        setDraft({ text, send, nonce: Date.now() })
      },
      goTo: (day, nextView) => dispatch({ type: 'ui/update', patch: { date: day, ...(nextView ? { view: nextView } : {}) } })
    }),
    [dispatch]
  )
  const closePanel = useCallback(() => setPanel(null), [])

  // ---- One-time wiring ----
  useEffect(() => {
    if (info.firstRun && !info.screenshotMode && !localStorage.getItem('pensum.welcomed')) setOverlay({ kind: 'welcome' })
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
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('pensum:proposal', { detail: n.proposalId })), 50)
    })
  }, [])
  useEffect(() => {
    const on = (e: Event) => {
      const p = doc.proposals.find((x) => x.id === (e as CustomEvent).detail)
      if (!p) return
      toast(t('New proposal from {who}', { who: sourceName(p.source) }))
      const day = proposalDay(p, doc, tz)
      if (day) dispatch({ type: 'ui/update', patch: { date: day, view: view === 'month' || view === 'agenda' ? 'week' : view } })
    }
    window.addEventListener('pensum:proposal', on)
    return () => window.removeEventListener('pensum:proposal', on)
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
      if (typing || mod || e.altKey || overlay || panel) return
      const setView = (v: ViewKind) => dispatch({ type: 'ui/update', patch: { view: v } })
      switch (e.key) {
        case 'n':
        case 'N':
          e.preventDefault()
          return setOverlay({ kind: 'quick' })
        case 't':
        case 'T':
          return ui.goTo(today)
        case 'ArrowLeft':
        case 'k':
          return ui.goTo(shiftDate(date, view, -1))
        case 'ArrowRight':
        case 'j':
          return ui.goTo(shiftDate(date, view, 1))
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
  }, [overlay, panel, date, view, today, ui, dispatch])

  const days = useMemo(() => {
    if (view === 'day') return [date]
    const start = startOfWeek(date, doc.settings.weekStart)
    const all = Array.from({ length: 7 }, (_, i) => addDays(start, i))
    return doc.settings.showWeekends ? all : all.filter((d) => ![0, 6].includes(weekdayOf(d)))
  }, [view, date, doc.settings.weekStart, doc.settings.showWeekends])

  const closeOverlay = () => setOverlay(null)
  const welcomed = () => {
    localStorage.setItem('pensum.welcomed', '1')
    closeOverlay()
  }

  return (
    <UiContext.Provider value={ui}>
      <div className={cx('app', !doc.ui.sidebarOpen && 'no-sidebar', !doc.ui.dockOpen && 'no-dock')}>
        <TopBar />
        {doc.ui.sidebarOpen && <Sidebar />}
        <main className="main">
          <ProposalBar />
          <div className="view" key={view}>
            {view === 'month' ? <MonthView /> : view === 'agenda' ? <AgendaView /> : <TimeGrid days={days} />}
          </div>
        </main>
        {doc.ui.dockOpen && <Dock draft={draft} />}
      </div>

      {panel && <EventPanel key={panel.key} occKey={panel.key} anchor={panel.anchor} onClose={closePanel} />}
      {overlay?.kind === 'settings' && <Settings tab={overlay.tab} subjectId={overlay.subjectId} onClose={closeOverlay} />}
      {overlay?.kind === 'quick' && <QuickAdd onClose={closeOverlay} />}
      {overlay?.kind === 'calendar' && <AddCalendar onClose={closeOverlay} />}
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
        <Modal title={t('Welcome to Pensum')} onClose={welcomed}>
          <p className="lead">{t('A calendar built around your studies. Bring in your timetable, tick off lectures as you review them, and let your own AI assistant propose a plan that you approve.')}</p>
          <div className="templates">
            <button
              type="button"
              onClick={() => {
                localStorage.setItem('pensum.welcomed', '1')
                setOverlay({ kind: 'calendar' })
              }}
            >
              <strong>
                <Rss size={15} /> {t('Add my timetable')}
              </strong>
              <span>{t('Subscribe to 1024 NTNU, Google Calendar or any iCal link.')}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await api.loadDemo()
                welcomed()
              }}
            >
              <strong>
                <FlaskConical size={15} /> {t('Look around with demo data')}
              </strong>
              <span>{t('A made-up NTNU week. Replace it with your own whenever you like.')}</span>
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
