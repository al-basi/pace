// A class's own page: the exam, its lectures and other events on the left, and
// what there is to do and remember on the right.

import { fullName, isReviewed } from '../../core/subjects'
import { ChevronDown, Eye, EyeOff, Plus, Settings2, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { noteGroups, taskGroups } from '../../core/notes'
import { DAY, dayKey, diffDays, fmtDayShort, fmtTime } from '../../core/time'
import type { Category, Occurrence, Subject } from '../../core/types'
import { setDone, useUi } from './app-context'
import { MomentField } from './fields'
import { AddHandIn } from './HandIns'
import { LectureBar } from './home/widgets'
import { OneMore } from './Classes'
import { plural, t } from './i18n'
import { ClassIconButton } from './IconPicker'
import { DeskCard, useCardActions } from './notes/DeskCard'
import { NewNote } from './notes/NewNote'
import { TaskRow } from './notes/tasks'
import { usePlanner } from './planning'
import { useStore } from './store'
import { Check, CommitInput, IconButton, colorVar, cx, useEscape } from './ui'

const SECTIONS: { cat: Category; title: string }[] = [
  { cat: 'lecture', title: 'Lectures' },
  { cat: 'exercise', title: 'Exercises' },
  { cat: 'lab', title: 'Labs' },
  { cat: 'seminar', title: 'Seminars' },
  { cat: 'study', title: 'Study' },
  { cat: 'exam', title: 'Exams' },
  { cat: 'other', title: 'Other' }
]

/** What most of them have in common goes without saying in each row. */
function usual(list: (string | undefined)[]): string | undefined {
  const count = new Map<string, number>()
  for (const x of list) if (x) count.set(x, (count.get(x) ?? 0) + 1)
  const [most] = [...count].sort((a, b) => b[1] - a[1])
  return most && most[1] > list.length / 2 ? most[0] : undefined
}

/** A number as it is typed, none when it is empty or 0. */
const whole = (text: string, most: number): number | undefined => Math.min(most, Math.max(0, Math.round(Number(text) || 0))) || undefined

export function SubjectPage({ id, onClose }: { id: string; onClose(): void }) {
  const { doc, stats, tz, today, dispatch } = useStore()
  const ui = useUi()
  const plan = usePlanner()
  useEscape(onClose)
  const s = doc.subjects.find((x) => x.id === id)
  if (!s) return null
  const st = stats.get(s.id)!
  const update = (patch: Partial<Subject>) => dispatch({ type: 'subject/update', id: s.id, patch })
  const examIn = s.examAt ? diffDays(today, dayKey(s.examAt, tz)) : null

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <article className="sp" role="dialog" aria-modal="true" aria-label={fullName(s)} style={colorVar(s.color)}>
        <header className="sp-head">
          <ClassIconButton s={s} size={52} />
          <div className="sp-names">
            <CommitInput className="sp-name" value={s.alias ?? ''} placeholder={s.name || s.code} onCommit={(v) => update({ alias: v.trim() || undefined })} aria-label={t('What you call it')} title={t('What you call it')} />
            <div>
            <CommitInput className="sp-code" value={s.code} required onCommit={(v) => update({ code: v.trim(), ...(s.rule.match.length === 1 && s.rule.match[0] === s.code ? { rule: { ...s.rule, match: [v.trim()] } } : {}) })} aria-label={t('Code')} />
              <CommitInput value={s.name} placeholder={t('Name')} onCommit={(v) => update({ name: v.trim() })} aria-label={t('Name')} />
            </div>
          </div>
          <IconButton label={t('Class settings')} onClick={() => ui.openSettings('subjects', s.id)}>
            <Settings2 size={16} />
          </IconButton>
          <IconButton label={t('Close')} onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>

        <div className="sp-facts">
          <div>
            <span>{t('Exam')}</span>
            <MomentField value={s.examAt} clearable onCommit={(examAt) => update({ examAt })} defaultTime="09:00" label={t('Exam')} />
            {examIn !== null && <b>{examIn > 1 ? t('in {n} days', { n: examIn }) : examIn === 1 ? t('tomorrow') : examIn === 0 ? t('today') : t('over')}</b>}
          </div>
          {st.counted && (
            <div className="sp-count">
              <span>{t('Lectures')}</span>
              {st.total > 0 && (
                <>
                  <LectureBar st={st} />
                  <CommitInput type="number" min={0} max={st.total} value={String(st.reviewed)} required aria-label={t('Lectures reviewed')} onCommit={(v) => update({ lecturesDone: whole(v, st.total) })} />
                  <span>{t('of')}</span>
                </>
              )}
              <CommitInput type="number" min={0} max={999} value={st.total ? String(st.total) : ''} placeholder="0" aria-label={t('Lectures in all')} onCommit={(v) => update({ totalLectures: whole(v, 999) })} />
              <OneMore s={s} st={st} />
            </div>
          )}
          {!st.counted && (
            <div className="sp-progress">
              <LectureBar st={st} />
              <span>{st.held ? t('{reviewed} of {held} reviewed', { reviewed: st.reviewed, held: st.held }) : t('{n} ahead', { n: plural(st.total, 'lecture', 'lectures') })}</span>
              {st.backlog.length > 0 && (
                <button type="button" className="btn small" title={t('Fit review sessions into the free time left this week')} onClick={() => (onClose(), plan.review({ subjectIds: [s.id] }))}>
                  {t('Catch up {n}', { n: st.backlog.length })}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="sp-cols">
          <Sessions s={s} onHide={(hide) => update({ hide })} />
          <Side s={s} />
        </div>
      </article>
    </div>
  )
}

function Sessions({ s, onHide }: { s: Subject; onHide(hide: Category[]): void }) {
  const { doc, all, now, tz, dispatch } = useStore()
  const ui = useUi()
  const [tab, setTab] = useState<Category>('lecture')
  const [showPast, setShowPast] = useState(false)
  const groups = useMemo(() => {
    const map = new Map<Category, Occurrence[]>()
    for (const o of all) if (o.subjectId === s.id) map.set(o.category, [...(map.get(o.category) ?? []), o])
    return map
  }, [all, s.id])
  const sections = SECTIONS.filter((x) => groups.has(x.cat))
  const active = groups.has(tab) ? tab : sections[0]?.cat
  if (!active)
    return (
      <section className="sp-sessions sp-empty">
        <button type="button" className="btn" onClick={() => ui.openSettings('subjects', s.id)}>
          {t('Choose its events')}
        </button>
      </section>
    )

  const hidden = s.hide ?? []
  const list = groups.get(active)!
  const title = usual(list.map((o) => o.label))
  const place = usual(list.map((o) => o.location))
  const past = list.filter((o) => o.end <= now)
  const upcoming = list.filter((o) => o.end > now)
  const waiting = past.filter((o) => !isReviewed(o, s, now) && o.category === 'lecture' && o.end > now - 60 * DAY)
  const earlier = past.length - waiting.length
  // With nothing else to show, the earlier ones need no button.
  const over = !waiting.length && !upcoming.length
  const shown = showPast || over ? past : waiting

  const row = (o: Occurrence) => (
    <li key={o.key} className={cx('sp-row', o.done && 'done')}>
      <Check small checked={o.done} onChange={(v) => setDone(dispatch, o, v)} />
      <button type="button" title={[o.label, o.location].filter(Boolean).join('\n')} onClick={(e) => ui.openEvent(o.key, e.currentTarget.getBoundingClientRect())}>
        <b>{fmtDayShort(dayKey(o.start, tz))}</b>
        <span>{o.allDay ? t('all day') : `${fmtTime(o.start, tz, doc.settings.hour12)}–${fmtTime(o.end, tz, doc.settings.hour12)}`}</span>
        <span className="sp-title">{[o.label !== title && o.label, o.location !== place && o.location].filter(Boolean).join(', ')}</span>
      </button>
    </li>
  )
  return (
    <section className="sp-sessions">
      <nav className="sp-tabs" role="tablist">
        {sections.map((x) => (
          <button key={x.cat} type="button" role="tab" aria-selected={active === x.cat} onClick={() => setTab(x.cat)}>
            {t(x.title)} <em>{groups.get(x.cat)!.length}</em>
          </button>
        ))}
        <IconButton label={hidden.includes(active) ? t('Show in the calendar') : t('Hide from the calendar')} onClick={() => onHide(hidden.includes(active) ? hidden.filter((c) => c !== active) : [...hidden, active])}>
          {hidden.includes(active) ? <EyeOff size={16} /> : <Eye size={16} />}
        </IconButton>
      </nav>
      <div className="sp-list">
        {earlier > 0 && !over && (
          <button type="button" className={cx('sp-earlier', showPast && 'open')} aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
            <ChevronDown size={14} />
            {showPast ? t('Hide earlier') : t('{n} earlier', { n: earlier })}
          </button>
        )}
        {shown.length > 0 && (
          <>
            <h3>{showPast || over ? t('Earlier') : t('To catch up on')}</h3>
            <ul>{shown.map(row)}</ul>
          </>
        )}
        {upcoming.length > 0 && (
          <>
            <h3>{place ? t('Coming up in {place}', { place }) : t('Coming up')}</h3>
            <ul>{upcoming.slice(0, 40).map(row)}</ul>
            {upcoming.length > 40 && <p>{t('{n} more later', { n: upcoming.length - 40 })}</p>}
          </>
        )}
      </div>
    </section>
  )
}

function Side({ s }: { s: Subject }) {
  const { doc, tz, today, nextOf } = useStore()
  const ui = useUi()
  const [adding, setAdding] = useState(false)
  const add = useRef<HTMLButtonElement>(null)
  const tasks = taskGroups(doc, today, tz, s.id, nextOf).flatMap((g) => g.tasks)
  // Handed in, latest first, so a wrong tick can be taken back.
  const handedIn = s.deadlines.filter((d) => d.done).sort((a, b) => b.dueAt - a.dueAt)
  const notes = noteGroups(doc.notes.filter((n) => n.subjectId === s.id), [], today).flatMap((g) => g.notes)
  const act = useCardActions({ label: fullName(s), go: () => ui.openSubject(s.id) })
  return (
    <section className="sp-side">
      <NewNote subject={s} small onKept={() => {}} onOpen={(id) => ui.openNotes(id)} />
      <div className="task-group">
        <h3>
          {t('To do')}
          <button ref={add} type="button" className="class-add" aria-label={t('Add a hand-in')} title={t('Add a hand-in')} aria-expanded={adding} onClick={() => setAdding(!adding)}>
            <Plus size={16} />
          </button>
        </h3>
        {adding && (
          <AddHandIn
            s={s}
            onDone={() => {
              setAdding(false)
              add.current?.focus()
            }}
          />
        )}
        <ul>
          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} hideClass />
          ))}
          {handedIn.map((d) => (
            <TaskRow key={d.id} task={{ kind: 'handIn', id: d.id, deadline: d, subject: s, day: dayKey(d.dueAt, tz) }} hideClass />
          ))}
        </ul>
      </div>
      {notes.length > 0 && (
        <div className="sp-notes">
          <h3>{t('Notes')}</h3>
          {notes.map((n) => (
            <DeskCard key={n.id} note={n} act={act} />
          ))}
        </div>
      )}
    </section>
  )
}
