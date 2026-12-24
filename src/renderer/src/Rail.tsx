// The narrow strip on the left: where you are, and the few things that apply everywhere.

import { CalendarDays, GraduationCap, House, NotebookPen, PanelLeft, Redo2, Search, Settings as SettingsIcon, SwatchBook, Undo2 } from 'lucide-react'
import type { Screen } from '../../core/types'
import { useUi } from './app-context'
import { CanvasLogo } from './canvas/CanvasLogo'
import { useUnread } from './canvas/use-canvas'
import { t } from './i18n'
import { Logo } from './Logo'
import { api, useStore } from './store'
import { cx } from './ui'

const SCREENS: { id: Screen; label: string; key: string; Icon: typeof House | typeof CanvasLogo }[] = [
  { id: 'dashboard', label: 'Home', key: '1', Icon: House },
  { id: 'calendar', label: 'Calendar', key: '2', Icon: CalendarDays },
  { id: 'classes', label: 'Classes', key: '3', Icon: GraduationCap },
  { id: 'canvas', label: 'Canvas', key: '4', Icon: CanvasLogo },
  { id: 'notes', label: 'Notes', key: '5', Icon: NotebookPen }
]

export function Rail({ lookOpen, onLook, onToggleSide }: { lookOpen: boolean; onLook(): void; onToggleSide(): void }) {
  const { doc, undoLabel, redoLabel, dispatch } = useStore()
  const ui = useUi()
  const unread = useUnread()
  const undoText = undoLabel ? t('Undo: {what} (Ctrl+Z)', { what: t(undoLabel).toLowerCase() }) : t('Nothing to undo')
  const redoText = redoLabel ? t('Redo: {what} (Ctrl+Shift+Z)', { what: t(redoLabel).toLowerCase() }) : t('Nothing to redo')
  return (
    <nav className="rail glass" aria-label={t('Screens')}>
      <span className="logo">
        <Logo />
      </span>
      {SCREENS.map(({ id, label, key, Icon }) => (
        <button key={id} type="button" className={cx(doc.ui.screen === id && 'on')} aria-current={doc.ui.screen === id ? 'page' : undefined} aria-label={id === 'canvas' && unread ? t('Canvas, {n} unread', { n: unread }) : t(label)} title={`${t(label)} (${key})`} onClick={() => dispatch({ type: 'ui/update', patch: { screen: id } })}>
          <Icon size={18} />
          {id === 'canvas' && unread > 0 && <i className="rail-count">{unread > 99 ? '99+' : unread}</i>}
        </button>
      ))}
      <span className="rail-space" />
      {/* First in its group, so nothing else moves when it comes and goes. */}
      {doc.ui.screen === 'calendar' && (
        <button type="button" className={cx('side-btn', doc.ui.sidebarOpen && 'open')} aria-label={t('Side bar')} title={t('Side bar (Ctrl+B)')} aria-pressed={doc.ui.sidebarOpen} onClick={onToggleSide}>
          <PanelLeft size={18} />
        </button>
      )}
      <button type="button" className="search-btn" aria-label={t('Search')} title={t('Search (Ctrl+K)')} onClick={() => ui.openSearch()}>
        <Search size={18} />
      </button>
      <button type="button" aria-label={undoText} title={undoText} disabled={!undoLabel} onClick={() => api.undo()}>
        <Undo2 size={17} />
      </button>
      <button type="button" aria-label={redoText} title={redoText} disabled={!redoLabel} onClick={() => api.redo()}>
        <Redo2 size={17} />
      </button>
      <button type="button" className={cx('look-btn', lookOpen && 'on')} aria-label={t('Change the look')} title={t('Change the look')} aria-expanded={lookOpen} onClick={onLook}>
        <SwatchBook size={18} />
      </button>
      <button type="button" aria-label={t('Settings')} title={t('Settings (Ctrl+,)')} onClick={() => ui.openSettings()}>
        <SettingsIcon size={18} />
      </button>
    </nav>
  )
}
