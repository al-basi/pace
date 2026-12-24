// Ctrl+K: find anything, go anywhere, or save what was typed.

import { shortName } from '../../../core/subjects'
import { ArrowRight, Bell, CalendarDays, FileUp, GraduationCap, ListTodo, Search as SearchIcon, StickyNote } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { classOf } from '../../../core/canvas'
import { readThought } from '../../../core/notes'
import { fold } from '../../../core/desk'
import { search, type Hit } from '../../../core/search'
import { dayKey, fmtTime } from '../../../core/time'
import type { Screen } from '../../../core/types'
import { useUi } from '../app-context'
import { useCanvas } from '../canvas/use-canvas'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { colorVar, cx, useEscape } from '../ui'
import { useSaveThought } from './Capture'
import { dayText } from './tasks'

interface Row {
  id: string
  icon: ReactNode
  title: string
  meta?: string
  run(): void
  /** The first of the rows that save instead of find. */
  first?: boolean
}

const PLACES: [string, Screen][] = [['Home', 'dashboard'], ['Calendar', 'calendar'], ['Classes', 'classes'], ['Notes', 'notes'], ['Canvas', 'canvas']]

export function Search({ onClose }: { onClose(): void }) {
  const { doc, all, tz, now, today, dispatch } = useStore()
  const ui = useUi()
  const canvas = useCanvas()
  const saveThought = useSaveThought()
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  useEscape(onClose)

  const announcements = useMemo(() => (canvas?.snapshot?.announcements ?? []).map((a) => ({ ...a, subjectId: canvas?.snapshot?.courses.filter((c) => c.id === a.course).map((c) => classOf(c, doc)?.id)[0] })), [canvas, doc])
  const hits = useMemo(() => search(text, { doc, occurrences: all, announcements, now }), [text, doc, all, announcements, now])

  const open = (h: Hit) => {
    if (h.kind === 'note' || h.kind === 'todo') return ui.openNotes(h.id)
    if (h.kind === 'class' || h.kind === 'handIn' || h.kind === 'exam') return ui.openSubject(h.subjectId!)
    if (h.kind === 'news') return dispatch({ type: 'ui/update', patch: { screen: 'canvas' } })
    if (h.kind !== 'event') return
    ui.goTo(dayKey(h.at, tz))
    ui.openEvent(h.id)
  }
  const row = (h: Hit): Row => {
    const s = doc.subjects.find((x) => x.id === h.subjectId)
    const day = 'at' in h ? dayText(dayKey(h.at, tz), today) : ''
    const when = h.kind === 'event' && !h.allDay ? `${day}, ${fmtTime(h.at, tz, doc.settings.hour12)}` : day
    const icon = {
      note: <StickyNote size={16} />,
      todo: <ListTodo size={16} />,
      handIn: <FileUp size={16} />,
      exam: <GraduationCap size={16} />,
      news: <Bell size={16} />,
      event: <CalendarDays size={16} />,
      class: s ? <ClassMark s={s} size={20} /> : null
    }[h.kind]
    const said = h.kind === 'class' ? [h.title === s?.code ? '' : s?.code] : [h.text, h.kind !== 'event' && shortName(s), 'done' in h && h.done ? t('done') : when]
    return { id: `${h.kind}:${h.id}`, icon, title: h.title, meta: said.filter(Boolean).join(', '), run: () => open(h) }
  }

  const query = fold(text.trim())
  const rows: Row[] = []
  if (query) {
    const go = (id: string, title: string, run: () => void) => fold(title).startsWith(query) && rows.push({ id, icon: <ArrowRight size={16} />, title, meta: t('Go to'), run })
    for (const [label, screen] of PLACES) go(screen, t(label), () => dispatch({ type: 'ui/update', patch: { screen } }))
    go('settings', t('Settings'), () => ui.openSettings())
    rows.push(...hits.map(row))
    const note = readThought(text, 'note', doc.subjects, today)
    const todo = readThought(text, 'todo', doc.subjects, today)
    const about = (x: typeof note) => [shortName(doc.subjects.find((s) => s.id === x?.subjectId)), x?.dueOn && dayText(x.dueOn, today)].filter(Boolean).join(', ')
    if (note?.kind === 'note') rows.push({ id: 'save-note', icon: <StickyNote size={16} />, title: t('Save as a note'), meta: about(note), run: () => saveThought(note), first: true })
    if (todo) rows.push({ id: 'save-todo', icon: <ListTodo size={16} />, title: t('Add as a to-do'), meta: about(todo), run: () => saveThought(todo), first: note?.kind !== 'note' })
  }
  const chosen = Math.min(at, rows.length - 1)
  useEffect(() => {
    list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' })
  }, [chosen])
  const run = (r: Row | undefined) => {
    if (!r) return
    onClose()
    r.run()
  }

  return (
    <div className="scrim at-top" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="quick find" role="dialog" aria-modal="true" aria-label={t('Search')}>
        <div className="find-field">
          <SearchIcon size={18} />
          <input
            autoFocus
            spellCheck={false}
            value={text}
            placeholder={t('Search, or write something to save')}
            role="combobox"
            aria-expanded={rows.length > 0}
            aria-controls="find-rows"
            aria-activedescendant={rows[chosen] && `find-${chosen}`}
            onChange={(e) => (setText(e.target.value), setAt(0))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') run(rows[chosen])
              const step = e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey) ? 1 : e.key === 'ArrowUp' || e.key === 'Tab' ? -1 : 0
              if (!step) return
              e.preventDefault()
              if (rows.length) setAt((chosen + step + rows.length) % rows.length)
            }}
          />
        </div>
        {rows.length > 0 && (
          <div className="quick-options" role="listbox" id="find-rows" ref={list}>
            {rows.map((r, i) => (
              <button key={r.id} id={`find-${i}`} type="button" tabIndex={-1} role="option" aria-selected={i === chosen} className={cx('quick-option', i === chosen && 'on', r.first && i > 0 && 'parted')} onMouseMove={() => i !== chosen && setAt(i)} onClick={() => run(r)} style={colorVar('var(--accent)')}>
                {r.icon}
                <strong>{r.title}</strong>
                {r.meta && <span>{r.meta}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
