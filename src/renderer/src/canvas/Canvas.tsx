// What the school's Canvas has for the user: hand-ins, announcements and grades.

import { shortName } from '../../../core/subjects'
import { Check as CheckIcon, ChevronDown, ExternalLink, Star } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { classOf, gradeText, groupHandIns, isStarred, isUnread, plainName, starredAnnouncements, unreadAnnouncements, type CanvasAnnouncement, type CanvasCourse, type CanvasKind, type CanvasSnapshot, type CanvasView, type HandInGroup, type HandInRow } from '../../../core/canvas'
import { classFromCourse, classesToAdd, type ClassToAdd } from '../../../core/canvas-classes'
import { courseStates, isShown } from '../../../core/canvas-courses'
import type { Block } from '../../../core/canvas-html'
import { dayKey, fmtDayShort, fmtTime } from '../../../core/time'
import type { Subject } from '../../../core/types'
import { useUi } from '../app-context'
import { ClassMark } from '../ClassMark'
import { plural, t } from '../i18n'
import { api, useStore } from '../store'
import { Check, IconButton, cx, refocus } from '../ui'
import { CanvasStatus } from './CanvasStatus'
import { ConnectCanvas } from './ConnectCanvas'
import { useCanvas } from './use-canvas'

export function Canvas() {
  const view = useCanvas()
  const [connecting, setConnecting] = useState<CanvasKind | null>(null)
  if (!view) return null
  const { connection } = view
  if (!connection || connecting)
    return <ConnectCanvas key={connecting} start={{ kind: connecting ?? 'login', address: connection ? new URL(connection.origin).host : '' }} onDone={() => setConnecting(null)} onCancel={connection ? () => setConnecting(null) : undefined} />
  return <Connected view={view} kind={connection.kind} onConnect={setConnecting} />
}

function Connected({ view, kind, onConnect }: { view: CanvasView; kind: CanvasKind; onConnect(kind: CanvasKind): void }) {
  const { snapshot } = view
  useEffect(() => api.canvasShown(), [])
  return (
    <div className="cv">
      {snapshot && (
        <>
          <HandIns snapshot={snapshot} />
          {kind !== 'feed' ? (
            <Announcements snapshot={snapshot} />
          ) : (
            <section className="cv-panel glass" aria-label={t('Announcements')}>
              <h2>{t('Announcements')}</h2>
              <p className="cv-none">{t('The calendar feed has hand-ins only.')}</p>
              <button type="button" className="btn small" onClick={() => onConnect('login')}>
                {t('Log in instead')}
              </button>
            </section>
          )}
        </>
      )}
      <div className="cv-side">
        {snapshot && kind !== 'feed' && <Grades snapshot={snapshot} />}
        <section className="cv-panel glass" aria-label={t('Courses')}>
          {snapshot && <Courses snapshot={snapshot} />}
          <CanvasStatus view={view} onReconnect={() => onConnect(kind)} />
        </section>
      </div>
    </div>
  )
}

/** A course wears the mark of its class, or its own letters until it has one. */
function CourseMark({ course, subject, size = 28 }: { course: CanvasCourse; subject: Subject | null; size?: number }) {
  return <ClassMark size={size} s={subject ?? { code: course.code, name: '', color: '#66666C', icon: { kind: 'letters' } }} />
}

/** One course at a time. Pressing the chosen one again shows them all. */
function CourseFilter({ snapshot, items, value, onChange }: { snapshot: CanvasSnapshot; items: { course: string }[]; value: string | null; onChange(course: string | null): void }) {
  const { doc } = useStore()
  const courses = snapshot.courses.filter((c) => c.id === value || items.some((x) => x.course === c.id))
  if (courses.length < 2 && !value) return null
  return (
    <div className="cv-filter" role="group" aria-label={t('Show one course')}>
      {courses.map((c) => {
        const subject = classOf(c, doc)
        const code = shortName(subject) ?? c.code
        const on = c.id === value
        return (
          <button key={c.id} type="button" className={cx(value && !on && 'off')} aria-pressed={on} aria-label={code} title={on ? t('Show all courses') : t('Only {name}', { name: subject?.name || c.name })} onClick={() => onChange(on ? null : c.id)}>
            <CourseMark course={c} subject={subject} size={24} />
            {on && code}
          </button>
        )
      })}
    </div>
  )
}

