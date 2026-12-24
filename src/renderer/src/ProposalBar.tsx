// Review of what the assistant proposed. Sits above the calendar while a
// proposal is pending. In the views the suggestions light up and everything
// else steps back; "Current" flips to the calendar as it is now, to compare.

import { shortName, labelFor } from '../../core/subjects'
import { CalendarPlus, Check as CheckIcon, ChevronDown, ListTodo, MessageSquare, MoveRight, Pencil, Sparkles, StickyNote, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { dayKey, fmtDayShort, fmtTime } from '../../core/time'
import { notePreview } from '../../core/notes'
import { inCalendar } from '../../core/proposals'
import type { Change, Doc, Proposal } from '../../core/types'
import { useUi } from './app-context'
import { plural, t } from './i18n'
import { useStore } from './store'
import { IconButton, colorVar, cx } from './ui'

export function sourceName(source: string): string {
  if (source === 'autoplan') return t('the built-in planner')
  if (source === 'chat:chatgpt') return 'ChatGPT'
  if (source === 'chat:claude') return 'Claude Code'
  if (source === 'chat:codex') return 'Codex'
  return t('your assistant (MCP)')
}

/** Day to show for a proposal: where its first change lands. */
export function proposalDay(p: Proposal, doc: Doc, tz: string): string | null {
  for (const ch of p.changes) {
    if (ch.op === 'create_event') return dayKey(ch.start, tz)
    const ev = ch.op === 'update_event' || ch.op === 'delete_event' ? doc.events.find((e) => e.id === ch.eventId) : undefined
    if (ch.op === 'update_event') return dayKey(ch.patch.start ?? ev?.start ?? 0, tz)
    if (ev) return dayKey(ev.start, tz)
  }
  return null
}

export function describeChange(ch: Change, doc: Doc, tz: string, hour12: boolean): { icon: keyof typeof ICONS; title: string; detail: string; color?: string; day?: string } {
  const when = (start: number, end: number) => `${fmtDayShort(dayKey(start, tz))}, ${fmtTime(start, tz, hour12)}–${fmtTime(end, tz, hour12)}`
  if (ch.op === 'create_calendar') return { icon: 'calendar', title: t('New calendar “{name}”', { name: ch.name }), detail: t('Created when you accept an event in it'), color: ch.color }
  if (ch.op === 'create_event') {
    const subject = doc.subjects.find((s) => s.id === ch.subjectId)
    return { icon: 'add', title: ch.title, detail: when(ch.start, ch.end), color: subject?.color, day: dayKey(ch.start, tz) }
  }
  if (ch.op === 'create_todo' || ch.op === 'update_todo' || ch.op === 'create_note') {
    const todo = ch.op === 'update_todo' ? doc.todos.find((x) => x.id === ch.todoId) : undefined
    const subject = doc.subjects.find((s) => s.id === (ch.op === 'update_todo' ? (ch.patch.subjectId ?? todo?.subjectId) : ch.subjectId))
    const base = { detail: shortName(subject) || subject?.name || '', color: subject?.color }
    if (ch.op === 'create_note') {
      const { title, body } = notePreview(ch.text)
      return { ...base, icon: 'note', title: title ?? body }
    }
    if (ch.op === 'create_todo') return { ...base, icon: 'todo', title: ch.title, detail: ch.dueOn ? fmtDayShort(ch.dueOn) : base.detail }
    const due = ch.patch.dueOn
    const detail = ch.done ? t('Done') : ch.done === false ? t('Open again') : due ? fmtDayShort(due) : due === null ? t('No day') : base.detail
    return { ...base, icon: ch.done ? 'done' : 'edit', title: ch.patch.title ?? todo?.title ?? t('A to-do that no longer exists'), detail }
  }
  const ev = doc.events.find((e) => e.id === ch.eventId)
  const subject = doc.subjects.find((s) => s.id === ev?.subjectId)
  const name = ev && labelFor(ev.title, subject)
  const color = subject?.color ?? doc.calendars.find((c) => c.id === ev?.calendarId)?.color
  if (ch.op === 'delete_event') return { icon: 'delete', title: t('Delete “{title}”', { title: name ?? t('an event that no longer exists') }), detail: ev ? when(ev.start, ev.end) : '', color, day: ev ? dayKey(ev.start, tz) : undefined }
  const start = ch.patch.start ?? ev?.start ?? 0
  const end = ch.patch.end ?? ev?.end ?? 0
  const moved = ev && (start !== ev.start || end !== ev.end)
  return {
    icon: 'move',
    title: ch.patch.title && ch.patch.title !== ev?.title ? t('Rename “{from}” to “{to}”', { from: name ?? '', to: ch.patch.title }) : t('Move “{title}”', { title: name ?? '' }),
    detail: moved && ev ? `${when(ev.start, ev.end)} → ${when(start, end)}` : when(start, end),
    color,
    day: dayKey(start, tz)
  }
}

const ICONS = { add: CalendarPlus, move: MoveRight, delete: Trash2, calendar: CalendarPlus, todo: ListTodo, edit: Pencil, done: CheckIcon, note: StickyNote }

export function ProposalBar() {
  const { doc, pending, tz, dispatch, compare, setCompare } = useStore()
  const ui = useUi()
  const [open, setOpen] = useState(false)
  if (!pending.length) return null
  return (
    <div className="proposals">
      {pending.map((p) => {
        const todo = p.changes.filter((c) => c.status === 'pending')
        const resolve = (accept: string[], reject: string[]) => dispatch({ type: 'proposal/resolve', proposalId: p.id, accept, reject, at: Date.now() })
        const day = proposalDay(p, doc, tz)
        // The conversation already explains it and has the buttons.
        const home = doc.conversations.find((c) => c.messages.some((m) => m.proposalId === p.id))
        const inChat = doc.ui.dockOpen && !!home && home.id === doc.ui.conversationId
        return (
          <section key={p.id} className="proposal" aria-label={t('Proposal')}>
            <header>
              <span className="proposal-spark">
                <Sparkles size={16} />
              </span>
              <button type="button" className="proposal-title" onClick={() => day && ui.goTo(day, doc.ui.view === 'month' ? 'month' : 'week')} title={t('Show in the calendar')}>
                <strong>{t('{n} from {who}', { n: plural(todo.filter((c) => c.op !== 'create_calendar').length, 'suggestion', 'suggestions'), who: sourceName(p.source) })}</strong>
                {p.rationale && !open && !inChat && <span>{p.rationale}</span>}
              </button>
              {todo.some(inCalendar) && (
                <div className="segmented compare" role="radiogroup" aria-label={t('Compare')}>
                  <button type="button" role="radio" aria-checked={!compare} onClick={() => setCompare(false)}>
                    {t('Suggested')}
                  </button>
                  <button type="button" role="radio" aria-checked={compare} onClick={() => setCompare(true)} title={t('See the calendar as it is now')}>
                    {t('Current')}
                  </button>
                </div>
              )}
              {!inChat && (
                <>
                  <button type="button" className="btn spark" onClick={() => resolve(todo.map((c) => c.id), [])}>
                    <CheckIcon size={14} /> {t('Accept all')}
                  </button>
                  <button type="button" className="btn" onClick={() => resolve([], todo.map((c) => c.id))}>
                    {t('Reject')}
                  </button>
                  <IconButton label={t('Ask for a new version')} onClick={() => ui.askAssistant(t('Change the proposal: '), false, home?.id)}>
                    <MessageSquare size={15} />
                  </IconButton>
                </>
              )}
              <IconButton label={open ? t('Hide details') : t('Show each change')} onClick={() => setOpen(!open)} className={cx('chev', open && 'open')}>
                <ChevronDown size={16} />
              </IconButton>
            </header>
            {open && (
              <div className="proposal-body">
                {p.rationale && <p className="proposal-why">{p.rationale}</p>}
                <ul>
                  {todo.map((ch, i) => {
                    const d = describeChange(ch, doc, tz, doc.settings.hour12)
                    const Icon = ICONS[d.icon]
                    return (
                      <li key={ch.id} style={{ ...colorVar(d.color ?? 'var(--spark)'), animationDelay: `${Math.min(i, 12) * 35}ms` }}>
                        <button type="button" className="proposal-change" onClick={() => d.day && ui.goTo(d.day)} disabled={!d.day}>
                          <Icon size={14} />
                          <span className="proposal-change-title">{d.title}</span>
                          <span className="proposal-change-when">{d.detail}</span>
                        </button>
                        {ch.op !== 'create_calendar' && (
                          <>
                            <IconButton label={t('Accept this change')} onClick={() => resolve([ch.id], [])} className="ok">
                              <CheckIcon size={14} />
                            </IconButton>
                            <IconButton label={t('Reject this change')} onClick={() => resolve([], [ch.id])}>
                              <X size={14} />
                            </IconButton>
                          </>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
