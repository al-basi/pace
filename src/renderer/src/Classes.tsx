// One column per class: when it meets, what is left to review and to do, and
// what was written down about it.

import { type SubjectStats, shortName, fullName } from '../../core/subjects'
import { GraduationCap, GripVertical, Plus } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { noteGroups, notePreview, taskGroups } from '../../core/notes'
import { WEEKDAYS, addDays, dayKey, diffDays, fmtDayShort, fmtTime, minutesOfDay, startOfWeek, weekdayOf } from '../../core/time'
import type { Occurrence, Subject } from '../../core/types'
import { indexAmong } from '../../core/util'
import { useUi } from './app-context'
import { ClassMark } from './ClassMark'
import { AddHandIn } from './HandIns'
import { LectureBar } from './home/widgets'
import { t } from './i18n'
import { TaskRow } from './notes/tasks'
import { usePlanner } from './planning'
import { useStore } from './store'
import { colorVar, cx } from './ui'
import { useReorder } from './use-reorder'

const WHAT: Record<string, string> = { lecture: 'Lecture', exercise: 'Exercise', lab: 'Lab', seminar: 'Seminar', exam: 'Exam', study: 'Study', other: 'Event' }

/** Shown before "more". */
const FIRST = 4
const NOTES = 3

export function Classes() {
  const { doc, dispatch } = useStore()
  const ui = useUi()
  const box = useRef<HTMLDivElement>(null)
  const subjects = doc.subjects.filter((s) => !s.archived)
  const ids = subjects.map((s) => s.id)
  const { shown, held, grab, arrows } = useReorder(box, ids, (id, to) => dispatch({ type: 'subject/move', id, to: indexAmong(doc.subjects, ids, id, to) }))
  if (!subjects.length)
    return (
      <div className="classes-empty glass">
        <GraduationCap size={26} />
        <h2>{t('No classes yet')}</h2>
        <p>{t('Add your timetable and Pace finds them, or add one yourself.')}</p>
        <div>
          <button type="button" className="btn primary" onClick={() => ui.openAddCalendar()}>
            {t('Add my timetable')}
          </button>
          <button type="button" className="btn" onClick={() => ui.openSettings('subjects', 'new')}>
            {t('Add a class')}
          </button>
        </div>
      </div>
    )
  return (
    <div className={cx('classes', subjects.length < 5 && 'few')} ref={box} style={{ '--n': subjects.length } as React.CSSProperties}>
      {shown.map((id) => (
        <ClassColumn key={id} s={subjects.find((s) => s.id === id)!} held={held === id} onGrab={subjects.length > 1 ? (e) => grab(e, id) : undefined} onArrows={(e) => arrows(e, id)} />
      ))}
    </div>
  )
}

/** Counts one more lecture as gone through, where there are none in the calendar to tick. */
export function OneMore({ s, st }: { s: Subject; st: SubjectStats }) {
  const { dispatch } = useStore()
  if (!st.counted || st.reviewed >= st.total) return null
  return (
    <button type="button" className="btn small" onClick={() => dispatch({ type: 'subject/update', id: s.id, patch: { lecturesDone: st.reviewed + 1 } })}>
      {t('Reviewed one')}
    </button>
  )
}

