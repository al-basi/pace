// A saved view is a named filter: which calendars and which kinds of events to show.

import { useState } from 'react'
import type { Category, SavedView } from '../../core/types'
import { newId } from '../../core/util'
import { t } from './i18n'
import { useStore } from './store'
import { Field, Modal, Switch, colorVar } from './ui'

export const TYPE_LABELS: Record<Category, string> = { lecture: 'Lectures', exercise: 'Exercises', lab: 'Labs', seminar: 'Seminars', exam: 'Exams', study: 'Study sessions', other: 'Everything else' }
const TYPES = Object.keys(TYPE_LABELS) as Category[]

export function ViewEditor({ id, onClose }: { id: string; onClose(): void }) {
  const { doc, dispatch } = useStore()
  const existing = doc.views.find((v) => v.id === id)
  const [name, setName] = useState(existing?.name ?? '')
  const [calendarIds, setCalendarIds] = useState<string[] | null>(existing ? existing.calendarIds : doc.calendars.filter((c) => c.visible).map((c) => c.id))
  const [categories, setCategories] = useState<Category[] | null>(existing?.categories ?? null)
  const flip = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])

  const save = () => {
    const view: SavedView = { id: existing?.id ?? newId(), name: name.trim() || t('My view'), calendarIds, categories: categories && categories.length < TYPES.length ? categories : null }
    if (existing) dispatch({ type: 'view/update', id: existing.id, patch: view })
    else {
      dispatch({ type: 'view/add', view })
      dispatch({ type: 'ui/update', patch: { viewId: view.id } })
    }
    onClose()
  }

  return (
    <Modal
      title={existing ? t('Edit view') : t('New view')}
      onClose={onClose}
      footer={
        <>
          {existing && (
            <button
              type="button"
              className="btn danger"
              style={{ marginRight: 'auto' }}
              onClick={() => {
                dispatch({ type: 'view/remove', id: existing.id })
                onClose()
              }}
            >
              {t('Delete view')}
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="button" className="btn primary" onClick={save}>
            {t('Save view')}
          </button>
        </>
      }
    >
      <Field label={t('Name')}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Study view')} autoFocus onKeyDown={(e) => e.key === 'Enter' && save()} />
      </Field>
      <Switch checked={calendarIds !== null} onChange={(on) => setCalendarIds(on ? doc.calendars.filter((c) => c.visible).map((c) => c.id) : null)} label={t('Choose calendars for this view')} hint={t('Off: the view follows the show and hide switches')} />
      {calendarIds && (
        <div className="chips">
          {doc.calendars.map((c) => (
            <button key={c.id} type="button" aria-pressed={calendarIds.includes(c.id)} className={calendarIds.includes(c.id) ? 'on' : ''} style={colorVar(c.color)} onClick={() => setCalendarIds(flip(calendarIds, c.id))}>
              <span className="side-dot" /> {c.name}
            </button>
          ))}
        </div>
      )}
      <Switch checked={categories !== null} onChange={(on) => setCategories(on ? ['lecture', 'study', 'exam'] : null)} label={t('Only some kinds of events')} hint={t('For example lectures only, or everything but exercises')} />
      {categories && (
        <div className="chips">
          {TYPES.map((c) => (
            <button key={c} type="button" aria-pressed={categories.includes(c)} className={categories.includes(c) ? 'on' : ''} onClick={() => setCategories(flip(categories, c))}>
              {t(TYPE_LABELS[c])}
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}
