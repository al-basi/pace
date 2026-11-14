// A subject's own page: exam, progress, and every lecture, exercise, lab and
// deadline in one place. Opens over the calendar like a peek page.

import { CalendarClock, EyeOff, MapPin, Settings2, Wand2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { examPace } from '../../core/stats'
import { DAY, dayKey, fmtDayShort, fmtTime, parseLocalIso, toLocalIso } from '../../core/time'
import type { Category, Occurrence, Subject } from '../../core/types'
import { newId } from '../../core/util'
import { setDone, useUi } from './app-context'
import { usePlanner } from './dock/widgets'
import { t } from './i18n'
import { useStore } from './store'
import { Check, ColorField, CommitInput, IconButton, colorVar, cx } from './ui'

const SECTIONS: { cat: Category; title: string; one: string }[] = [
  { cat: 'lecture', title: 'Lectures', one: 'lecture' },
  { cat: 'exercise', title: 'Exercises', one: 'exercise' },
  { cat: 'lab', title: 'Labs', one: 'lab' },
  { cat: 'seminar', title: 'Seminars', one: 'seminar' },
  { cat: 'study', title: 'Study sessions', one: 'session' },
  { cat: 'exam', title: 'Exams', one: 'exam' },
  { cat: 'other', title: 'Other', one: 'event' }
]

export function SubjectPage({ id, onClose }: { id: string; onClose(): void }) {
  const { doc, all, stats, now, tz, dispatch } = useStore()
  const ui = useUi()
  const plan = usePlanner()
  const s = doc.subjects.find((x) => x.id === id)
  const [tab, setTab] = useState<Category | 'deadlines'>('lecture')
  const [showPast, setShowPast] = useState(false)
  const [newDeadline, setNewDeadline] = useState({ title: '', due: '' })

  const groups = useMemo(() => {
    const map = new Map<Category, Occurrence[]>()
    for (const o of all) {
      if (o.subjectId !== id) continue
      if (!map.has(o.category)) map.set(o.category, [])
      map.get(o.category)!.push(o)
    }
    return map
  }, [all, id])

  if (!s) return null
  const st = stats.get(s.id)!
  const pace = examPace(s, st, now, tz, doc.rules)
  const update = (patch: Partial<Subject>) => dispatch({ type: 'subject/update', id: s.id, patch })
  const hidden = new Set(s.hide ?? [])
  const toggleHide = (cat: Category) => update({ hide: hidden.has(cat) ? [...hidden].filter((c) => c !== cat) : [...hidden, cat] })
  const sections = SECTIONS.filter((x) => groups.has(x.cat))
  const active = tab === 'deadlines' || groups.has(tab) ? tab : (sections[0]?.cat ?? 'deadlines')
  const list = active === 'deadlines' ? [] : (groups.get(active) ?? [])
  const past = list.filter((o) => o.end <= now)
  const upcoming = list.filter((o) => o.end > now)
  const open = s.deadlines.filter((d) => !d.done)

  const row = (o: Occurrence) => (
    <li key={o.key} className={cx('sp-row', o.done && 'done', o.end <= now && 'past')}>
      <Check small checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />
      <button type="button" onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}>
        <span className="sp-date">{fmtDayShort(dayKey(o.start, tz))}</span>
        <span className="sp-time">{o.allDay ? t('all day') : `${fmtTime(o.start, tz, doc.settings.hour12)}–${fmtTime(o.end, tz, doc.settings.hour12)}`}</span>
        <span className="sp-title">{o.title}</span>
        {o.location && (
          <span className="sp-loc">
            <MapPin size={11} /> {o.location}
          </span>
        )}
      </button>
    </li>
  )

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <article className="sp" role="dialog" aria-modal="true" aria-label={s.code} style={colorVar(s.color)}>
        <header className="sp-head">
          <CommitInput className="sp-emoji" value={s.emoji ?? ''} placeholder={s.code.slice(0, 1)} onCommit={(v) => update({ emoji: [...v.trim()].slice(0, 2).join('') || undefined })} aria-label={t('Icon')} />
          <div className="sp-names">
            <CommitInput className="sp-code" value={s.code} onCommit={(v) => v.trim() && update({ code: v.trim(), ...(s.rule.match.length === 1 && s.rule.match[0] === s.code ? { rule: { ...s.rule, match: [v.trim()] } } : {}) })} aria-label={t('Code')} />
            <CommitInput className="sp-name" value={s.name} placeholder={t('Full name')} onCommit={(v) => update({ name: v.trim() })} aria-label={t('Full name')} />
          </div>
          <IconButton label={t('Rules and details')} onClick={() => ui.openSettings('subjects', s.id)}>
            <Settings2 size={16} />
          </IconButton>
          <IconButton label={t('Close')} onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>

        <div className="sp-stats">
          <div className="sp-stat exam">
            <span className="sp-label">
              <CalendarClock size={13} /> {t('Exam')}
            </span>
            {s.examAt ? (
              <>
                <strong>{pace && pace.daysLeft >= 0 ? t('{n} days', { n: pace.daysLeft }) : t('Done')}</strong>
                <input type="datetime-local" value={toLocalIso(s.examAt, tz).slice(0, 16)} onChange={(e) => update({ examAt: e.target.value ? parseLocalIso(e.target.value, tz) : undefined })} aria-label={t('Exam date and time')} />
              </>
            ) : (
              <input type="datetime-local" value="" onChange={(e) => e.target.value && update({ examAt: parseLocalIso(e.target.value, tz) })} aria-label={t('Exam date and time')} />
            )}
          </div>
          <div className="sp-stat">
            <span className="sp-label">{t('Lectures reviewed')}</span>
            <strong>
              {st.reviewed}
              <em> / {st.held}</em>
            </strong>
            <span className="meter">
              <span className="meter-held" style={{ width: `${(st.held / Math.max(st.total, 1)) * 100}%` }} />
              <span className="meter-done" style={{ width: `${(st.reviewed / Math.max(st.total, 1)) * 100}%` }} />
            </span>
            <span className="sp-sub">{t('{total} in all', { total: st.total })}</span>
          </div>
          <div className="sp-stat">
            <span className="sp-label">{t('To catch up')}</span>
            <strong>{st.backlog.length}</strong>
            {st.backlog.length > 0 ? (
              <button type="button" className="btn small" onClick={() => (plan({ subjectIds: [s.id] }), onClose())}>
                <Wand2 size={12} /> {t('Plan them')}
              </button>
            ) : (
              <span className="sp-sub">{t('Up to date')}</span>
            )}
          </div>
          <div className="sp-stat">
            <span className="sp-label">{t('Deadlines')}</span>
            <strong>{open.length}</strong>
            <span className="sp-sub">{open[0] ? `${open[0].title}, ${fmtDayShort(dayKey(open[0].dueAt, tz))}` : t('None open')}</span>
          </div>
        </div>

        <div className="sp-colour">
          <span className="sp-label">{t('Colour')}</span>
          <ColorField value={s.color} onChange={(color) => update({ color })} />
        </div>

        <nav className="sp-tabs" role="tablist">
          {sections.map((x) => (
            <button key={x.cat} type="button" role="tab" aria-selected={active === x.cat} className={cx(active === x.cat && 'on', hidden.has(x.cat) && 'hidden')} onClick={() => setTab(x.cat)}>
              {t(x.title)} <em>{groups.get(x.cat)!.length}</em>
              {hidden.has(x.cat) && <EyeOff size={11} />}
            </button>
          ))}
          <button type="button" role="tab" aria-selected={active === 'deadlines'} className={cx(active === 'deadlines' && 'on')} onClick={() => setTab('deadlines')}>
            {t('Deadlines')} <em>{s.deadlines.length}</em>
          </button>
        </nav>

        <div className="sp-body">
          {active === 'deadlines' ? (
            <ul className="sp-list">
              {s.deadlines.map((d) => (
                <li key={d.id} className={cx('sp-row', d.done && 'done')}>
                  <Check small checked={!!d.done} onChange={(v) => update({ deadlines: s.deadlines.map((x) => (x.id === d.id ? { ...x, done: v || undefined } : x)) })} />
                  <span className="sp-static">
                    <span className="sp-date">{fmtDayShort(dayKey(d.dueAt, tz))}</span>
                    <span className="sp-time">{fmtTime(d.dueAt, tz, doc.settings.hour12)}</span>
                    <span className="sp-title">{d.title}</span>
                  </span>
                  <IconButton label={t('Remove deadline')} onClick={() => update({ deadlines: s.deadlines.filter((x) => x.id !== d.id) })}>
                    <X size={13} />
                  </IconButton>
                </li>
              ))}
              <li className="sp-add">
                <input value={newDeadline.title} placeholder={t('New deadline, e.g. Øving 10')} onChange={(e) => setNewDeadline({ ...newDeadline, title: e.target.value })} aria-label={t('Deadline title')} />
                <input type="datetime-local" value={newDeadline.due} onChange={(e) => setNewDeadline({ ...newDeadline, due: e.target.value })} aria-label={t('Due')} />
                <button
                  type="button"
                  className="btn"
                  disabled={!newDeadline.title.trim() || !newDeadline.due}
                  onClick={() => {
                    update({ deadlines: [...s.deadlines, { id: newId(), title: newDeadline.title.trim(), dueAt: parseLocalIso(newDeadline.due, tz) }].sort((a, b) => a.dueAt - b.dueAt) })
                    setNewDeadline({ title: '', due: '' })
                  }}
                >
                  {t('Add')}
                </button>
              </li>
            </ul>
          ) : (
            <>
              <div className="sp-bar">
                <label className="sp-hide">
                  <input type="checkbox" checked={!hidden.has(active)} onChange={() => toggleHide(active)} />
                  {t('Show in the calendar')}
                </label>
                {past.length > 0 && (
                  <button type="button" className="link" onClick={() => setShowPast(!showPast)}>
                    {showPast ? t('Hide earlier') : t('Show {n} earlier', { n: past.length })}
                  </button>
                )}
                {active === 'lecture' && st.backlog.length > 0 && <span className="pill warn">{t('{n} not reviewed', { n: st.backlog.length })}</span>}
              </div>
              <ul className="sp-list">
                {showPast ? past.map(row) : past.filter((o) => !o.done && o.category === 'lecture' && o.end > now - 60 * DAY).map(row)}
                {upcoming.slice(0, 40).map(row)}
              </ul>
              {!upcoming.length && !past.length && <p className="hint">{t('Nothing here yet.')}</p>}
              {upcoming.length > 40 && <p className="hint">{t('{n} more later', { n: upcoming.length - 40 })}</p>}
            </>
          )}
        </div>
      </article>
    </div>
  )
}
