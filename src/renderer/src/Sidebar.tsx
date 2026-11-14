import { AlertCircle, CalendarDays, Eye, EyeOff, LayoutGrid, Maximize2, Pencil, Plus, RefreshCw, Rss } from 'lucide-react'
import { useState } from 'react'
import { useUi } from './app-context'
import { SideWidgets } from './dock/Dock'
import { t } from './i18n'
import { MiniMonth } from './MiniMonth'
import { api, useStore } from './store'
import { IconButton, colorVar, cx } from './ui'

function CalendarsTab() {
  const { doc, stats, activeView, dispatch } = useStore()
  const ui = useUi()
  const [refreshing, setRefreshing] = useState(false)
  const subscribed = doc.calendars.filter((c) => c.kind === 'subscribed')
  const local = doc.calendars.filter((c) => c.kind === 'local')
  const subjects = doc.subjects.filter((s) => !s.archived)
  const picked = activeView?.calendarIds ?? null

  const refresh = async () => {
    setRefreshing(true)
    await api.refreshFeeds()
    setRefreshing(false)
  }
  const shown = (c: (typeof doc.calendars)[number]) => (picked ? picked.includes(c.id) : c.visible)
  // A saved view with its own calendar list is what the switches edit while it is active.
  const toggle = (c: (typeof doc.calendars)[number]) => {
    if (picked && activeView) dispatch({ type: 'view/update', id: activeView.id, patch: { calendarIds: picked.includes(c.id) ? picked.filter((id) => id !== c.id) : [...picked, c.id] } })
    else dispatch({ type: 'calendar/update', id: c.id, patch: { visible: !c.visible } })
  }

  const row = (c: (typeof doc.calendars)[number]) => (
    <li key={c.id} className={cx('side-row', !shown(c) && 'off')} style={colorVar(c.color)}>
      <button type="button" className="side-toggle" role="checkbox" aria-checked={shown(c)} aria-label={t('Show {name}', { name: c.name })} onClick={() => toggle(c)}>
        <span className="side-dot" />
        <span className="side-name">{c.name}</span>
      </button>
      {c.lastError && (
        <span className="side-error" title={t('Could not update: {error} Showing the last copy.', { error: c.lastError })}>
          <AlertCircle size={14} />
        </span>
      )}
      <span className="side-eye">{shown(c) ? <Eye size={13} /> : <EyeOff size={13} />}</span>
    </li>
  )

  return (
    <div className="side-scroll">
      <div className="card side-card">
        <MiniMonth onPick={(day) => ui.goTo(day)} />
      </div>

      <section className="card side-card side-section">
        <header>
          <h2>{t('Views')}</h2>
          <IconButton label={t('New view')} onClick={() => ui.editView('new')}>
            <Plus size={15} />
          </IconButton>
        </header>
        <ul>
          <li className={cx('side-view', !activeView && 'on')}>
            <button type="button" onClick={() => dispatch({ type: 'ui/update', patch: { viewId: null } })}>
              {t('Everything')}
            </button>
          </li>
          {doc.views.map((v) => (
            <li key={v.id} className={cx('side-view', activeView?.id === v.id && 'on')}>
              <button type="button" onClick={() => dispatch({ type: 'ui/update', patch: { viewId: v.id } })}>
                {v.name}
              </button>
              <IconButton label={t('Edit view')} onClick={() => ui.editView(v.id)}>
                <Pencil size={13} />
              </IconButton>
            </li>
          ))}
        </ul>
      </section>

      <section className="card side-card side-section">
        <header>
          <h2>{t('My calendars')}</h2>
          <IconButton label={t('Add a calendar')} onClick={() => ui.openAddCalendar()}>
            <Plus size={15} />
          </IconButton>
        </header>
        <ul>{local.map(row)}</ul>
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
            <Rss size={14} /> {t('Add your timetable from 1024 or Google')}
          </button>
        )}
      </section>

      <section className="card side-card side-section">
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
                  <button type="button" onClick={() => ui.openSubject(s.id)} title={t('{reviewed} of {held} held lectures reviewed', { reviewed: st?.reviewed ?? 0, held: st?.held ?? 0 })}>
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
            <Plus size={14} /> {t('Add a subject')}
          </button>
        )}
      </section>
    </div>
  )
}

/** Left panel beside the calendar: a few widgets, or the calendars and subjects. */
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
        <IconButton label={t('Open the dashboard')} onClick={() => dispatch({ type: 'ui/update', patch: { screen: 'dashboard' } })}>
          <Maximize2 size={14} />
        </IconButton>
      </div>
      {tab === 'widgets' ? <SideWidgets /> : <CalendarsTab />}
    </aside>
  )
}
