import { fullName } from '../../core/subjects'
import { Canvas } from './canvas/Canvas'
import { CalendarPlus, FlaskConical, Rss } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { inCalendar } from '../../core/proposals'
import { addDays, startOfWeek, weekdayOf } from '../../core/time'
import { shortcutText } from '../../core/shortcut'
import type { ViewKind } from '../../core/types'
import { UiContext, shiftDate, type Back, type SettingsTab, type Ui } from './app-context'
import { DayPeek } from './DayPeek'
import { Chat, type ChatRequest } from './chat/Chat'
import { Classes } from './Classes'
import { EventPanel } from './EventPanel'
import { Header } from './Header'
import { Home } from './home/Home'
import { focusTimer } from './home/focus-timer'
import { t } from './i18n'
import { LookPanel } from './LookPanel'
import { Notes, type NoteFocus } from './notes/Notes'
import { Search } from './notes/Search'
import { ProposalBar, proposalDay, sourceName } from './ProposalBar'
import { QuickAdd } from './QuickAdd'
import { Rail } from './Rail'
import { AddCalendar } from './settings/AddCalendar'
import { Settings } from './settings/Settings'
import { Sidebar } from './Sidebar'
import { api, useStore } from './store'
import { SubjectPage } from './SubjectPage'
import { Modal, Slide, Toasts, cx, inkOn } from './ui'
import { ViewEditor } from './ViewEditor'
import { Backdrop } from './Backdrop'
import { FIRST_PICTURE, ownPictureId, type PictureId } from '../../core/pictures'
import { pictureUrl, shadeFor } from './pictures'
import { AgendaView } from './views/AgendaView'
import { MonthView } from './views/MonthView'
import { TimeGrid } from './views/TimeGrid'

