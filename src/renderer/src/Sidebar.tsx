import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, Eye, EyeOff, LayoutGrid, Plus, RefreshCw, Rss } from 'lucide-react'
import { useMemo, useState } from 'react'
import { addDays, addMonths, dayKey, MONTHS, parseDayKey, startOfMonth, startOfWeek, weekdayOf, WEEKDAYS } from '../../core/time'
import { useUi } from './app-context'
import { WidgetList } from './dock/Dock'
import { t } from './i18n'
import { api, useStore } from './store'
import { IconButton, colorVar, cx } from './ui'

function MiniMonth() {
  const { doc, visible, tz, today } = useStore()
  const ui = useUi()
  const [cursor, setCursor] = useState(startOfMonth(doc.ui.date))
  const [followed, setFollowed] = useState(doc.ui.date)
  // Follow the main view when it moves to another month.
  if (followed !== doc.ui.date) {
    setFollowed(doc.ui.date)
    if (startOfMonth(doc.ui.date) !== cursor) setCursor(startOfMonth(doc.ui.date))
  }
  const start = startOfWeek(cursor, doc.settings.weekStart)
  const { y, m } = parseDayKey(cursor)
  const busy = useMemo(() => {
    const set = new Set<string>()
    for (const o of visible) set.add(dayKey(o.start, tz))
    return set
  }, [visible, tz])
  const selectedWeek = doc.ui.view === 'week' || doc.ui.view === 'agenda' ? startOfWeek(doc.ui.date, doc.settings.weekStart) : null

  return (
    <div className="mini">
      <div className="mini-head">
        <span>
          {t(MONTHS[m - 1])} {y}
        </span>
        <IconButton label={t('Previous month')} onClick={() => setCursor(addMonths(cursor, -1))}>
          <ChevronLeft size={15} />
        </IconButton>
        <IconButton label={t('Next month')} onClick={() => setCursor(addMonths(cursor, 1))}>
          <ChevronRight size={15} />
        </IconButton>
      </div>
      <div className="mini-grid">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <span key={i} className="mini-dow">
            {t(WEEKDAYS[weekdayOf(addDays(start, i))]).slice(0, 1)}
          </span>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const day = addDays(start, i)
          const inWeek = selectedWeek !== null && startOfWeek(day, doc.settings.weekStart) === selectedWeek
          return (
            <button
              key={day}
              type="button"
              className={cx('mini-day', parseDayKey(day).m !== m && 'other', day === today && 'today', (doc.ui.view === 'day' || doc.ui.view === 'month') && day === doc.ui.date && 'selected', inWeek && 'in-week', busy.has(day) && 'busy')}
              onClick={() => ui.goTo(day)}
              aria-label={day}
            >
              {parseDayKey(day).d}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function CalendarsTab() {
  const { doc, stats, dispatch } = useStore()
  const ui = useUi()
  const [refreshing, setRefreshing] = useState(false)
  const subscribed = doc.calendars.filter((c) => c.kind === 'subscribed')
  const local = doc.calendars.filter((c) => c.kind === 'local')
  const subjects = doc.subjects.filter((s) => !s.archived)

  const refresh = async () => {
    setRefreshing(true)
    await api.refreshFeeds()
    setRefreshing(false)
  }

  const row = (c: (typeof doc.calendars)[number]) => (
    <li key={c.id} className={cx('side-row', !c.visible && 'off')} style={colorVar(c.color)}>
      <button type="button" className="side-toggle" role="checkbox" aria-checked={c.visible} aria-label={t('Show {name}', { name: c.name })} onClick={() => dispatch({ type: 'calendar/update', id: c.id, patch: { visible: !c.visible } })}>
        <span className="side-dot" />
        <span className="side-name">{c.name}</span>
      </button>
      {c.lastError && (
        <span className="side-error" title={t('Could not update: {error} Showing the last copy.', { error: c.lastError })}>
          <AlertCircle size={14} />
        </span>
      )}
      <span className="side-eye">{c.visible ? <Eye size={13} /> : <EyeOff size={13} />}</span>
    </li>
  )

  return (
    <div className="side-scroll">
      <div className="side-card">
        <MiniMonth />
      </div>

      <section className="side-section side-card">
        <header>
          <h2>{t('My calendars')}</h2>
          <IconButton label={t('Add a calendar')} onClick={() => ui.openAddCalendar()}>
            <Plus size={15} />
          </IconButton>
        </header>
        <ul>{local.map(row)}</ul>
      </section>

      <section className="side-section side-card">
        <header>
          <h2>{t('Subscribed')}</h2>
          {subscribed.length > 0 && (
            <IconButton label={t('Update subscribed calendars now')} onClick={refresh} className={cx(refreshing && 'spin')}>
              <RefreshCw size={14} />
            </IconButton>
          )}
        </header>
        {subscribed.length ? (
          <ul>{subscribed.map(row)}</ul>
        ) : (
          <button type="button" className="side-empty" onClick={() => ui.openAddCalendar()}>
            <Rss size={14} /> {t('Add your timetable from 1024 or Google Calendar')}
          </button>
        )}
      </section>

      <section className="side-section side-card">
        <header>
          <h2>{t('Subjects')}</h2>
          <IconButton label={t('Add a subject')} onClick={() => ui.openSettings('subjects', 'new')}>
            <Plus size={15} />
          </IconButton>
        </header>
        {subjects.length ? (
          <ul>
            {subjects.map((s) => {
              const st = stats.get(s.id)
              const pct = st && st.held ? Math.round((st.reviewed / Math.max(st.held, 1)) * 100) : 0
              return (
                <li key={s.id} className="side-subject" style={colorVar(s.color)}>
                  <button type="button" onClick={() => ui.openSettings('subjects', s.id)} title={t('{reviewed} of {held} held lectures reviewed', { reviewed: st?.reviewed ?? 0, held: st?.held ?? 0 })}>
                    <span className="side-emoji">{s.emoji ?? s.code.slice(0, 1)}</span>
                    <span className="side-subject-text">
                      <span className="side-name">{s.code}</span>
                      <span className="side-sub">{s.name}</span>
                    </span>
                    {st && st.backlog.length > 0 ? <span className="side-debt">{st.backlog.length}</span> : st && st.held > 0 ? <span className="side-ok">✓</span> : null}
                    <span className="side-meter">
                      <span style={{ width: `${pct}%` }} />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <button type="button" className="side-empty" onClick={() => ui.openSettings('subjects', 'new')}>
            <Plus size={14} /> {t('Add a subject to track lectures and exams')}
          </button>
        )}
      </section>
    </div>
  )
}

/** Left panel: widgets, or the calendars and subjects. */
export function LeftPanel() {
  const { doc, dispatch } = useStore()
  const tab = doc.ui.dockTab
  return (
    <aside className="left" aria-label={t('Widgets and calendars')}>
      <div className="left-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'widgets'} className={cx(tab === 'widgets' && 'on')} onClick={() => dispatch({ type: 'ui/update', patch: { dockTab: 'widgets' } })}>
          <LayoutGrid size={14} /> {t('Widgets')}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'calendars'} className={cx(tab === 'calendars' && 'on')} onClick={() => dispatch({ type: 'ui/update', patch: { dockTab: 'calendars' } })}>
          <CalendarDays size={14} /> {t('Calendars')}
        </button>
      </div>
      {tab === 'widgets' ? <WidgetList /> : <CalendarsTab />}
    </aside>
  )
}
