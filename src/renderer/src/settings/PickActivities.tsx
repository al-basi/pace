// Which lectures and groups of a school's timetable are the student's. The school lists them all.

import { shortName } from '../../../core/subjects'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { activitiesOf, type Activity } from '../../../core/timetable'
import { t } from '../i18n'
import { useStore } from '../store'
import { Modal, cx } from '../ui'

export function PickActivities({ calendarId, said = [], onClose }: { calendarId: string; said?: string[]; onClose(): void }) {
  const { doc, feeds, dispatch } = useStore()
  const cal = doc.calendars.find((c) => c.id === calendarId)
  const [changed, setChanged] = useState<Record<string, boolean>>({})
  // Undone while it was open. Just added, it can be a moment before the calendar is here.
  const was = useRef(false)
  if (cal) was.current = true
  const gone = !cal && was.current
  useEffect(() => {
    if (gone) onClose()
  }, [gone, onClose])
  if (!cal || !feeds[calendarId]) return null
  const on = (a: Activity) => changed[a.title] ?? a.shown
  const byClass = new Map<string, Activity[]>()
  const all = activitiesOf(cal, feeds[calendarId])
  for (const a of all) byClass.set(a.code, [...(byClass.get(a.code) ?? []), a])
  const mine = (code: string) => doc.subjects.find((s) => s.code.replace(/\s+/g, '').toUpperCase() === code.toUpperCase())
  const save = () => {
    // A group left alone was seen and left out, so nobody asks about it again.
    const left = Object.fromEntries(all.filter((a) => a.choice && !(a.title in (cal.shown ?? {}))).map((a) => [a.title, a.shown]))
    const next = { ...left, ...changed }
    if (Object.keys(next).length) dispatch({ type: 'calendar/update', id: calendarId, patch: { shown: { ...cal.shown, ...next } } })
    onClose()
  }
  // On its own, so the settings under it lay nothing out in it.
  return createPortal(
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
          <legend>{[...new Set([shortName(mine(code)), code, mine(code)?.alias ? '' : mine(code)?.name])].filter(Boolean).join(' ')}</legend>
          {list.map((a) => (
            <label key={a.title} className={cx(!on(a) && 'off')}>
              <input type="checkbox" checked={on(a)} onChange={(e) => setChanged({ ...changed, [a.title]: e.target.checked })} />
              <span title={a.name}>{a.name}</span>
              <i>{a.events}</i>
            </label>
          ))}
        </fieldset>
      ))}
    </Modal>,
    document.body
  )
}
