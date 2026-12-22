// What the school's Canvas has for the user: hand-ins, announcements and grades.

import { Check as CheckIcon, ChevronDown, ExternalLink } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import { classFromCourse, classOf, gradeText, groupHandIns, isIgnored, isUnread, unreadAnnouncements, type CanvasAnnouncement, type CanvasCourse, type CanvasKind, type CanvasSnapshot, type CanvasView, type HandInGroup, type HandInRow } from '../../../core/canvas'
import type { Block } from '../../../core/canvas-html'
import { dayKey, fmtDayShort, fmtTime } from '../../../core/time'
import type { Subject } from '../../../core/types'
import { useUi } from '../app-context'
import { ClassMark } from '../ClassMark'
import { plural, t } from '../i18n'
import { api, useStore } from '../store'
import { Check, IconButton, cx } from '../ui'
import { CanvasStatus } from './CanvasStatus'
import { ConnectCanvas } from './ConnectCanvas'
import { useCanvas } from './use-canvas'

export function Canvas() {
  const view = useCanvas()
  const [connecting, setConnecting] = useState<CanvasKind | null>(null)
  if (!view) return null
  const { connection } = view
  if (!connection || connecting)
    return <ConnectCanvas key={connecting} start={{ kind: connecting ?? 'token', address: connection ? new URL(connection.origin).host : '' }} onDone={() => setConnecting(null)} onCancel={connection ? () => setConnecting(null) : undefined} />
  return <Connected view={view} kind={connection.kind} onConnect={setConnecting} />
}

