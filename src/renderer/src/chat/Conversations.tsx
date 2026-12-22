// The list of conversations, in place of the messages. Everything in it works
// from the keyboard: arrows move, Enter opens, F2 renames, Delete deletes.

import { Pencil, Search, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ageOf, findConversations, isAnswering, lastAt, snippet, type Age } from '../../../core/conversations'
import { WEEKDAYS, dayKey, fmtDayShort, fmtTime, weekdayOf } from '../../../core/time'
import type { Conversation } from '../../../core/types'
import { plural, t } from '../i18n'
import { useStore } from '../store'
import { IconButton, cx } from '../ui'

/** Title, when, and what still needs the user. */
export function ConversationLabel({ c, inList, found }: { c: Conversation; /** Under a heading that already says how old it is. */ inList?: boolean; found?: string }) {
  const { doc, tz, now } = useStore()
  const day = dayKey(lastAt(c), tz)
  const age = ageOf(c, now, tz)
  const time = fmtTime(lastAt(c), tz, doc.settings.hour12)
  const waiting = doc.proposals
    .filter((p) => p.status === 'pending' && c.messages.some((m) => m.proposalId === p.id))
    .flatMap((p) => p.changes.filter((ch) => ch.status === 'pending' && ch.op !== 'create_calendar')).length
  return (
    <>
      <b>{c.title}</b>
      <span className="convo-meta">
        {isAnswering({ conversations: [c] }) ? (
          <em>{t('Answering…')}</em>
        ) : waiting > 0 ? (
          <em>{t('{n} waiting', { n: plural(waiting, 'suggestion', 'suggestions') })}</em>
        ) : (
          found || (age === 'Today' || (age === 'Yesterday' && inList) ? time : age === 'Yesterday' ? `${t('Yesterday')} ${time}` : age === 'Last 7 days' ? t(WEEKDAYS[weekdayOf(day)]) : fmtDayShort(day))
        )}
      </span>
    </>
  )
}

export function Conversations({ onOpen }: { onOpen(id: string): void }) {
  const { doc, tz, now, dispatch } = useStore()
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const list = findConversations(doc.conversations, query)
  const groups = new Map<Age, Conversation[]>()
  for (const c of list) groups.set(ageOf(c, now, tz), [...(groups.get(ageOf(c, now, tz)) ?? []), c])

  useEffect(() => search.current?.focus({ preventScroll: true }), [])

  const rows = () => [...(box.current?.querySelectorAll<HTMLElement>('.convo-open') ?? [])]
  const indexOf = (el: Element | null) => rows().findIndex((r) => r.parentElement === el?.closest('.convo'))
  /** Focuses a row; above the first one is the search box. */
  const focusRow = (i: number) => (i < 0 ? search.current : rows()[Math.min(i, rows().length - 1)])?.focus()
  const remove = (c: Conversation) => {
    // Move on before the row disappears, or the keyboard ends up nowhere.
    const i = rows().findIndex((r) => r.dataset.id === c.id)
    focusRow(i < rows().length - 1 ? i + 1 : i - 1)
    dispatch({ type: 'chat/remove', conversationId: c.id })
  }
  const endRename = (id: string, title?: string) => {
    if (title?.trim()) dispatch({ type: 'chat/rename', conversationId: id, title })
    setRenaming(null)
    window.setTimeout(() => rows().find((r) => r.dataset.id === id)?.focus())
  }

  return (
    <div
      className="convos"
      ref={box}
      onKeyDown={(e) => {
        const focused = list.find((c) => c.id === (e.target as HTMLElement).dataset.id)
        if (e.key === 'ArrowDown') focusRow(indexOf(document.activeElement) + 1)
        else if (e.key === 'ArrowUp') focusRow(indexOf(document.activeElement) - 1)
        else if (e.key === 'F2' && focused) setRenaming(focused.id)
        else if (e.key === 'Delete' && focused && !isAnswering({ conversations: [focused] })) remove(focused)
        else return
        e.preventDefault()
      }}
    >
      <label className="convo-search">
        <Search size={15} />
        <input ref={search} type="text" value={query} placeholder={t('Search')} aria-label={t('Search conversations')} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && list[0] && onOpen(list[0].id)} />
      </label>
      <div className="convo-scroll">
        {[...groups].map(([age, items]) => (
          <section key={age} aria-label={t(age)}>
            <h3>{t(age)}</h3>
            <ul>
              {items.map((c) => (
                <li key={c.id} className={cx('convo', c.id === doc.ui.conversationId && 'on')}>
                  {renaming === c.id ? (
                    <Rename title={c.title} onEnd={(title) => endRename(c.id, title)} />
                  ) : (
                    <>
                      <button type="button" className="convo-open" data-id={c.id} aria-current={c.id === doc.ui.conversationId || undefined} onClick={() => onOpen(c.id)}>
                        <ConversationLabel c={c} inList found={snippet(c, query)} />
                      </button>
                      <IconButton label={t('Rename (F2)')} onClick={() => setRenaming(c.id)}>
                        <Pencil size={14} />
                      </IconButton>
                      {!isAnswering({ conversations: [c] }) && (
                        <IconButton label={t('Delete')} onClick={() => remove(c)}>
                          <Trash2 size={14} />
                        </IconButton>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!list.length && <p className="convo-none">{query ? t('Nothing found.') : t('No conversations yet.')}</p>}
      </div>
    </div>
  )
}

function Rename({ title, onEnd }: { title: string; onEnd(title?: string): void }) {
  const [text, setText] = useState(title)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.select(), [])
  return (
    <input
      ref={input}
      className="convo-rename"
      value={text}
      maxLength={80}
      aria-label={t('Name of the conversation')}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onEnd(text)}
      onKeyDown={(e) => {
        // The keys belong to the field while it is open, Escape included.
        e.stopPropagation()
        if (e.key === 'Enter') onEnd(text)
        if (e.key === 'Escape') onEnd()
      }}
    />
  )
}
