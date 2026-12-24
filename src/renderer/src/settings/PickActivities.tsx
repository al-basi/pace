// Which lectures and groups of a school's timetable are the student's. The school lists them all.

import { useEffect, useState } from 'react'
import { activitiesOf, type Activity } from '../../../core/timetable'
import { t } from '../i18n'
import { useStore } from '../store'
import { Modal, cx } from '../ui'

export function PickActivities({ calendarId, said = [], onClose }: { calendarId: string; said?: string[]; onClose(): void }) {
  const { doc, feeds, dispatch } = useStore()
  const cal = doc.calendars.find((c) => c.id === calendarId)
  const [changed, setChanged] = useState<Record<string, boolean>>({})
  // Undone while it was open.
  const gone = !cal
  useEffect(() => {
    if (gone) onClose()
  }, [gone, onClose])
  if (!cal || !feeds[calendarId]) return null
  const on = (a: Activity) => changed[a.title] ?? a.shown
  const byClass = new Map<string, Activity[]>()
  for (const a of activitiesOf(cal, feeds[calendarId])) byClass.set(a.code, [...(byClass.get(a.code) ?? []), a])
  const save = () => {
    if (Object.keys(changed).length) dispatch({ type: 'calendar/update', id: calendarId, patch: { shown: { ...cal.shown, ...changed } } })
    onClose()
  }
  return (
    <Modal
      title={t('What do you go to?')}
      onClose={onClose}
      footer={
        <button type="button" className="btn primary" onClick={save}>
          {t('Done')}
        </button>
      }
    >
      {said.map((s) => (
        <p className="lead" key={s}>
          {s}
        </p>
      ))}
      {[...byClass].map(([code, list]) => (
        <fieldset className="pick-class" key={code}>
          <legend>{[code, doc.subjects.find((s) => s.code.replace(/\s+/g, '').toUpperCase() === code.toUpperCase())?.name].filter(Boolean).join(' ')}</legend>
          {list.map((a) => (
            <label key={a.title} className={cx(!on(a) && 'off')}>
              <input type="checkbox" checked={on(a)} onChange={(e) => setChanged({ ...changed, [a.title]: e.target.checked })} />
              <span title={a.name}>{a.name}</span>
              <i>{a.events}</i>
            </label>
          ))}
        </fieldset>
      ))}
    </Modal>
  )
}