type Overlay =
  | { kind: 'settings'; tab?: SettingsTab; subjectId?: string }
  | { kind: 'quick' }
  | { kind: 'search' }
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
  ['1 2 3 4 5', 'Home, calendar, classes, Canvas, notes'],
  ['Ctrl+K', 'Search, or save a note'],
  ['Ctrl+I', 'Italic while writing, or the assistant'],
  ['Ctrl+Shift+N', 'New conversation'],
  ['Ctrl+B', 'Side bar in the calendar, or bold while writing'],
  ['E', 'Arrange the home screen'],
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
  const { doc, dispatch, tz, today, info, toast, pending, compare, dropNewEvent } = store
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [panel, setPanel] = useState<{ key: string; anchor?: DOMRect } | null>(null)
  const [request, setRequest] = useState<ChatRequest | null>(null)
  const { view, date, screen } = doc.ui
  // A note or to-do picked somewhere else, with the way back to where it was picked.
  const [noteFocus, setNoteFocus] = useState<NoteFocus | null>(null)
  const [find, setFind] = useState('')
  // The pile that is open: the headline says which, so it lives here and not on the page.
  const [pile, setPile] = useState(() => sessionStorage.getItem('pace.notesPile') ?? '')
  const choosePile = useCallback((id: string) => {
    sessionStorage.setItem('pace.notesPile', id)
    setPile(id)
  }, [])
  useEffect(() => {
    if (screen !== 'notes') (setNoteFocus(null), setFind(''))
  }, [screen])

  const [editing, setEditing] = useState(false)
  const [lookOpen, setLookOpen] = useState(false)
  const [ownPicture, setOwnPicture] = useState<{ id: string; url: string | null } | null>(null)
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
    const id = ownPictureId(look.picture)
    if (!id) return
    let current = true
    void api.ownPicture(id).then((url) => current && setOwnPicture({ id, url }))
    return () => {
      current = false
    }
  }, [look.picture])
  const ownId = ownPictureId(look.picture)
  // Undefined until a picture of the user's own is read. One that has gone missing falls back to a built-in one.
  const picture = !ownId ? pictureUrl(look.picture as PictureId) : ownPicture?.id === ownId ? (ownPicture.url ?? pictureUrl(FIRST_PICTURE)) : undefined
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
    api.setTitleBar({ symbolColor: dark || look.scene !== 'plain' ? '#FFFFFF' : '#17181B' })
  }, [dark, doc.settings.accent, look])
  useEffect(() => {
    if (!picture) return
    let current = true
    void shadeFor(!ownId ? (look.picture as PictureId) : ownPicture?.url ? { own: ownPicture.url } : FIRST_PICTURE)
      .catch(() => 0.35)
      .then((shade) => current && document.documentElement.style.setProperty('--headline-shade', shade.toFixed(2)))
    return () => {
      current = false
    }
  }, [picture])

  /** Before a panel moves the screen aside: event details would be left pointing at nothing. Leaving a field saves it. */
  const makeRoom = () => {
    if (!document.querySelector('.panel')) return
    ;(document.activeElement as HTMLElement | null)?.blur()
    setPanel(null)
  }

  // Where the sheet puts you back, worked out when a note is opened and not before.
  const cameFrom = useRef<() => Back>(() => ({ label: t('Desk'), go: () => setNoteFocus(null) }))
  cameFrom.current = () => {
    const s = doc.subjects.find((x) => overlay?.kind === 'subject' && x.id === overlay.id)
    if (s) return { label: fullName(s), go: () => setOverlay({ kind: 'subject', id: s.id }) }
    const name = { dashboard: 'Home', calendar: 'Calendar', classes: 'Classes', canvas: 'Canvas', notes: 'Desk' }[screen]
    return { label: t(name), go: () => (setNoteFocus(null), screen !== 'notes' && dispatch({ type: 'ui/update', patch: { screen } })) }
  }

  const ui: Ui = useMemo(
    () => ({
      openEvent: (key, anchor) => setPanel({ key, anchor }),
      openSettings: (tab, subjectId) => setOverlay({ kind: 'settings', tab, subjectId }),
      openQuickAdd: () => setOverlay({ kind: 'quick' }),
      openSearch: () => setOverlay({ kind: 'search' }),
      openNotes: (id, back) => {
        // The way back is read from where we stand, and only then does that window close:
        // otherwise the note opens behind the class page and nothing seems to happen.
        setNoteFocus({ id, ...(back ?? cameFrom.current()) })
        setOverlay(null)
        choosePile('')
        setFind('')
        dispatch({ type: 'ui/update', patch: { screen: 'notes' } })
      },
      openAddCalendar: () => setOverlay({ kind: 'calendar' }),
      openSubject: (id) => setOverlay({ kind: 'subject', id }),
      openDay: (day) => setOverlay({ kind: 'day', day }),
      editView: (id) => setOverlay({ kind: 'view', id }),
      askAssistant: (text, send = false, conversationId) => {
        makeRoom()
        dispatch({ type: 'ui/update', patch: { dockOpen: true } })
        setRequest({ text, send, conversationId })
      },
      goTo: (day, nextView) => dispatch({ type: 'ui/update', patch: { screen: 'calendar', date: day, ...(nextView ? { view: nextView } : {}) } })
    }),
    [dispatch, choosePile]
  )
  const closePanel = useCallback(() => setPanel(null), [])
  // A new event that nothing was written in goes away with its panel.
  useEffect(() => dropNewEvent(panel?.key), [panel, dropNewEvent])

  const { dockOpen, sidebarOpen } = doc.ui
  const closeChat = useCallback(() => {
    // Back to the page at once, so the next single key is a shortcut and not a letter.
    if (document.activeElement?.closest('.chat')) (document.activeElement as HTMLElement).blur()
    dispatch({ type: 'ui/update', patch: { dockOpen: false } })
  }, [dispatch])
  const toggleChat = () => (dockOpen ? closeChat() : ui.askAssistant(''))
  const toggleSide = () => {
    makeRoom()
    dispatch({ type: 'ui/update', patch: { sidebarOpen: !sidebarOpen } })
  }

  // ---- One-time wiring ----
  const breakMinutes = useRef(doc.settings.breakMinutes)
  breakMinutes.current = doc.settings.breakMinutes
  useEffect(() => {
    if (info.firstRun && !info.screenshotMode && !localStorage.getItem('pace.welcomed')) setOverlay({ kind: 'welcome' })
    focusTimer.onFinish((finished) => {
      if (finished.phase === 'focus') {
        api.dispatch({ type: 'focus/log', entry: { at: Date.now(), minutes: finished.minutes, ...(finished.subjectId ? { subjectId: finished.subjectId } : {}) } })
        try {
          new Notification(t('Focus round done'), { body: t('Time for a break.') })
        } catch {
          /* notifications are optional */
        }
        focusTimer.start('break', breakMinutes.current)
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
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('pace:proposal', { detail: n.proposalId })), 50)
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
    window.addEventListener('pace:proposal', on)
    return () => window.removeEventListener('pace:proposal', on)
  }, [doc, tz, view, dispatch, toast])

  /** The field that was emptied by hand: its own undo brings the words back. */
  const rubbedOut = useRef<EventTarget | null>(null)
  useEffect(() => {
    const on = (e: Event) => (rubbedOut.current = (e.target as HTMLInputElement).value === '' ? e.target : null)
    window.addEventListener('input', on, true)
    return () => window.removeEventListener('input', on, true)
  }, [])

  // ---- Keyboard ----
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      const typing = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
      const mod = e.ctrlKey || e.metaKey
      // A field has its own undo for what is written in it. A list, a switch or a field that was emptied by keeping its words has none.
      const words = el.tagName === 'TEXTAREA' || el.isContentEditable || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'color', 'button'].includes(el.type))
      const empty = !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : (el.textContent ?? '').trim())
      const ownUndo = words && (!empty || rubbedOut.current === el)
      if (mod && e.key.toLowerCase() === 'z' && !ownUndo) {
        e.preventDefault()
        return e.shiftKey ? api.redo() : api.undo()
      }
      if (mod && e.key.toLowerCase() === 'y' && !ownUndo) return api.redo()
      if (mod && e.key === ',') return setOverlay({ kind: 'settings' })
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (overlay && !['subject', 'day', 'keys', 'search'].includes(overlay.kind)) return
        makeRoom()
        return setOverlay(overlay?.kind === 'search' ? null : { kind: 'search' })
      }
      if (mod && !e.altKey && !e.repeat) {
        const pressed = e.key.toLowerCase()
        const chatKey = e.shiftKey ? pressed === 'n' : pressed === 'i'
        // Something to read steps aside for the chat. A form keeps the keyboard: what is typed in it would be lost.
        const reading = overlay && ['subject', 'day', 'keys'].includes(overlay.kind)
        if (chatKey && (!overlay || reading)) {
          e.preventDefault()
          setOverlay(null)
          if (pressed === 'n') return ui.askAssistant('', false, null)
          return overlay ? ui.askAssistant('') : toggleChat()
        }
        if (pressed === 'b' && !overlay && screen === 'calendar') {
          e.preventDefault()
          return toggleSide()
        }
      }
      if (e.key === 'Escape' && editing && !overlay && !panel) return setEditing(false)
      if (typing || mod || e.altKey || overlay || panel) return
      // On the desk, "/" is the way to the field that finds a note.
      if (e.key === '/' && screen === 'notes') {
        e.preventDefault()
        const field = document.querySelector<HTMLInputElement>('.finder input')
        return field && (field.focus(), field.select())
      }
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
        case '4':
          return dispatch({ type: 'ui/update', patch: { screen: 'canvas' } })
        case '5':
          // The number must not land in the field the screen opens with.
          e.preventDefault()
          return dispatch({ type: 'ui/update', patch: { screen: 'notes' } })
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
        case 'e':
        case 'E':
          return screen === 'dashboard' && setEditing(!editing)
        case '?':
          return setOverlay({ kind: 'keys' })
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [overlay, panel, editing, date, view, screen, today, ui, dispatch, dockOpen, sidebarOpen])

  const days = useMemo(() => {
    if (view === 'day') return [date]
    const start = startOfWeek(date, doc.settings.weekStart)
    const all = Array.from({ length: 7 }, (_, i) => addDays(start, i))
    return doc.settings.showWeekends ? all : all.filter((d) => ![0, 6].includes(weekdayOf(d)))
  }, [view, date, doc.settings.weekStart, doc.settings.showWeekends])

  const closeOverlay = () => setOverlay(null)
  const welcomed = () => {
    localStorage.setItem('pace.welcomed', '1')
    closeOverlay()
  }
  // While a proposal is on screen, everything that is not part of it steps back.
  const proposing = !compare && pending.some((p) => p.changes.some((c) => c.status === 'pending' && inCalendar(c)))
  const closeLook = useCallback(() => setLookOpen(false), [])

  return (
    <UiContext.Provider value={ui}>
      <Backdrop url={picture} scene={look.scene} />
      <div className={cx('app', info.platform === 'darwin' && 'mac')}>
        <Rail lookOpen={lookOpen} onLook={() => setLookOpen(!lookOpen)} onToggleSide={toggleSide} />
        <div className="deck">
          <Header editing={editing} onEdit={setEditing} onToggleChat={toggleChat} find={find} onFind={setFind} pile={pile} />
          <div className="panels">
            {screen === 'calendar' && (
              <Slide open={sidebarOpen} className="slide-side">
                <Sidebar />
              </Slide>
            )}
            <div className="stage">
              <main className={cx('screen', `screen-${screen}`)} key={screen}>
                {screen === 'dashboard' && <Home editing={editing} onEdit={setEditing} />}
                {screen === 'classes' && <Classes />}
                {screen === 'canvas' && <Canvas />}
                {screen === 'notes' && <Notes focus={noteFocus} find={find} onFind={setFind} pile={pile} onPile={choosePile} />}
                {screen === 'calendar' && (
                  <div className={cx('cal glass', proposing && 'proposing')}>
                    <ProposalBar />
                    <div className="view" key={view}>
                      {view === 'month' ? <MonthView /> : view === 'agenda' ? <AgendaView /> : <TimeGrid days={days} />}
                    </div>
                  </div>
                )}
              </main>
            </div>
            <Slide open={dockOpen} className="slide-chat">
              <Chat open={dockOpen} request={request} onTaken={() => setRequest(null)} onClose={closeChat} />
            </Slide>
          </div>
        </div>
      </div>
      {lookOpen && <LookPanel onClose={closeLook} />}

      {overlay?.kind === 'subject' && <SubjectPage id={overlay.id} onClose={closeOverlay} />}
      {overlay?.kind === 'day' && <DayPeek day={overlay.day} onClose={closeOverlay} />}
      {panel && <EventPanel key={panel.key} occKey={panel.key} anchor={panel.anchor} onClose={closePanel} />}
      {overlay?.kind === 'settings' && <Settings tab={overlay.tab} subjectId={overlay.subjectId} onClose={closeOverlay} />}
      {overlay?.kind === 'quick' && <QuickAdd onClose={closeOverlay} />}
      {overlay?.kind === 'search' && <Search onClose={closeOverlay} />}
      {overlay?.kind === 'calendar' && <AddCalendar onClose={closeOverlay} />}
      {overlay?.kind === 'view' && <ViewEditor id={overlay.id} onClose={closeOverlay} />}
      {overlay?.kind === 'keys' && (
        <Modal title={t('Keyboard shortcuts')} onClose={closeOverlay}>
          <dl className="keys">
            {[...SHORTCUTS, ...(doc.settings.capture.on ? [[shortcutText(doc.settings.capture.keys, info.platform), 'Write from any program']] : [])].map(([k, what]) => (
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
        <Modal title={t('Welcome to Pace')} onClose={welcomed}>
          <p className="lead">{t('Your timetable, your progress, and an assistant that proposes while you decide.')}</p>
          <div className="templates">
            <button
              type="button"
              onClick={() => {
                localStorage.setItem('pace.welcomed', '1')
                setOverlay({ kind: 'calendar' })
              }}
            >
              <strong>
                <Rss size={15} /> {t('Add my timetable')}
              </strong>
              <span>{t('Your school’s timetable, Google Calendar or any iCal link.')}</span>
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
