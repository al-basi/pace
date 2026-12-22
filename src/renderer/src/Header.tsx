// The top of every screen: one sentence that says where you stand, and the
// controls that belong to the screen. It is also the window's drag area.

import { ChevronDown, ChevronLeft, ChevronRight, ListFilter, Plus, Sparkles } from 'lucide-react'
import { canvasHeadline } from '../../core/canvas'
import { classesHeadline, homeHeadline } from '../../core/headline'
import { MONTHS, addDays, fmtDayLong, isoWeek, parseDayKey, startOfWeek } from '../../core/time'
import type { Scene, ViewKind } from '../../core/types'
import { shiftDate, useUi } from './app-context'
import { useCanvas } from './canvas/use-canvas'
import { t } from './i18n'
import { useStore } from './store'
import { IconButton, Menu, Segmented, cx } from './ui'

function calendarHeadline(view: ViewKind, date: string, weekStart: number): { fact: string; next: string } {
  const p = parseDayKey(date)
  if (view === 'month') return { fact: `${t(MONTHS[p.m - 1])}.`, next: `${p.y}.` }
  if (view === 'day') return { fact: `${t(MONTHS[p.m - 1])}.`, next: `${fmtDayLong(date).split(' ').slice(0, 2).join(' ')}.` }
  const start = startOfWeek(date, weekStart)
  const a = parseDayKey(start)
  const b = parseDayKey(addDays(start, 6))
  const months = a.m === b.m ? t(MONTHS[a.m - 1]) : [a, b].map((d) => t(MONTHS[d.m - 1]).slice(0, 3)).join(' – ')
  return { fact: `${months}.`, next: view === 'agenda' ? t('What is coming up.') : `${t('Week {n}', { n: isoWeek(addDays(start, 3)) })}.` }
}

export const SCENES: { value: Scene; label: string }[] = [
  { value: 'dawn', label: 'Dawn' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'blue', label: 'Blue hour' },
  { value: 'night', label: 'Night' }
]

export function SceneSwitch() {
  const { doc, dispatch } = useStore()
  const { look } = doc.settings
  return <Segmented label={t('Scene')} value={look.scene} onChange={(scene) => dispatch({ type: 'settings/update', patch: { look: { ...look, scene } } })} options={SCENES.map((s) => ({ ...s, label: t(s.label) }))} />
}

export function Header({ editing, onEdit }: { editing: boolean; onEdit(on: boolean): void }) {
  const { doc, visible, now, tz, today, dispatch, pending, activeView } = useStore()
  const ui = useUi()
  const canvas = useCanvas()
  const { screen, view, date, dockOpen, sidebarOpen } = doc.ui
  const { fact, next } = screen === 'calendar' ? calendarHeadline(view, date, doc.settings.weekStart) : screen === 'classes' ? classesHeadline(doc.subjects, now, tz) : screen === 'canvas' ? canvasHeadline(canvas, doc, now) : homeHeadline(visible.filter((o) => !('ghost' in o && o.ghost)), doc.subjects, now, tz)

  return (
    <header className="top">
      <div className="top-text">
        <p>{fmtDayLong(today)}</p>
        <h1>
          <b>{fact}</b> {next}
        </h1>
      </div>
      <div className="top-actions">
        {screen === 'dashboard' && (
          <>
            <div className="scenes">
              <SceneSwitch />
            </div>
            <button type="button" className="btn glass" aria-pressed={editing} onClick={() => onEdit(!editing)}>
              {editing ? t('Done') : t('Arrange')}
            </button>
          </>
        )}
        {screen === 'calendar' && (
          <>
            <div className="stepper glass">
              <IconButton label={t('Previous')} onClick={() => ui.goTo(shiftDate(date, view, -1))}>
                <ChevronLeft size={17} />
              </IconButton>
              <button type="button" onClick={() => ui.goTo(today)} title={t('Go to today (T)')}>
                {t('Today')}
              </button>
              <IconButton label={t('Next')} onClick={() => ui.goTo(shiftDate(date, view, 1))}>
                <ChevronRight size={17} />
              </IconButton>
            </div>
            <Segmented
              label={t('View')}
              value={view}
              onChange={(v) => dispatch({ type: 'ui/update', patch: { view: v } })}
              options={[
                { value: 'month', label: t('Month') },
                { value: 'week', label: t('Week') },
                { value: 'day', label: t('Day') },
                { value: 'agenda', label: t('List') }
              ]}
            />
            <Menu
              label={t('Saved views')}
              buttonClass={cx('btn glass', activeView && 'on')}
              items={[
                { label: t('Everything'), onSelect: () => dispatch({ type: 'ui/update', patch: { viewId: null } }), checked: !activeView },
                ...doc.views.map((v) => ({ label: v.name, onSelect: () => dispatch({ type: 'ui/update', patch: { viewId: v.id } }), checked: activeView?.id === v.id })),
                ...(activeView ? [{ label: t('Edit this view…'), onSelect: () => ui.editView(activeView.id) }] : []),
                { label: t('New view…'), onSelect: () => ui.editView('new') }
              ]}
            >
              {activeView?.name ?? t('Everything')} <ChevronDown size={14} />
            </Menu>
            <IconButton label={t('Calendars and classes')} className="glass round" active={sidebarOpen} onClick={() => dispatch({ type: 'ui/update', patch: { sidebarOpen: !sidebarOpen } })}>
              <ListFilter size={16} />
            </IconButton>
          </>
        )}
        {screen === 'classes' && (
          <button type="button" className="btn glass" onClick={() => ui.openSettings('subjects', 'new')}>
            <Plus size={15} /> {t('Class')}
          </button>
        )}
        {screen !== 'classes' && (
          <IconButton label={t('Add an event by typing (N)')} className="glass round quick-btn" onClick={() => ui.openQuickAdd()}>
            <Plus size={17} />
          </IconButton>
        )}
        {!dockOpen && (
          <button type="button" className={cx('btn primary ask', pending.length > 0 && 'has-dot')} onClick={() => ui.askAssistant('')} title={t('Open the assistant (C)')}>
            <Sparkles size={15} /> {t('Ask')}
          </button>
        )}
      </div>
    </header>
  )
}