// ---- Hand-ins --------------------------------------------------------------------

const GROUPS: Record<HandInGroup, string> = { overdue: 'Overdue', today: 'Today', tomorrow: 'Tomorrow', week: 'Next 7 days', later: 'Later', done: 'Done' }

function HandIns({ snapshot }: { snapshot: CanvasSnapshot }) {
  const { doc, now, dispatch } = useStore()
  const [showDone, setShowDone] = useState(false)
  const [course, setCourse] = useState<string | null>(null)
  const all = useMemo(() => groupHandIns(snapshot, doc, now), [snapshot, doc, now])
  const groups = course ? all.map((g) => ({ ...g, rows: g.rows.filter((r) => r.course.id === course) })).filter((g) => g.rows.length) : all
  const open = groups.filter((g) => g.group !== 'done')
  const done = groups.find((g) => g.group === 'done')
  return (
    <section className="cv-panel glass" aria-label={t('To hand in')}>
      <header>
        <h2>{t('To hand in')}</h2>
        <CourseFilter snapshot={snapshot} items={all.flatMap((g) => g.rows.map((r) => r.handIn))} value={course} onChange={setCourse} />
      </header>
      {!open.length && <p className="cv-none">{t('Nothing open.')}</p>}
      {open.map(({ group, rows }) => (
        <div key={group} className={cx('cv-group', group === 'overdue' && 'overdue')}>
          {group === 'overdue' ? (
            <button type="button" className="cv-more" aria-expanded={doc.ui.canvasOverdue} onClick={() => dispatch({ type: 'ui/update', patch: { canvasOverdue: !doc.ui.canvasOverdue } })}>
              {t(GROUPS[group])} {rows.length} <ChevronDown size={14} />
            </button>
          ) : (
            <h3>{t(GROUPS[group])}</h3>
          )}
          {(group !== 'overdue' || doc.ui.canvasOverdue) && (
            <ul>
              {rows.map((r) => (
                <HandInItem key={r.handIn.id} row={r} />
              ))}
            </ul>
          )}
        </div>
      ))}
      {done && (
        <div className="cv-group">
          <button type="button" className="cv-more" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            {t(GROUPS.done)} {done.rows.length} <ChevronDown size={14} />
          </button>
          {showDone && (
            <ul>
              {done.rows.map((r) => (
                <HandInItem key={r.handIn.id} row={r} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

function stateOf({ handIn, done }: HandInRow): { text: string; tone: string } | null {
  if (handIn.graded) return { text: 'Graded', tone: 'good' }
  if (handIn.submitted) return { text: handIn.late ? 'Handed in late' : 'Handed in', tone: handIn.late ? 'warn' : 'good' }
  if (handIn.missing) return { text: 'Missing', tone: 'bad' }
  // The user says it is done and Canvas has nothing: worth knowing before the deadline.
  return done && handIn.submitted === false ? { text: 'Not in Canvas', tone: 'warn' } : null
}

function HandInItem({ row }: { row: HandInRow }) {
  const { doc, tz, now, dispatch } = useStore()
  const ui = useUi()
  const { handIn, course, subject, deadline, done } = row
  const state = stateOf(row)
  const code = shortName(subject) ?? course.code
  const day = dayKey(handIn.dueAt, tz)
  return (
    <li className={cx('cv-row', done && 'done')}>
      {subject && deadline && (
        <Check
          small
          checked={done}
          label={done ? t('Mark {title} as not handed in', { title: handIn.title }) : t('Mark {title} as handed in', { title: handIn.title })}
          onChange={(v) => dispatch({ type: 'deadline/update', subjectId: subject.id, id: deadline.id, patch: { done: v || undefined } })}
        />
      )}
      <CourseMark course={course} subject={subject} />
      <button type="button" className="cv-main" disabled={!subject} onClick={() => subject && ui.openSubject(subject.id)}>
        <b>{handIn.title}</b>
        <span>
          {code}, {fmtDayShort(day)}, {fmtTime(handIn.dueAt, tz, doc.settings.hour12)}
          {handIn.points ? `, ${plural(handIn.points, 'point', 'points')}` : ''}
        </span>
      </button>
      {state && <span className={cx('pill', state.tone)}>{t(state.text)}</span>}
      {!done && (
        <button type="button" className="btn small" aria-label={t('Plan time for {title}', { title: handIn.title })} onClick={() => ui.askAssistant(t(handIn.dueAt < now ? 'Plan time for {title} in {code}. It is overdue.' : 'Plan time for {title} in {code} before it is due.', { title: handIn.title, code }), true)}>
          {t('Plan')}
        </button>
      )}
      <OpenInCanvas url={handIn.url} title={handIn.title} />
    </li>
  )
}

function OpenInCanvas({ url, title }: { url?: string; title: string }) {
  if (!url) return null
  return (
    <IconButton label={t('Open {title} in Canvas', { title })} onClick={() => api.openExternal(url)}>
      <ExternalLink size={14} />
    </IconButton>
  )
}

// ---- Announcements ---------------------------------------------------------------

function Announcements({ snapshot }: { snapshot: CanvasSnapshot }) {
  const { doc, dispatch } = useStore()
  // Unread first, decided when each is first seen: reading one must not move it away from under the reader.
  const first = useRef(new Map<string, number>()).current
  for (const a of snapshot.announcements) if (!first.has(a.id)) first.set(a.id, isUnread(a, doc) ? 0 : 1)
  const [course, setCourse] = useState<string | null>(null)
  const [onlyStarred, setOnlyStarred] = useState(false)
  const all = onlyStarred ? starredAnnouncements(snapshot, doc) : snapshot.announcements.filter(isShown(snapshot, doc)).sort((a, b) => b.postedAt - a.postedAt)
  const list = course ? all.filter((a) => a.course === course) : all
  const unread = unreadAnnouncements(snapshot, doc).filter((a) => !course || a.course === course)
  const fresh = onlyStarred ? [] : list.filter((a) => first.get(a.id) === 0)
  const seen = onlyStarred ? [] : list.filter((a) => first.get(a.id) !== 0)
  const rows = (items: CanvasAnnouncement[]) => (
    <ul>
      {items.map((a) => (
        <AnnouncementItem key={a.id} a={a} course={snapshot.courses.find((c) => c.id === a.course)} />
      ))}
    </ul>
  )
  return (
    <section className="cv-panel glass" aria-label={t('Announcements')}>
      <header>
        <h2>{t('Announcements')}</h2>
        <CourseFilter snapshot={snapshot} items={all} value={course} onChange={setCourse} />
        <button type="button" className="cv-starred" aria-pressed={onlyStarred} aria-label={t('Starred')} title={onlyStarred ? t('Show all announcements') : t('Only the starred ones')} onClick={() => setOnlyStarred(!onlyStarred)}>
          <Star size={15} />
        </button>
      </header>
      {!list.length && <p className="cv-none">{onlyStarred ? t('Star an announcement to find it here again.') : t('Nothing here yet.')}</p>}
      {onlyStarred && list.length > 0 && <div className="cv-group starred">{rows(list)}</div>}
      {fresh.length > 0 && (
        <div className="cv-group">
          <h3>
            {t('New')}
            {unread.length > 1 && (
              <button type="button" className="link" onClick={() => dispatch({ type: 'canvas/read', ids: unread.map((a) => a.id) })}>
                {t('Mark all as read')}
              </button>
            )}
          </h3>
          {rows(fresh)}
        </div>
      )}
      {seen.length > 0 && !fresh.length && !doc.ui.canvasSeen && <p className="cv-none">{t('Nothing new.')}</p>}
      {seen.length > 0 && (
        <div className="cv-group">
          <button type="button" className="cv-more" aria-expanded={doc.ui.canvasSeen} onClick={() => dispatch({ type: 'ui/update', patch: { canvasSeen: !doc.ui.canvasSeen } })}>
            {t('Seen')} {seen.length} <ChevronDown size={14} />
          </button>
          {doc.ui.canvasSeen && rows(seen)}
        </div>
      )}
    </section>
  )
}

function AnnouncementItem({ a, course }: { a: CanvasAnnouncement; course?: CanvasCourse }) {
  const { doc, tz, dispatch } = useStore()
  const [open, setOpen] = useState(false)
  const id = useId()
  const subject = course ? classOf(course, doc) : null
  const unread = isUnread(a, doc)
  const starred = isStarred(a, doc)
  const read = () => dispatch({ type: 'canvas/read', ids: [a.id] })
  return (
    <li className={cx('cv-note', unread && 'unread', open && 'open')}>
      <div className="cv-row">
        {course && <CourseMark course={course} subject={subject} />}
        <button
          type="button"
          className="cv-main"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setOpen(!open)
            if (unread) read()
          }}
        >
          <b>{a.title}</b>
          <span>{[shortName(subject) ?? course?.code, a.author, `${fmtDayShort(dayKey(a.postedAt, tz))}, ${fmtTime(a.postedAt, tz, doc.settings.hour12)}`].filter(Boolean).join(', ')}</span>
        </button>
        {unread && (
          <IconButton label={t('Mark {title} as read', { title: a.title })} className="cv-read" onClick={read}>
            <CheckIcon size={15} />
          </IconButton>
        )}
        <IconButton label={starred ? t('Remove the star from {title}', { title: a.title }) : t('Star {title}', { title: a.title })} className={cx('cv-star', starred && 'on')} onClick={() => dispatch({ type: 'canvas/star', announcement: a, on: !starred })}>
          <Star size={15} />
        </IconButton>
        <OpenInCanvas url={a.url} title={a.title} />
      </div>
      <div id={id} className="cv-text" hidden={!open}>
        {a.body.length ? <Text blocks={a.body} /> : <p>{t('There is no text here. Open it in Canvas.')}</p>}
      </div>
    </li>
  )
}

/** Drawn from plain data. Nothing from Canvas is ever treated as HTML. */
function Text({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => (
        <p key={i} className={b.kind}>
          {b.runs.map((r, j) =>
            r.href ? (
              <a
                key={j}
                href={r.href}
                title={r.href}
                onClick={(e) => {
                  e.preventDefault()
                  api.openExternal(r.href!)
                }}
              >
                {r.text}
              </a>
            ) : (
              r.text
            )
          )}
        </p>
      ))}
    </>
  )
}

// ---- Grades and courses ------------------------------------------------------------

function Grades({ snapshot }: { snapshot: CanvasSnapshot }) {
  const { doc, tz } = useStore()
  const latest = snapshot.grades.filter(isShown(snapshot, doc)).flatMap((g) => {
    const course = snapshot.courses.find((c) => c.id === g.course)
    return course ? [{ g, course }] : []
  })
  return (
    <section className="cv-panel glass" aria-label={t('Grades')}>
      <h2>{t('Grades')}</h2>
      {!latest.length && <p className="cv-none">{t('No grades yet.')}</p>}
      {latest.length > 0 && (
        <ul>
          {latest.slice(0, 12).map(({ g, course }) => (
            <li key={g.id} className="cv-row">
              <span className="cv-main">
                <b>{g.title}</b>
                <span>
                  {shortName(classOf(course, doc)) ?? course.code}, {fmtDayShort(dayKey(g.gradedAt, tz))}
                </span>
              </span>
              <b>{gradeText(g)}</b>
              <OpenInCanvas url={g.url} title={g.title} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const CREATE = 'create'

function Courses({ snapshot }: { snapshot: CanvasSnapshot }) {
  const { doc, dispatch } = useStore()
  const states = courseStates(snapshot, doc)
  // What waits for a class comes first.
  const shown = snapshot.courses.filter((c) => states[c.id].show).sort((a, b) => Number(!!classOf(a, doc)) - Number(!!classOf(b, doc)))
  const others = snapshot.courses.filter((c) => !states[c.id].show).sort((a, b) => (b.startAt ?? b.createdAt ?? 0) - (a.startAt ?? a.createdAt ?? 0))
  // Between semesters there may be nothing to show. Then the rest is not folded away.
  const [open, setOpen] = useState(!shown.length)
  const show = (course: CanvasCourse, on: boolean) => dispatch({ type: 'canvas/show', course: course.id, choice: on === states[course.id].auto ? null : on ? 'show' : 'hide', on })
  const adds = useMemo(() => classesToAdd(snapshot, doc), [snapshot, doc])
  // An archived class was put away on purpose, so "Add all" leaves it there.
  const fresh = adds.filter((a) => a.create)
  const removed = snapshot.handIns.filter((h) => doc.canvas.removed.includes(h.id)).length
  return (
    <>
      <header>
        <h2>{t('Courses')}</h2>
        {fresh.length > 1 && (
          <button type="button" className="btn small" title={t('Make a class of each course that has none')} onClick={(e) => (refocus(e.currentTarget.closest('section')), dispatch({ type: 'canvas/addClasses', classes: fresh }))}>
            {t('Add all')}
          </button>
        )}
      </header>
      <ul className="cv-courses">
        {shown.map((c) => (
          <CourseRow key={c.id} course={c} add={adds.find((a) => a.courses.includes(c.id))} onHide={() => show(c, false)} />
        ))}
      </ul>
      {others.length > 0 && (
        <div className="cv-group cv-others">
          <button type="button" className="cv-more" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t('Not shown')} {others.length} <ChevronDown size={14} />
          </button>
          {open && (
            <ul>
              {others.map((c) => (
                <li key={c.id} className="cv-row">
                  <span className="cv-main" title={c.name}>
                    <b>{c.name}</b>
                    <span>{t(states[c.id].why)}</span>
                  </span>
                  <button type="button" className="btn small" aria-label={t('Show {course}', { course: c.name })} onClick={() => show(c, true)}>
                    {t('Show')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {removed > 0 && (
        <p className="cv-none">
          {t('You removed {n}.', { n: plural(removed, 'hand-in', 'hand-ins') })}{' '}
          <button type="button" className="link" onClick={() => dispatch({ type: 'canvas/bringBack' })}>
            {t('Bring back')}
          </button>
        </p>
      )}
    </>
  )
}

/** The total so far. Pointing at the row gives what can be changed instead. */
function CourseRow({ course, add, onHide }: { course: CanvasCourse; add?: ClassToAdd; onHide(): void }) {
  const { doc, dispatch } = useStore()
  const s = classOf(course, doc)
  const choose = (value: string) => {
    if (value !== CREATE) return dispatch({ type: 'canvas/match', course: course.id, classId: value })
    const create = classFromCourse(course, doc.subjects)
    dispatch({ type: 'canvas/match', course: course.id, classId: create.id, create })
  }
  return (
    <li className={cx('cv-row', !s && !add && 'open')}>
      <CourseMark course={course} subject={s} size={24} />
      <span className="cv-name" title={course.name}>
        {s?.alias || s?.name || plainName(course) || course.name}
      </span>
      {s && (course.score !== undefined || course.grade) && (
        <span className="cv-score">
          {course.score !== undefined && `${Math.round(course.score * 10) / 10} %`}
          {course.grade && <b>{course.grade}</b>}
        </span>
      )}
      <span className="cv-tools">
        {(!add || add.create) && (
          <select aria-label={t('Class for {course}', { course: course.name })} value={s?.id ?? ''} onChange={(e) => choose(e.target.value)}>
            {!s && <option value="">{t('Set class')}</option>}
            {doc.subjects
              .filter((x) => !x.archived || x.id === s?.id)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {shortName(x)}
                </option>
              ))}
            {!add && <option value={CREATE}>{t('Make a class')}</option>}
          </select>
        )}
        <button type="button" className="btn small cv-hide" aria-label={t('Hide {course}', { course: course.name })} onClick={onHide}>
          {t('Hide')}
        </button>
      </span>
      {add && (
        <button type="button" className="btn small" aria-label={t(add.create ? 'Add {course} as a class' : 'Bring back the class for {course}', { course: course.name })} onClick={(e) => (refocus(e.currentTarget.closest('section')), dispatch({ type: 'canvas/addClasses', classes: [add] }))}>
          {t(add.create ? 'Add' : 'Bring back')}
        </button>
      )}
    </li>
  )
}
