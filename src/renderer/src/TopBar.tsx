import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, PanelLeft, Plus, Redo2, Settings as SettingsIcon, Sparkles, Undo2 } from 'lucide-react'
import { addDays, isoWeek, MONTHS, parseDayKey, startOfWeek } from '../../core/time'
import type { ViewKind } from '../../core/types'
import { shiftDate, useUi } from './app-context'
import { t } from './i18n'
import { api, useStore } from './store'
import { IconButton, Menu, Segmented, cx } from './ui'

export function viewTitle(view: ViewKind, date: string, weekStart: number): { main: string; sub?: string } {
  const p = parseDayKey(date)
  if (view === 'month') return { main: t(MONTHS[p.m - 1]), sub: String(p.y) }
  if (view === 'day') return { main: `${p.d} ${t(MONTHS[p.m - 1])}`, sub: String(p.y) }
  if (view === 'agenda') return { main: t('Agenda'), sub: `${t('from')} ${p.d} ${t(MONTHS[p.m - 1])}` }
  const a = parseDayKey(startOfWeek(date, weekStart))
  const b = parseDayKey(addDays(startOfWeek(date, weekStart), 6))
  const main = a.m === b.m ? `${a.d}–${b.d} ${t(MONTHS[a.m - 1])}` : `${a.d} ${t(MONTHS[a.m - 1]).slice(0, 3)} – ${b.d} ${t(MONTHS[b.m - 1]).slice(0, 3)}`
  return { main, sub: t('week {n}', { n: isoWeek(addDays(startOfWeek(date, weekStart), 3)) }) }
}

export function TopBar() {
  const { doc, today, undoLabel, redoLabel, dispatch, info, pending, activeView } = useStore()
  const ui = useUi()
  const { view, date, screen } = doc.ui
  const title = viewTitle(view, date, doc.settings.weekStart)
  const calendar = screen === 'calendar'
  const setScreen = (s: 'calendar' | 'dashboard') => dispatch({ type: 'ui/update', patch: { screen: s } })

  return (
    <header className={cx('topbar', info.platform === 'darwin' && 'mac')}>
      <span className="wordmark" aria-label="Chroniq">
        chroni<b>q</b>
      </span>
      <div className="screens" role="tablist" aria-label={t('Screen')}>
        <button type="button" role="tab" aria-selected={calendar} className={cx(calendar && 'on')} onClick={() => setScreen('calendar')} title={t('Calendar (1)')}>
          <CalendarDays size={15} /> {t('Calendar')}
        </button>
        <button type="button" role="tab" aria-selected={!calendar} className={cx(!calendar && 'on')} onClick={() => setScreen('dashboard')} title={t('Dashboard (2)')}>
          <LayoutGrid size={15} /> {t('Dashboard')}
        </button>
      </div>

      {calendar && (
        <>
          <IconButton label={t('Show or hide the side panel')} onClick={() => dispatch({ type: 'ui/update', patch: { sidebarOpen: !doc.ui.sidebarOpen } })} active={doc.ui.sidebarOpen}>
            <PanelLeft size={17} />
          </IconButton>
          <div className="topbar-nav">
            <IconButton label={t('Previous')} onClick={() => ui.goTo(shiftDate(date, view, -1))}>
              <ChevronLeft size={18} />
            </IconButton>
            <button type="button" className="btn quiet" onClick={() => ui.goTo(today)} title={t('Go to today (T)')}>
              {t('Today')}
            </button>
            <IconButton label={t('Next')} onClick={() => ui.goTo(shiftDate(date, view, 1))}>
              <ChevronRight size={18} />
            </IconButton>
          </div>
          <h1 className="topbar-title">
            {title.main} {title.sub && <span>{title.sub}</span>}
          </h1>
        </>
      )}
      <div className="topbar-space" />
      {calendar && (
        <>
          <Menu
            label={t('Saved views')}
            buttonClass={cx('view-pick', activeView && 'on')}
            items={[
              { label: t('Everything'), onSelect: () => dispatch({ type: 'ui/update', patch: { viewId: null } }), checked: !activeView },
              ...doc.views.map((v) => ({ label: v.name, onSelect: () => dispatch({ type: 'ui/update', patch: { viewId: v.id } }), checked: activeView?.id === v.id })),
              ...(activeView ? [{ label: t('Edit this view…'), onSelect: () => ui.editView(activeView.id) }] : []),
              { label: t('New view…'), onSelect: () => ui.editView('new') }
            ]}
          >
            {activeView?.name ?? t('Everything')} <ChevronDown size={14} />
          </Menu>
          <Segmented
            label={t('View')}
            value={view}
            onChange={(v) => dispatch({ type: 'ui/update', patch: { view: v } })}
            options={[
              { value: 'day', label: t('Day') },
              { value: 'week', label: t('Week') },
              { value: 'month', label: t('Month') },
              { value: 'agenda', label: t('Agenda') }
            ]}
          />
        </>
      )}
      <button type="button" className="quick-btn" onClick={() => ui.openQuickAdd()} title={t('Add an event by typing (N)')}>
        <Plus size={15} />
        <span>{t('Add')}</span>
        <kbd>N</kbd>
      </button>
      <IconButton label={undoLabel ? t('Undo: {what} (Ctrl+Z)', { what: t(undoLabel).toLowerCase() }) : t('Nothing to undo')} onClick={() => undoLabel && api.undo()} className={undoLabel ? '' : 'disabled'}>
        <Undo2 size={16} />
      </IconButton>
      <IconButton label={redoLabel ? t('Redo: {what} (Ctrl+Shift+Z)', { what: t(redoLabel).toLowerCase() }) : t('Nothing to redo')} onClick={() => redoLabel && api.redo()} className={redoLabel ? '' : 'disabled'}>
        <Redo2 size={16} />
      </IconButton>
      <IconButton label={t('Settings (Ctrl+,)')} onClick={() => ui.openSettings()}>
        <SettingsIcon size={16} />
      </IconButton>
      <IconButton label={t('Show or hide the assistant (C)')} onClick={() => dispatch({ type: 'ui/update', patch: { dockOpen: !doc.ui.dockOpen } })} active={doc.ui.dockOpen} className={cx('assistant-toggle', pending.length > 0 && !doc.ui.dockOpen && 'has-dot')}>
        <Sparkles size={17} />
      </IconButton>
    </header>
  )
}
