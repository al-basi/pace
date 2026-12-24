import { AlertCircle, Plus } from 'lucide-react'
import { useState } from 'react'
import { dayKey, fmtDayShort, fmtTime } from '../../../core/time'
import type { Calendar } from '../../../core/types'
import { useUi } from '../app-context'
import { CanvasSettings } from '../canvas/CanvasStatus'
import { plural, t } from '../i18n'
import { api, useStore } from '../store'
import { CommitInput, Menu, type MenuItem } from '../ui'
import { ColorDot, Group, Num } from './parts'
import { PickActivities } from './PickActivities'

export function CalendarsTab({ onClose }: { onClose(): void }) {
  const { doc, dispatch } = useStore()
  const ui = useUi()
  return (
    <>
      <Group title={t('Calendars')}>
        {doc.calendars.map((c) => (
          <CalendarRow key={c.id} c={c} />
        ))}
        <button type="button" className="set-row set-add" onClick={() => ui.openAddCalendar()}>
          <Plus size={16} />
          {t('Add a calendar')}
        </button>
      </Group>
      {doc.calendars.some((c) => c.url || c.school) && (
        <Group>
          <Num label={t('Look for changes every')} unit={t('min')} value={doc.settings.refreshMinutes} min={5} max={1440} step={5} onChange={(n) => dispatch({ type: 'settings/update', patch: { refreshMinutes: n } })} />
        </Group>
      )}
      <CanvasSettings onClose={onClose} />
    </>
  )
}

function CalendarRow({ c }: { c: Calendar }) {
  const { doc, feeds, tz, today, dispatch, toast } = useStore()
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const live = !!(c.url || c.school)
  const update = (patch: Partial<Pick<Calendar, 'name' | 'color'>>) => dispatch({ type: 'calendar/update', id: c.id, patch })
  const refresh = async () => {
    setBusy(true)
    await api.refreshFeeds(c.id)
    setBusy(false)
  }
  const exportIcs = async () => {
    const res = await api.exportIcs(c.id)
    if (res.ok) toast(t('Calendar exported.'))
    else if (res.error) toast(res.error, { error: true })
  }
  const day = c.lastFetched && dayKey(c.lastFetched, tz)
  const when = c.lastFetched && day ? `${day === today ? '' : `${fmtDayShort(day)} `}${fmtTime(c.lastFetched, tz, doc.settings.hour12)}` : ''
  // A link to a private calendar works like a password, so its long parts are left out.
  const from = c.url?.replace(/([?&/])[A-Za-z0-9_%-]{24,}/g, '$1…')
  const about = c.kind === 'local' ? '' : busy ? t('Updating…') : live ? (when ? t('Updated {when}', { when }) : t('Subscribed')) : t('From a file')
  const items: MenuItem[] = [
    ...(live ? [{ label: t('Update now'), onSelect: () => void refresh() }] : []),
    ...(c.school ? [{ label: t('Choose groups'), onSelect: () => setPicking(true) }] : []),
    ...(c.kind === 'local' ? [{ label: t('Export as .ics'), onSelect: () => void exportIcs() }] : []),
    { label: c.kind === 'local' ? t('Delete it and its events') : t('Remove'), danger: true, onSelect: () => dispatch({ type: 'calendar/remove', id: c.id }) }
  ]
  return (
    <div className="set-row set-item">
      <ColorDot value={c.color} label={t('Colour of {name}', { name: c.name })} onChange={(color) => update({ color })} />
      <CommitInput className="set-title" value={c.name} required onCommit={(v) => update({ name: v.trim() })} aria-label={t('Calendar name')} />
      {about && (
        <span className="set-about" title={[from, plural(feeds[c.id]?.events.length ?? 0, 'event', 'events')].filter(Boolean).join('\n')}>
          {about}
        </span>
      )}
      <Menu label={t('More for {name}', { name: c.name })} items={items} />
      {picking && <PickActivities calendarId={c.id} onClose={() => setPicking(false)} />}
      {c.lastError && (
        <p className="form-error">
          <AlertCircle size={14} /> {t('Could not update: {error} Showing the last copy.', { error: c.lastError })}
        </p>
      )}
    </div>
  )
}
