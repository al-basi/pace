// The classes, and everything about one of them, including the rule that decides
// which events are its lectures. The rule shows its effect live.

import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { defaultRule, matchesSubject, shortName, fullName } from '../../../core/subjects'
import type { Subject, SubjectRule } from '../../../core/types'
import { newId, pickColor } from '../../../core/util'
import { ClassMark } from '../ClassMark'
import { MomentField } from '../fields'
import { plural, t } from '../i18n'
import { ClassIconButton } from '../IconPicker'
import { useStore } from '../store'
import { CommitInput, Menu, cx } from '../ui'
import { ColorDot, Fold, Group, Row, Toggle } from './parts'

const words = (s: string) =>
  s
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean)

export function SubjectsTab({ initial }: { initial?: string }) {
  const { doc, dispatch } = useStore()
  const [selected, setSelected] = useState<string | null>(initial && initial !== 'new' ? initial : null)

  // Only right after it is made: when undo brings one back, the keys go on undoing.
  const made = useRef<string | null>(null)
  const add = () => {
    const subject: Subject = { id: newId(), code: 'NEW101', name: '', color: pickColor(doc.subjects.map((s) => s.color)), deadlines: [], rule: defaultRule('NEW101') }
    dispatch({ type: 'subject/add', subject })
    made.current = subject.id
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
  if (subject) return <SubjectEditor key={subject.id} subject={subject} made={made} onBack={() => setSelected(null)} />
  return (
    <Group title={t('Classes')}>
      {doc.subjects.map((s, i) => (
        <div key={s.id} className={cx('set-row set-item set-class', s.archived && 'archived')}>
          <button type="button" onClick={() => setSelected(s.id)}>
            <ClassMark s={s} />
            <span className="set-name">{fullName(s)}</span>
            <span className="set-about">{s.archived ? t('Archived') : (s.alias || s.name) && s.code}</span>
            <ChevronRight size={16} />
          </button>
          <Menu
            label={t('More for {name}', { name: shortName(s) })}
            items={[
              { label: t('Move up'), disabled: i === 0, onSelect: () => dispatch({ type: 'subject/move', id: s.id, to: i - 1 }) },
              { label: t('Move down'), disabled: i === doc.subjects.length - 1, onSelect: () => dispatch({ type: 'subject/move', id: s.id, to: i + 1 }) },
              { label: s.archived ? t('Bring back') : t('Archive'), onSelect: () => dispatch({ type: 'subject/update', id: s.id, patch: { archived: s.archived ? undefined : true } }) },
              { label: t('Delete'), danger: true, onSelect: () => dispatch({ type: 'subject/remove', id: s.id }) }
            ]}
          />
        </div>
      ))}
      <button type="button" className="set-row set-add" onClick={add}>
        <Plus size={16} />
        {t('Add a class')}
      </button>
    </Group>
  )
}

function SubjectEditor({ subject: s, made, onBack }: { subject: Subject; made: MutableRefObject<string | null>; onBack(): void }) {
  const [fresh] = useState(made.current === s.id)
  useEffect(() => void (made.current = null), [made])
  const { doc, all, stats, dispatch } = useStore()
  const update = (patch: Partial<Subject>) => dispatch({ type: 'subject/update', id: s.id, patch })
  const rule = (patch: Partial<SubjectRule>) => update({ rule: { ...s.rule, ...patch } })
  const st = stats.get(s.id)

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
    return { total, counts, samples: [...samples.entries()].slice(0, 8) }
  }, [all, s.id])
  // Events that mention the class but are excluded by the calendar filter, to explain surprises.
  const nearMisses = useMemo(() => (s.rule.calendarIds.length ? all.filter((o) => o.subjectId !== s.id && matchesSubject({ ...s, rule: { ...s.rule, calendarIds: [] } }, o.calendarId, o.title)).length : 0), [all, s])
  const kinds = Object.entries(matched.counts).sort((a, b) => b[1] - a[1])

  return (
    <div className="set-subject">
      <button type="button" className="set-back" onClick={onBack}>
        <ChevronLeft size={16} />
        {t('Classes')}
      </button>
      <header>
        <ClassIconButton s={s} size={48} />
        <CommitInput className="set-title" value={s.alias ?? ''} onCommit={(v) => update({ alias: v.trim() || undefined })} placeholder={s.name || s.code} aria-label={t('What you call it')} title={t('What you call it')} />
      </header>
      <Group>
        <Row label={t('Code')}>
          <CommitInput
            value={s.code}
            required
            aria-label={t('Code')}
            onCommit={(v) => {
              const code = v.trim()
              // Keep the rule in step when it still just matches the old code.
              const followsCode = s.rule.match.length === 1 && s.rule.match[0] === s.code
              update({ code, ...(followsCode ? { rule: { ...s.rule, match: [code] } } : {}) })
            }}
            autoFocus={fresh}
            onFocus={(e) => s.code === 'NEW101' && e.currentTarget.select()}
          />
        </Row>
        <Row label={t('Name')}>
          <CommitInput value={s.name} onCommit={(v) => update({ name: v.trim() })} placeholder={t('Name')} aria-label={t('Name')} />
        </Row>
        <Row label={t('Colour')}>
          <ColorDot value={s.color} label={t('Colour')} onChange={(color) => update({ color })} />
        </Row>
        <Row label={t('Exam')}>
          <MomentField value={s.examAt} clearable onCommit={(examAt) => update({ examAt })} defaultTime="09:00" label={t('Exam')} />
        </Row>
        <Row label={t('Lectures in all')}>
          <label className="set-num">
            <CommitInput type="number" min={0} value={s.totalLectures ? String(s.totalLectures) : ''} placeholder={String(st?.total ?? 0)} aria-label={t('Lectures in all')} onCommit={(v) => update({ totalLectures: Number(v) > 0 ? Math.round(Number(v)) : undefined })} />
          </label>
        </Row>
        <Toggle checked={!!s.autoAttend} onChange={(v) => update({ autoAttend: v || undefined })} label={t('Being there is enough')} hint={t('Lectures count as done when they are over')} />
      </Group>

      <Group title={t('Its events')}>
        <Row label={t('Title has')} hint={t('Separate with commas')}>
          <CommitInput value={s.rule.match.join(', ')} onCommit={(v) => rule({ match: words(v) })} placeholder={s.code} aria-label={t('Title has')} />
        </Row>
        <Row label={t('In')}>
          <span className="set-chips">
            <button type="button" aria-pressed={!s.rule.calendarIds.length} onClick={() => rule({ calendarIds: [] })}>
              {t('Any calendar')}
            </button>
            {doc.calendars.map((c) => {
              const on = s.rule.calendarIds.includes(c.id)
              return (
                <button key={c.id} type="button" aria-pressed={on} onClick={() => rule({ calendarIds: on ? s.rule.calendarIds.filter((x) => x !== c.id) : [...s.rule.calendarIds, c.id] })}>
                  {c.name}
                </button>
              )
            })}
          </span>
        </Row>
        <Fold label={matched.total ? plural(matched.total, 'event found', 'events found') : t('No events found')} value={kinds.map(([k, v]) => `${v} ${t(k)}`).join(', ')}>
          <ul className="set-samples">
            {matched.samples.map(([title, cat]) => (
              <li key={title}>
                {title} <em>{t(cat)}</em>
              </li>
            ))}
            {nearMisses > 0 && <li>{t('{n} more in calendars that are not chosen', { n: nearMisses })}</li>}
          </ul>
        </Fold>
      </Group>

      <Group title={t('Its lectures')} note={t('Titles with “Forelesning” or “Lecture” always count')}>
        <Row label={t('Also with')}>
          <CommitInput value={s.rule.lectureWords.join(', ')} onCommit={(v) => rule({ lectureWords: words(v) })} placeholder={t('plenum, F1')} aria-label={t('Also a lecture with these words')} />
        </Row>
        <Row label={t('Never with')}>
          <CommitInput value={s.rule.excludeWords.join(', ')} onCommit={(v) => rule({ excludeWords: words(v) })} placeholder={t('digital, repetisjon')} aria-label={t('Never a lecture with these words')} />
        </Row>
        <Toggle checked={s.rule.countUnlabeled} onChange={(v) => rule({ countUnlabeled: v })} label={t('Titles that do not say what it is')} />
      </Group>

      <div className="form-actions">
        <button type="button" className="btn small" onClick={() => update({ archived: s.archived ? undefined : true })}>
          {s.archived ? t('Bring back') : t('Archive')}
        </button>
        <button
          type="button"
          className="btn small danger"
          onClick={() => {
            dispatch({ type: 'subject/remove', id: s.id })
            onBack()
          }}
        >
          {t('Delete')}
        </button>
      </div>
    </div>
  )
}