function Connected({ view, kind, onConnect }: { view: CanvasView; kind: CanvasKind; onConnect(kind: CanvasKind): void }) {
  const { snapshot } = view
  return (
    <div className="cv">
      {snapshot && (
        <>
          <HandIns snapshot={snapshot} />
          {kind === 'token' ? (
            <Announcements snapshot={snapshot} />
          ) : (
            <section className="cv-panel glass" aria-label={t('Announcements')}>
              <h2>{t('Announcements')}</h2>
              <p className="cv-none">{t('The calendar feed has hand-ins only.')}</p>
              <button type="button" className="btn small" onClick={() => onConnect('token')}>
                {t('Use a token instead')}
              </button>
            </section>
          )}
        </>
      )}
      <div className="cv-side">
        {snapshot && kind === 'token' && <Grades snapshot={snapshot} />}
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

// ---- Hand-ins --------------------------------------------------------------------

const GROUPS: Record<HandInGroup, string> = { overdue: 'Overdue', today: 'Today', tomorrow: 'Tomorrow', week: 'Next 7 days', later: 'Later', done: 'Done' }

function HandIns({ snapshot }: { snapshot: CanvasSnapshot }) {
  const { doc, now } = useStore()
  const [showDone, setShowDone] = useState(false)
  const groups = useMemo(() => groupHandIns(snapshot, doc, now), [snapshot, doc, now])
  const open = groups.filter((g) => g.group !== 'done')
  const done = groups.find((g) => g.group === 'done')
  return (
    <section className="cv-panel glass" aria-label={t('To hand in')}>
      <h2>{t('To hand in')}</h2>
      {!open.length && <p className="cv-none">{t('Nothing open.')}</p>}
      {open.map(({ group, rows }) => (
        <div key={group} className={cx('cv-group', group === 'overdue' && 'overdue')}>
          <h3>{t(GROUPS[group])}</h3>
          <ul>
            {rows.map((r) => (
              <HandInItem key={r.handIn.id} row={r} />
            ))}
          </ul>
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
  const code = subject?.code ?? course.code
  const day = dayKey(handIn.dueAt, tz)
  return (
    <li className={cx('cv-row', done && 'done')}>
      {subject && deadline && (
        <Check
          small
          checked={done}
          label={done ? t('Mark {title} as not handed in', { title: handIn.title }) : t('Mark {title} as handed in', { title: handIn.title })}
          onChange={(v) => dispatch({ type: 'subject/update', id: subject.id, patch: { deadlines: subject.deadlines.map((d) => (d.id === deadline.id ? { ...d, done: v || undefined } : d)) } })}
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
  const list = snapshot.announcements.filter((a) => !isIgnored(a.course, doc.canvas)).sort((a, b) => first.get(a.id)! - first.get(b.id)! || b.postedAt - a.postedAt)
  const unread = unreadAnnouncements(snapshot, doc)
  return (
    <section className="cv-panel glass" aria-label={t('Announcements')}>
      <header>
        <h2>{t('Announcements')}</h2>
        {unread.length > 1 && (
          <button type="button" className="btn small" onClick={() => dispatch({ type: 'canvas/read', ids: unread.map((a) => a.id) })}>
            {t('Mark all as read')}
          </button>
        )}
      </header>
      {!list.length && <p className="cv-none">{t('Nothing here yet.')}</p>}
      <ul>
        {list.map((a) => (
          <AnnouncementItem key={a.id} a={a} course={snapshot.courses.find((c) => c.id === a.course)} />
        ))}
      </ul>
    </section>
  )
}

function AnnouncementItem({ a, course }: { a: CanvasAnnouncement; course?: CanvasCourse }) {
  const { doc, tz, dispatch } = useStore()
  const [open, setOpen] = useState(false)
  const id = useId()
  const subject = course ? classOf(course, doc) : null
  const unread = isUnread(a, doc)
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
          <span>{[subject?.code ?? course?.code, a.author, `${fmtDayShort(dayKey(a.postedAt, tz))}, ${fmtTime(a.postedAt, tz, doc.settings.hour12)}`].filter(Boolean).join(', ')}</span>
        </button>
        {unread && (
          <IconButton label={t('Mark {title} as read', { title: a.title })} className="cv-read" onClick={read}>
            <CheckIcon size={15} />
          </IconButton>
        )}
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
  const courses = snapshot.courses.filter((c) => !isIgnored(c.id, doc.canvas))
  const totals = courses.filter((c) => c.score !== undefined || c.grade)
  const latest = snapshot.grades.flatMap((g) => {
    const course = courses.find((c) => c.id === g.course)
    return course ? [{ g, course }] : []
  })
  return (
    <section className="cv-panel glass" aria-label={t('Grades')}>
      <h2>{t('Grades')}</h2>
      {!totals.length && !latest.length && <p className="cv-none">{t('No grades yet.')}</p>}
      {totals.length > 0 && (
        <ul className="cv-totals">
          {totals.map((c) => (
            <li key={c.id} className="cv-row">
              <CourseMark course={c} subject={classOf(c, doc)} />
              <span className="cv-name">{classOf(c, doc)?.name || c.name}</span>
              {c.score !== undefined && <span className="cv-score">{Math.round(c.score * 10) / 10} %</span>}
              {c.grade && <b>{c.grade}</b>}
            </li>
          ))}
        </ul>
      )}
      {latest.length > 0 && (
        <ul>
          {latest.slice(0, 12).map(({ g, course }) => (
            <li key={g.id} className="cv-row">
              <span className="cv-main">
                <b>{g.title}</b>
                <span>
                  {classOf(course, doc)?.code ?? course.code}, {fmtDayShort(dayKey(g.gradedAt, tz))}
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

const [IGNORE, CREATE] = ['ignore', 'create']

function Courses({ snapshot }: { snapshot: CanvasSnapshot }) {
  const { doc, dispatch } = useStore()
  const rank = (c: CanvasCourse) => (isIgnored(c.id, doc.canvas) ? 2 : classOf(c, doc) ? 1 : 0)
  const courses = [...snapshot.courses].sort((a, b) => rank(a) - rank(b))
  const choose = (course: CanvasCourse, value: string) => {
    if (value === CREATE) {
      const create = classFromCourse(course, doc.subjects)
      return dispatch({ type: 'canvas/match', course: course.id, classId: create.id, create })
    }
    dispatch({ type: 'canvas/match', course: course.id, classId: value === IGNORE ? null : value })
  }
  const removed = snapshot.handIns.filter((h) => doc.canvas.removed.includes(h.id)).length
  return (
    <>
      <h2>{t('Courses')}</h2>
      <ul className="cv-courses">
        {courses.map((c) => {
          const s = classOf(c, doc)
          const ignored = isIgnored(c.id, doc.canvas)
          return (
            <li key={c.id} className={cx('cv-row', ignored && 'ignored')}>
              <CourseMark course={c} subject={s} />
              <span className="cv-name" title={c.name}>
                {c.name}
              </span>
              <select className={cx(!s && !ignored && 'open')} aria-label={t('Class for {course}', { course: c.name })} value={ignored ? IGNORE : (s?.id ?? '')} onChange={(e) => choose(c, e.target.value)}>
                {!s && !ignored && <option value="">{t('Choose a class')}</option>}
                {doc.subjects
                  .filter((x) => !x.archived || x.id === s?.id)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.code}
                    </option>
                  ))}
                <option value={CREATE}>{t('Make a class')}</option>
                <option value={IGNORE}>{t('Ignore')}</option>
              </select>
            </li>
          )
        })}
      </ul>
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
