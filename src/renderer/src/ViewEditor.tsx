// A saved view is a named filter: which classes and lectures, calendars and kinds of events to show.

import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { shortName, shortTitle } from '../../core/subjects'
import { WEEKDAYS, dayKey, fmtDayShort, fmtTime } from '../../core/time'
import type { Category, LectureSlot, SavedView, Subject } from '../../core/types'
import { newId } from '../../core/util'
import { flipRow, lectureRows, rowHidden, shownIn, type LectureRow } from '../../core/views'
import { ClassMark } from './ClassMark'
import { t } from './i18n'
import { useStore } from './store'
import { Field, Modal, Switch, colorVar, cx } from './ui'

export const TYPE_LABELS: Record<Category, string> = { lecture: 'Lectures', exercise: 'Exercises', lab: 'Labs', seminar: 'Seminars', exam: 'Exams', study: 'Study sessions', other: 'Everything else' }
const TYPES = Object.keys(TYPE_LABELS) as Category[]

export function ViewEditor({ id, onClose }: { id: string; onClose(): void }) {
  const { doc, all, now, tz, dispatch } = useStore()
  const existing = doc.views.find((v) => v.id === id)
  const [name, setName] = useState(existing?.name ?? '')
  const [calendarIds, setCalendarIds] = useState<string[] | null>(existing ? existing.calendarIds : doc.calendars.filter((c) => c.visible).map((c) => c.id))
  const [categories, setCategories] = useState<Category[] | null>(existing?.categories ?? null)
  const [hideClasses, setHideClasses] = useState<string[]>(existing?.hideClasses ?? [])
  const [hideLectures, setHideLectures] = useState<LectureSlot[]>(existing?.hideLectures ?? [])
  const [open, setOpen] = useState('')
  const flip = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])

  const classes = doc.subjects.filter((s) => !s.archived)
  // Only lectures the rest of the view lets through: a tick on one that stays hidden does nothing.
  const rows = useMemo(() => lectureRows(all.filter(shownIn({ calendarIds, categories }, doc)), now, tz), [all, calendarIds, categories, doc, now, tz])
  const hidden = (row: LectureRow) => rowHidden(row, hideLectures)
  const some = hideLectures.length > 0 || classes.some((s) => hideClasses.includes(s.id))

  const save = () => {
    const view: SavedView = { id: existing?.id ?? newId(), name: name.trim() || t('My view'), calendarIds, categories: categories && categories.length < TYPES.length ? categories : null, hideClasses, hideLectures }
    // Only what is different, so that undo leaves alone what was changed since.
    const changed = Object.entries(view).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(existing?.[k as keyof SavedView] ?? (k.startsWith('hide') ? [] : null)))
    if (existing) {
      if (changed.length) dispatch({ type: 'view/edit', id: existing.id, patch: Object.fromEntries(changed) })
    } else {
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
      {classes.length > 0 && (
        <fieldset className="pick-class view-classes">
          <legend>
            {t('Classes')}
            <button type="button" className="link" onClick={() => (setHideClasses(some ? [] : classes.map((s) => s.id)), setHideLectures([]))}>
              {some ? t('Show all') : t('Hide all')}
            </button>
          </legend>
          {classes.map((s) => {
            const on = !hideClasses.includes(s.id)
            const list = on ? inWeek(rows.get(s.id) ?? [], doc.settings.weekStart) : []
            const less = list.filter(hidden).length
            return (
              <div key={s.id}>
                <div className="view-class">
                  <label className={cx(!on && 'off')}>
                    <input type="checkbox" checked={on} onChange={() => setHideClasses(flip(hideClasses, s.id))} />
                    <ClassMark s={s} size={22} />
                    <span>
                      <b>{shortName(s)}</b> {s.alias ? s.code : s.name !== s.code && s.name}
                    </span>
                  </label>
                  {list.length > 0 && (
                    <button type="button" className="view-more" aria-expanded={open === s.id} aria-label={[t('Lectures in {code}', { code: shortName(s) }), less && t('{n} hidden', { n: less })].filter(Boolean).join(', ')} onClick={() => setOpen(open === s.id ? '' : s.id)}>
                      {less ? t('{n} hidden', { n: less }) : t('Lectures')} <ChevronDown size={14} />
                    </button>
                  )}
                </div>
                {open === s.id && list.map((row) => <Lecture key={`${row.first.key} ${row.titles[0]}`} row={row} s={s} on={!hidden(row)} onFlip={() => setHideLectures(flipRow(row, rows.get(s.id)!, hideLectures))} />)}
              </div>
            )
          })}
        </fieldset>
      )}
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

/** By the day of the week. What happens once comes last, by its date. */
function inWeek(rows: LectureRow[], weekStart: number): LectureRow[] {
  const day = (r: LectureRow) => (r.weekday - weekStart + 7) % 7
  return [...rows].sort((a, b) => Number(a.times === 1) - Number(b.times === 1) || (a.times === 1 ? a.first.start - b.first.start : day(a) - day(b) || a.time.localeCompare(b.time)))
}

function Lecture({ row, s, on, onFlip }: { row: LectureRow; s: Subject; on: boolean; onFlip(): void }) {
  const { doc, tz } = useStore()
  const { first, last, times } = row
  const date = (ms: number) => fmtDayShort(dayKey(ms, tz))
  const names = row.titles.map((title) => {
    const short = shortTitle(title, s)
    return (short.toUpperCase().startsWith(s.code.toUpperCase()) && short.slice(s.code.length).replace(/^[\s\-–—:,|]+/, '')) || short
  })
  return (
    <label className={cx('view-lecture', !on && 'off')} title={times > 1 ? t('{from} to {to}, {n} times', { from: date(first.start), to: date(last.start), n: times }) : names[0]}>
      <input type="checkbox" checked={on} onChange={onFlip} />
      <time>
        {times > 1 ? t(WEEKDAYS[row.weekday]).slice(0, 3) : date(first.start)} {fmtTime(first.start, tz, doc.settings.hour12)}
      </time>
      <span>{names.join(', ')}</span>
      {first.location && <i>{first.location}</i>}
    </label>
  )
}
