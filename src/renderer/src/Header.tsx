// The top of every screen: one sentence that says where you stand, and the
// controls that belong to the screen. It is also the window's drag area.

import { fullName } from '../../core/subjects'
import { ChevronDown, ChevronLeft, ChevronRight, Plus, Search, Sparkles, X } from 'lucide-react'
import { canvasHeadline } from '../../core/canvas'
import { LOOSE, findNotes, pileOf } from '../../core/desk'
import { classesHeadline, findHeadline, homeHeadline, notesHeadline, pileHeadline } from '../../core/headline'
import { MONTHS, addDays, fmtDayLong, isoWeek, parseDayKey, startOfWeek } from '../../core/time'
import { hasTopic } from '../../core/notes'
import type { Doc, Note, ViewKind } from '../../core/types'
import { useMemo } from 'react'
import { shiftDate, useUi } from './app-context'
import { openToday, useDues } from './views/due'
import { CanvasUpdate } from './canvas/CanvasStatus'
import { useCanvas } from './canvas/use-canvas'
import { t } from './i18n'
import { api, useStore } from './store'
import { IconButton, Menu, Segmented, cx } from './ui'
import { useUpdate } from './use-update'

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

/** The headline of one pile: a class, a #topic, or what belongs to no class. */
function deskHeadline(doc: Doc, pile: string, now: number, tz: string): { fact: string; next: string } {
  const s = doc.subjects.find((x) => x.id === pile && !x.archived)
  const notes = doc.notes.filter((n) => (pile.startsWith('#') ? hasTopic(n.text, pile.slice(1)) : pileOf(n, doc.subjects) === pile))
  return pileHeadline(s ? fullName(s) : LOOSE[pile] ? t(LOOSE[pile]) : pile, notes.length, s?.examAt, now, tz)
}

export function Header({ editing, onEdit, onToggleChat, find, onFind, pile }: { editing: boolean; onEdit(on: boolean): void; onToggleChat(): void; find: string; onFind(q: string): void; pile: string }) {
  const { doc, visible, now, tz, today, dispatch, pending, activeView, nextOf } = useStore()
  const ui = useUi()
  const canvas = useCanvas()
  const update = useUpdate()
  const { screen, view, date, dockOpen } = doc.ui
  const dues = useDues()
  // The same words the desk works from, so the headline says what is on it.
  const looking = screen === 'notes' && !!find.trim()
  // A chosen class narrows the desk, so it narrows the count as well: a headline that says
  // two notes over a desk that says it found none is worse than no headline at all.
  const inPile = (n: Note) => !pile || pile.startsWith('#') || pileOf(n, doc.subjects) === pile
  const found = useMemo(() => (looking ? findNotes(find, doc.notes, doc.subjects, now).filter((f) => inPile(f.note)).length : 0), [looking, find, doc.notes, doc.subjects, now, pile])
  const openPile = screen === 'notes' && !looking && pile ? deskHeadline(doc, pile, now, tz) : null
  const { fact, next } = looking ? findHeadline(found) : (openPile ?? (screen === 'calendar' ? calendarHeadline(view, date, doc.settings.weekStart) : screen === 'classes' ? classesHeadline(doc.subjects, now, tz) : screen === 'canvas' ? canvasHeadline(canvas, doc, now) : screen === 'notes' ? notesHeadline(doc, now, tz, nextOf, doc.settings.hour12) : homeHeadline(visible.filter((o) => !('ghost' in o && o.ghost)), doc.subjects, now, tz, openToday(dues, today))))

  return (
    <header className="top">
      <div className="top-text">
        <p>{fmtDayLong(today)}</p>
        <h1>
          <b>{fact}</b> {next}
        </h1>
      </div>
      <div className="top-actions">
        {update.state === 'ready' && (
          <button type="button" className="btn glass update-btn" title={t('Pace {version} is ready. Restarts the app.', { version: update.version })} onClick={() => api.installUpdate()}>
            {t('Restart to update')}
          </button>
        )}
        {screen === 'dashboard' && (
          <button type="button" className="btn glass" aria-pressed={editing} title={t('Arrange your widgets (E)')} onClick={() => onEdit(!editing)}>
            {editing ? t('Done') : t('Arrange')}
          </button>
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
          </>
        )}
        {screen === 'classes' && (
          <button type="button" className="btn glass" onClick={() => ui.openSettings('subjects', 'new')}>
            <Plus size={15} /> {t('Class')}
          </button>
        )}
        {screen === 'canvas' && canvas?.connection && <CanvasUpdate view={canvas} className="glass" />}
        {screen === 'notes' && (
          <div className={cx('finder glass', find && 'has')}>
            <Search size={16} />
            <input value={find} spellCheck={false} placeholder={t('Find a note')} aria-label={t('Find a note')} onChange={(e) => onFind(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && find && (e.stopPropagation(), onFind(''))} />
            {find ? (
              <IconButton label={t('Clear')} onClick={() => onFind('')}>
                <X size={15} />
              </IconButton>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
        )}
        {screen !== 'classes' && (
          <IconButton label={t('Add an event by typing (N)')} className="glass round quick-btn" onClick={() => ui.openQuickAdd()}>
            <Plus size={17} />
          </IconButton>
        )}
        <button type="button" className={cx('btn ask', dockOpen ? 'glass' : 'primary', pending.length > 0 && 'has-dot')} aria-pressed={dockOpen} onClick={onToggleChat} title={dockOpen ? t('Close the assistant (Ctrl+I)') : t('Open the assistant (Ctrl+I)')}>
          <Sparkles size={15} /> {t('Ask')}
        </button>
      </div>
    </header>
  )
}
