// One column per class: what is next, what to hand in, what to catch up on, and the exam.

import { GraduationCap, Plus } from 'lucide-react'
import { openDeadlines } from '../../core/headline'
import { dayKey, diffDays, fmtDayShort, fmtTime } from '../../core/time'
import type { Subject } from '../../core/types'
import { useUi } from './app-context'
import { LectureBar, usePlanner } from './home/widgets'
import { t } from './i18n'
import { useStore } from './store'
import { Check, colorVar, cx } from './ui'

const WHAT: Record<string, string> = { lecture: 'Lecture', exercise: 'Exercise', lab: 'Lab', seminar: 'Seminar', exam: 'Exam', study: 'Study', other: 'Event' }

export function Classes() {
  const { doc } = useStore()
  const ui = useUi()
  const subjects = doc.subjects.filter((s) => !s.archived)
  if (!subjects.length)
    return (
      <div className="classes-empty glass">
        <GraduationCap size={26} />
        <h2>{t('No classes yet')}</h2>
        <p>{t('Add your timetable and Chroniq finds them, or add one yourself.')}</p>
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
    <div className="classes">
      {subjects.map((s) => (
        <ClassColumn key={s.id} s={s} />
      ))}
    </div>
  )
}

function ClassColumn({ s }: { s: Subject }) {
  const { doc, all, stats, now, tz, today, dispatch } = useStore()
  const ui = useUi()
  const plan = usePlanner()
  const st = stats.get(s.id)!
  const { hour12 } = doc.settings
  const next = all.find((o) => o.subjectId === s.id && o.end > now && !o.allDay && o.category !== 'study')
  const due = openDeadlines([s], now)
  const overdue = s.deadlines.filter((d) => !d.done && d.dueAt < now)
  const setDone = (id: string, done: boolean) => dispatch({ type: 'subject/update', id: s.id, patch: { deadlines: s.deadlines.map((d) => (d.id === id ? { ...d, done: done || undefined } : d)) } })
  const examDays = s.examAt ? diffDays(today, dayKey(s.examAt, tz)) : null

  const row = (d: Subject['deadlines'][number], late: boolean) => {
    const days = diffDays(today, dayKey(d.dueAt, tz))
    return (
      <li key={d.id}>
        <Check small checked={false} onChange={() => setDone(d.id, true)} label={t('Mark {title} as handed in', { title: d.title })} />
        <div>
          <b>{d.title}</b>
          <span className={cx((late || days < 2) && 'soon')}>
            {late ? t('Overdue since {day}', { day: fmtDayShort(dayKey(d.dueAt, tz)) }) : days === 0 ? t('Today, {time}', { time: fmtTime(d.dueAt, tz, hour12) }) : days === 1 ? t('Tomorrow, {time}', { time: fmtTime(d.dueAt, tz, hour12) }) : `${fmtDayShort(dayKey(d.dueAt, tz))}, ${fmtTime(d.dueAt, tz, hour12)}`}
          </span>
        </div>
        <button type="button" className="btn small" onClick={() => ui.askAssistant(t('Plan time for {title} in {code} before it is due.', { title: d.title, code: s.code }), true)}>
          {t('Plan')}
        </button>
      </li>
    )
  }

  return (
    <section className="class glass" style={colorVar(s.color)} aria-label={s.code}>
      <button type="button" className="class-head" onClick={() => ui.openSubject(s.id)} title={t('Open this class')}>
        <h2>{s.name || s.code}</h2>
        <span>{s.name ? s.code : ''}</span>
      </button>
      <p className="class-next">{next ? `${t(WHAT[next.category])} ${next.start <= now ? t('now, until {time}', { time: fmtTime(next.end, tz, hour12) }) : `${fmtDayShort(dayKey(next.start, tz))}, ${fmtTime(next.start, tz, hour12)}`}${next.location ? `, ${next.location}` : ''}` : t('Nothing scheduled')}</p>

      <LectureBar st={st} />
      <div className="class-line">
        <span>{t('{reviewed} of {held} lectures reviewed', { reviewed: st.reviewed, held: st.held })}</span>
        {st.backlog.length > 0 && (
          <button type="button" className="btn small" onClick={() => plan({ subjectIds: [s.id] })} title={t('Fit review sessions into the free time left this week')}>
            {t('Catch up {n}', { n: st.backlog.length })}
          </button>
        )}
      </div>

      <h3>{t('To hand in')}</h3>
      {due.length + overdue.length > 0 ? (
        <ul className="class-list">
          {overdue.map((d) => row(d, true))}
          {s.deadlines.filter((d) => !d.done && d.dueAt >= now).sort((a, b) => a.dueAt - b.dueAt).map((d) => row(d, false))}
        </ul>
      ) : (
        <p className="class-none">{t('Nothing open.')}</p>
      )}
      <button type="button" className="class-add" onClick={() => ui.openSubject(s.id)}>
        <Plus size={14} /> {t('Add')}
      </button>

      <footer>
        {s.examAt && examDays !== null ? (
          <>
            <span>{t('Exam {day}', { day: fmtDayShort(dayKey(s.examAt, tz)) })}</span>
            <b>{examDays > 0 ? t('{n} days', { n: examDays }) : examDays === 0 ? t('Today') : t('Done')}</b>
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