function ClassColumn({ s, held, onGrab, onArrows }: { s: Subject; held: boolean; onGrab?(e: React.PointerEvent): void; onArrows(e: React.KeyboardEvent): void }) {
  const { doc, all, stats, now, tz, today } = useStore()
  const ui = useUi()
  const plan = usePlanner()
  const st = stats.get(s.id)!
  const { hour12 } = doc.settings
  // Types kept out of the calendar are ones the user does not go to.
  const meets = useMemo(() => all.filter((o) => o.subjectId === s.id && !o.allDay && o.category !== 'study' && !s.hide?.includes(o.category)), [all, s.id, s.hide])
  const next = meets.find((o) => o.end > now)
  const examDays = s.examAt ? diffDays(today, dayKey(s.examAt, tz)) : null

  return (
    <section className={cx('class glass', held && 'held')} style={colorVar(s.color)} aria-label={fullName(s)} data-item={s.id}>
      <header className="class-top" onPointerDown={onGrab}>
        <button type="button" className="class-head" onClick={() => ui.openSubject(s.id)} title={t('Open this class')}>
          <ClassMark s={s} size={48} />
          <span>
            <b>{fullName(s)}</b>
            {(s.alias || s.name) && <span>{s.code}</span>}
          </span>
        </button>
        {onGrab && (
          <button type="button" className="class-grip" aria-label={t('Move {code}', { code: shortName(s) })} title={t('Drag to move, or use the arrow keys')} onKeyDown={onArrows}>
            <GripVertical size={16} />
          </button>
        )}
      </header>

      <div className="class-week">
        {meets.length > 0 && <WeekStrip meets={meets} />}
        {next ? (
          <button type="button" className="class-next" onClick={(e) => ui.openEvent(next.key, e.currentTarget.getBoundingClientRect())}>
            <b>
              {t(WHAT[next.category])} {next.start <= now ? t('now, until {time}', { time: fmtTime(next.end, tz, hour12) }) : `${dayName(next.start, today, tz)}, ${fmtTime(next.start, tz, hour12)}`}
            </b>
            {next.location && <span>{next.location}</span>}
          </button>
        ) : meets.length ? (
          <p className="class-next">{t('Nothing more scheduled')}</p>
        ) : (
          <button type="button" className="btn small" onClick={() => ui.openSettings('subjects', s.id)}>
            {t('Choose its events')}
          </button>
        )}
      </div>

      {/* Empty when there is nothing to review, but it keeps its row so the classes stay lined up. */}
      <div className="class-progress">
        {st.total > 0 && (
          <>
            <LectureBar st={st} />
            <div>
              <span>{t('{reviewed} of {held} reviewed', { reviewed: st.reviewed, held: st.outOf })}</span>
              <OneMore s={s} st={st} />
              {st.backlog.length > 0 && (
                <button type="button" className="btn small" onClick={() => plan.review({ subjectIds: [s.id] })} title={t('Fit review sessions into the free time left this week')}>
                  {t('Catch up {n}', { n: st.backlog.length })}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <ToDo s={s} />

      <footer>
        {s.examAt && examDays !== null ? (
          <>
            <span>{t('Exam {day}', { day: fmtDayShort(dayKey(s.examAt, tz)) })}</span>
            <b>{examDays > 1 ? t('{n} days', { n: examDays }) : examDays === 1 ? t('Tomorrow') : examDays === 0 ? t('Today') : t('Done')}</b>
          </>
        ) : (
          <button type="button" onClick={() => ui.openSubject(s.id)}>
            {t('Set the exam date')}
          </button>
        )}
      </footer>
    </section>
  )
}

function dayName(at: number, today: string, tz: string): string {
  const day = dayKey(at, tz)
  const days = diffDays(today, day)
  return days === 0 ? t('today') : days === 1 ? t('tomorrow') : fmtDayShort(day)
}

/** This week in small: the pattern of a class is as easy to recognise as its colour. */
function WeekStrip({ meets }: { meets: Occurrence[] }) {
  const { doc, now, tz, today } = useStore()
  const ui = useUi()
  const { weekStart, showWeekends, dayStartHour, dayEndHour, hour12 } = doc.settings
  const start = startOfWeek(today, weekStart)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const week = meets.map((o) => ({ o, day: dayKey(o.start, tz), from: minutesOfDay(o.start, tz) / 60 })).filter((x) => days.includes(x.day))
  const hours = week.map((x) => ({ ...x, to: Math.min(24, x.from + (x.o.end - x.o.start) / 3_600_000) }))
  const top = Math.min(dayStartHour, ...hours.map((x) => x.from))
  const span = Math.max(dayEndHour, ...hours.map((x) => x.to)) - top
  const said = hours.map(({ o, day }) => `${t(WHAT[o.category])} ${t(WEEKDAYS[weekdayOf(day)])} ${fmtTime(o.start, tz, hour12)}`)
  return (
    <button type="button" className="week-strip" onClick={() => ui.goTo(today, 'week')} title={t('Show this week')} aria-label={[t('This week'), ...(said.length ? said : [t('nothing')])].join(', ')}>
      {days
        .filter((d) => showWeekends || ![0, 6].includes(weekdayOf(d)) || hours.some((x) => x.day === d))
        .map((d) => (
          <span key={d} className={cx(d === today && 'today')}>
            <span>
              {hours
                .filter((x) => x.day === d)
                .map(({ o, from, to }) => (
                  <i key={o.key} className={cx(o.category !== 'lecture' && 'other', o.end <= now && 'past')} style={{ top: `${((from - top) / span) * 100}%`, height: `${((to - from) / span) * 100}%` }} />
                ))}
            </span>
            {t(WEEKDAYS[weekdayOf(d)]).slice(0, 2)}
          </span>
        ))}
    </button>
  )
}

/** What there is to do for the class, then the latest of what was written down about it. */
function ToDo({ s }: { s: Subject }) {
  const { doc, tz, today, nextOf } = useStore()
  const ui = useUi()
  const [adding, setAdding] = useState(false)
  const [everything, setEverything] = useState(false)
  const add = useRef<HTMLButtonElement>(null)
  const tasks = taskGroups(doc, today, tz, s.id, nextOf).flatMap((g) => (g.id === 'done' ? [] : g.tasks))
  // One more takes no more room than the button that hides it.
  const long = tasks.length > FIRST + 1
  const notes = noteGroups(doc.notes.filter((n) => n.subjectId === s.id), [], today).flatMap((g) => g.notes)
  return (
    <div className="class-todo task-group">
      <h3>
        {t('To do')}
        <button ref={add} type="button" className="class-add" aria-label={t('Add a hand-in to {code}', { code: shortName(s) })} title={t('Add a hand-in')} aria-expanded={adding} onClick={() => setAdding(!adding)}>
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
        {(long && !everything ? tasks.slice(0, FIRST) : tasks).map((task) => (
          <TaskRow key={task.id} task={task} hideClass />
        ))}
      </ul>
      {long && (
        <button type="button" className="class-more" onClick={() => setEverything(!everything)}>
          {everything ? t('Show fewer') : t('{n} more', { n: tasks.length - FIRST })}
        </button>
      )}
      {notes.length > 0 && (
        <div className="class-notes">
          {notes.slice(0, NOTES).map((n) => (
            <button key={n.id} type="button" className="note-peek" onClick={() => ui.openNotes(n.id)}>
              <NotePreview text={n.text} />
            </button>
          ))}
          {notes.length > NOTES && (
            <button type="button" className="class-more" onClick={() => ui.openSubject(s.id)}>
              {t('{n} more', { n: notes.length - NOTES })}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function NotePreview({ text }: { text: string }) {
  const { title, body } = notePreview(text)
  return (
    <>
      {title && <b>{title}</b>}
      <span>{body}</span>
    </>
  )
}
