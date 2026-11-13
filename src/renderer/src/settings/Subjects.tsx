// Subjects: everything about a subject is edited here, including the rule that
// decides which events are its lectures. The rule shows its effect live.

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { defaultRule, matchesSubject } from '../../../core/subjects'
import { dayKey, fmtDayShort, parseLocalIso, toLocalIso } from '../../../core/time'
import type { Subject, SubjectRule } from '../../../core/types'
import { newId, pickColor } from '../../../core/util'
import { plural, t } from '../i18n'
import { useStore } from '../store'
import { ColorField, CommitInput, Field, IconButton, Switch, colorVar, cx } from '../ui'

const words = (s: string) =>
  s
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean)

export function SubjectsTab({ initial }: { initial?: string }) {
  const { doc, stats, dispatch } = useStore()
  const [selected, setSelected] = useState<string | null>(initial && initial !== 'new' ? initial : (doc.subjects[0]?.id ?? null))

  const add = () => {
    const subject: Subject = { id: newId(), code: 'NEW101', name: '', color: pickColor(doc.subjects.map((s) => s.color)), deadlines: [], rule: defaultRule('NEW101') }
    dispatch({ type: 'subject/add', subject })
    setSelected(subject.id)
  }
  const handledNew = useRef(false)
  useEffect(() => {
    if (initial !== 'new' || handledNew.current) return
    handledNew.current = true
    add()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const subject = doc.subjects.find((s) => s.id === selected)

  return (
    <div className="split">
      <div className="split-list">
        {doc.subjects.map((s, i) => (
          <div key={s.id} className={cx('split-item', s.id === selected && 'on', s.archived && 'archived')} style={colorVar(s.color)}>
            <button type="button" onClick={() => setSelected(s.id)}>
              <span className="side-emoji">{s.emoji ?? s.code.slice(0, 1)}</span>
              <span>
                <strong>{s.code}</strong>
                <em>{s.archived ? t('archived') : s.name || t('No name yet')}</em>
              </span>
              {!!stats.get(s.id)?.backlog.length && <span className="side-debt">{stats.get(s.id)!.backlog.length}</span>}
            </button>
            <IconButton label={t('Move up')} onClick={() => dispatch({ type: 'subject/move', id: s.id, to: i - 1 })} className={i === 0 ? 'disabled' : ''}>
              <ArrowUp size={13} />
            </IconButton>
            <IconButton label={t('Move down')} onClick={() => dispatch({ type: 'subject/move', id: s.id, to: i + 1 })} className={i === doc.subjects.length - 1 ? 'disabled' : ''}>
              <ArrowDown size={13} />
            </IconButton>
          </div>
        ))}
        <button type="button" className="btn" onClick={add}>
          <Plus size={14} /> {t('Add subject')}
        </button>
      </div>
      <div className="split-detail">{subject ? <SubjectEditor key={subject.id} subject={subject} onDeleted={() => setSelected(null)} /> : <p className="lead">{t('Subjects tie lectures, exams and deadlines together. Add one, or subscribe to your timetable and Semester will suggest them from the course codes.')}</p>}</div>
    </div>
  )
}

function SubjectEditor({ subject: s, onDeleted }: { subject: Subject; onDeleted(): void }) {
  const { doc, all, tz, stats, dispatch } = useStore()
  const update = (patch: Partial<Subject>) => dispatch({ type: 'subject/update', id: s.id, patch })
  const rule = (patch: Partial<SubjectRule>) => update({ rule: { ...s.rule, ...patch } })
  const st = stats.get(s.id)
  const [newDeadline, setNewDeadline] = useState({ title: '', due: '' })

  // What the rule catches right now, by type.
  const matched = useMemo(() => {
    const counts: Record<string, number> = {}
    const samples = new Map<string, string>()
    let total = 0
    for (const o of all) {
      if (o.subjectId !== s.id) continue
      total++
      counts[o.category] = (counts[o.category] ?? 0) + 1
      if (!samples.has(o.title)) samples.set(o.title, o.category)
    }
    return { total, counts, samples: [...samples.entries()].slice(0, 6) }
  }, [all, s.id])
  // Events that mention the subject but are excluded by the calendar filter, to explain surprises.
  const nearMisses = useMemo(() => (s.rule.calendarIds.length ? all.filter((o) => o.subjectId !== s.id && matchesSubject({ ...s, rule: { ...s.rule, calendarIds: [] } }, o.calendarId, o.title)).length : 0), [all, s])

  return (
    <div className="form">
      <div className="form-row">
        <Field label={t('Code')} hint={t('Short name shown in the calendar')}>
          <CommitInput
            value={s.code}
            onCommit={(v) => {
              const code = v.trim() || s.code
              // Keep the rule in step when it still just matches the old code.
              const followsCode = s.rule.match.length === 1 && s.rule.match[0] === s.code
              update({ code, ...(followsCode ? { rule: { ...s.rule, match: [code] } } : {}) })
            }}
            autoFocus={s.code === 'NEW101'}
            onFocus={(e) => s.code === 'NEW101' && e.currentTarget.select()}
          />
        </Field>
        <Field label={t('Icon')} hint={t('An emoji, optional')}>
          <CommitInput value={s.emoji ?? ''} onCommit={(v) => update({ emoji: [...v.trim()].slice(0, 2).join('') || undefined })} className="emoji-input" placeholder="📐" />
        </Field>
      </div>
      <Field label={t('Full name')}>
        <CommitInput value={s.name} onCommit={(v) => update({ name: v.trim() })} placeholder={t('Matematikk 3')} />
      </Field>
      <Field label={t('Colour')} hint={t('Used for blocks, progress bars and proposals')}>
        <ColorField value={s.color} onChange={(color) => update({ color })} />
      </Field>
      <div className="form-row">
        <Field label={t('Exam')} hint={t('Date and time')}>
          <input type="datetime-local" value={s.examAt ? toLocalIso(s.examAt, tz).slice(0, 16) : ''} onChange={(e) => update({ examAt: e.target.value ? parseLocalIso(e.target.value, tz) : undefined })} />
        </Field>
        <Field label={t('Lectures in total')} hint={t('If you know it. Otherwise counted from the calendar')}>
          <CommitInput type="number" min={0} value={s.totalLectures ? String(s.totalLectures) : ''} placeholder={String(st?.total ?? 0)} onCommit={(v) => update({ totalLectures: Number(v) > 0 ? Math.round(Number(v)) : undefined })} />
        </Field>
      </div>
      <Switch checked={!!s.autoAttend} onChange={(v) => update({ autoAttend: v || undefined })} label={t('Count attended lectures as done automatically')} hint={t('For subjects where showing up is enough. Otherwise a lecture is done only when you tick it off.')} />

      <h4>{t('Which events belong to this subject')}</h4>
      <Field label={t('Text contains any of')} hint={t('Comma-separated. Usually the course code')}>
        <CommitInput value={s.rule.match.join(', ')} onCommit={(v) => rule({ match: words(v) })} placeholder={s.code} />
      </Field>
      <Field label={t('Only in these calendars')} hint={t('None ticked means all calendars')}>
        <div className="checks">
          {doc.calendars.map((c) => (
            <label key={c.id}>
              <input type="checkbox" checked={s.rule.calendarIds.includes(c.id)} onChange={(e) => rule({ calendarIds: e.target.checked ? [...s.rule.calendarIds, c.id] : s.rule.calendarIds.filter((x) => x !== c.id) })} />
              {c.name}
            </label>
          ))}
        </div>
      </Field>
      <h4>{t('Which of them are lectures')}</h4>
      <p className="hint">{t('Built in: “Forelesning” and “Lecture” are lectures; “Øving”, “Lab”, “Kollokvie”, “Seminar” and “Eksamen” are their own types and do not count toward lecture progress.')}</p>
      <div className="form-row">
        <Field label={t('Also a lecture if it contains')} hint={t('Comma-separated, optional')}>
          <CommitInput value={s.rule.lectureWords.join(', ')} onCommit={(v) => rule({ lectureWords: words(v) })} placeholder={t('plenum, F1')} />
        </Field>
        <Field label={t('Never a lecture if it contains')} hint={t('Comma-separated, optional')}>
          <CommitInput value={s.rule.excludeWords.join(', ')} onCommit={(v) => rule({ excludeWords: words(v) })} placeholder={t('digital, repetisjon')} />
        </Field>
      </div>
      <Switch checked={s.rule.countUnlabeled} onChange={(v) => rule({ countUnlabeled: v })} label={t('Count events with no type as lectures')} hint={t('For calendars where the title is just the course name.')} />

      <div className="rule-preview">
        <strong>
          {matched.total
            ? t('This rule matches {n}: {parts}.', {
                n: plural(matched.total, 'event', 'events'),
                parts: Object.entries(matched.counts)
                  .sort((a, b) => b[1] - a[1])
                  .map(([k, v]) => `${v} ${t(k)}`)
                  .join(', ')
              })
            : t('This rule matches no events yet.')}
        </strong>
        {matched.samples.map(([title, cat]) => (
          <span key={title} className="rule-sample">
            <span className={cx('pill', cat === 'lecture' ? 'good' : 'muted')}>{t(cat)}</span> {title}
          </span>
        ))}
        {nearMisses > 0 && <span className="hint">{t('{n} more mention it in calendars that are not ticked.', { n: nearMisses })}</span>}
      </div>

      <h4>{t('Deadlines')}</h4>
      <ul className="deadlines">
        {s.deadlines.map((d) => (
          <li key={d.id} className={cx(d.done && 'done')}>
            <input type="checkbox" checked={!!d.done} onChange={(e) => update({ deadlines: s.deadlines.map((x) => (x.id === d.id ? { ...x, done: e.target.checked || undefined } : x)) })} aria-label={t('Done')} />
            <span>{d.title}</span>
            <em>{fmtDayShort(dayKey(d.dueAt, tz))}</em>
            <IconButton label={t('Remove deadline')} onClick={() => update({ deadlines: s.deadlines.filter((x) => x.id !== d.id) })}>
              <Trash2 size={13} />
            </IconButton>
          </li>
        ))}
        <li className="deadline-add">
          <input value={newDeadline.title} placeholder={t('Øving 10, lab report…')} onChange={(e) => setNewDeadline({ ...newDeadline, title: e.target.value })} aria-label={t('Deadline title')} />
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

      <div className="form-actions">
        <button type="button" className="btn" onClick={() => update({ archived: s.archived ? undefined : true })}>
          {s.archived ? t('Bring back from archive') : t('Archive subject')}
        </button>
        <button
          type="button"
          className="btn danger"
          onClick={() => {
            dispatch({ type: 'subject/remove', id: s.id })
            onDeleted()
          }}
        >
          <Trash2 size={14} /> {t('Delete subject')}
        </button>
      </div>
      <p className="hint">{t('Archiving hides a finished subject but keeps its history. Deleting can be undone with Ctrl+Z.')}</p>
    </div>
  )
}
