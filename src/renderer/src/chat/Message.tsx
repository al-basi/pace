// One message: what was said, what was looked at, and what it suggests.

import { Image as ImageIcon } from 'lucide-react'
import { memo } from 'react'
import { readRich, type Block } from '../../../core/rich'
import type { ChatMessage, Proposal } from '../../../core/types'
import { t } from '../i18n'
import { cx } from '../ui'
import { ProblemButton } from './Connect'
import { ProposedChanges } from './ProposedChanges'

const TOOL_TEXT: Record<string, string> = {
  list_calendars: 'looked at your calendars',
  list_events: 'read your events',
  list_subjects: 'checked your classes and exams',
  get_lecture_backlog: 'checked your lecture backlog',
  get_planning_rules: 'read your planning rules',
  find_free_time: 'looked for free time',
  get_canvas: 'read Canvas',
  get_notes: 'read your notes and to-dos',
  propose_changes: 'made a proposal',
  ask_user: 'asked you a question'
}

function toolSummary(tools: string[]): string {
  const unique = [...new Set(tools)].map((x) => t(TOOL_TEXT[x] ?? x))
  if (!unique.length) return ''
  const text = unique.length > 1 ? `${unique.slice(0, -1).join(', ')} ${t('and')} ${unique[unique.length - 1]}` : unique[0]
  return text[0].toUpperCase() + text.slice(1)
}

/** **Bold** and `code` inside a line. */
const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => (part.startsWith('**') && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : part.startsWith('`') && part.length > 2 ? <code key={i}>{part.slice(1, -1)}</code> : part))

function List({ start, items }: Extract<Block, { kind: 'list' }>) {
  const Tag = start === undefined ? 'ul' : 'ol'
  let n = (start ?? 1) - 1
  return (
    <Tag>
      {items.map((x, i) => (
        <li key={i} value={start !== undefined && !x.depth ? ++n : undefined} className={x.depth ? 'deep' : undefined} style={x.depth ? { marginLeft: x.depth * 14 } : undefined}>
          {inline(x.text)}
        </li>
      ))}
    </Tag>
  )
}

function Table({ head, rows }: Extract<Block, { kind: 'table' }>) {
  return (
    <table>
      <thead>
        <tr>
          {head.map((c, i) => (
            <th key={i}>{inline(c)}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j}>{inline(c)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Rich({ text }: { text: string }) {
  return (
    <>
      {readRich(text).map((b, i) => {
        if (b.kind === 'list') return <List key={i} {...b} />
        if (b.kind === 'table') return <Table key={i} {...b} />
        if (b.kind === 'code') return <pre key={i}>{b.text}</pre>
        if (b.kind === 'heading')
          return (
            <p key={i}>
              <strong>{inline(b.text)}</strong>
            </p>
          )
        return (
          <p key={i}>
            {b.lines.map((l, j) => (
              <span key={j}>
                {inline(l)}
                {j < b.lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        )
      })}
    </>
  )
}

/** Memoised: a long conversation is not formatted again for every word that streams in. */
export const Message = memo(function Message({ m, proposal }: { m: ChatMessage; proposal?: Proposal }) {
  return (
    <div className={cx('msg', m.role, m.error && 'error')}>
      {m.role === 'assistant' && m.tools && m.tools.length > 0 && <div className="msg-tools">{toolSummary(m.tools)}</div>}
      {m.images && m.images.length > 0 && (
        <div className="msg-images">
          <ImageIcon size={12} /> {m.images.join(', ')}
        </div>
      )}
      {m.text ? (
        <div className="msg-text">
          <Rich text={m.text} />
        </div>
      ) : (
        m.pending && (
          <div className="thinking" role="status" aria-label={t('Thinking')}>
            <span />
            <span />
            <span />
          </div>
        )
      )}
      {m.action && <ProblemButton action={m.action} />}
      {proposal && <ProposedChanges p={proposal} />}
    </div>
  )
})
