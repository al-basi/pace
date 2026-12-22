// One message: what was said, what was looked at, and what it suggests.

import { Image as ImageIcon } from 'lucide-react'
import { memo } from 'react'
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

/** Minimal formatting for answers: paragraphs, bullet lists and **bold**. */
function Rich({ text }: { text: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => (part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part.startsWith('`') ? <code key={i}>{part.slice(1, -1)}</code> : part))
  const blocks = text.trim().split(/\n{2,}/)
  return (
    <>
      {blocks.map((block, i) => {
        const lines = block.split('\n')
        if (lines.length >= 2 && lines.every((l) => l.trim().startsWith('|'))) {
          const rows = lines
            .filter((l) => !/^\s*\|[\s:|-]+\|?\s*$/.test(l))
            .map((l) =>
              l
                .trim()
                .replace(/^\||\|$/g, '')
                .split('|')
                .map((c) => c.trim())
            )
          return (
            <table key={i}>
              <thead>
                <tr>
                  {rows[0].map((c, j) => (
                    <th key={j}>{inline(c)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(1).map((r, j) => (
                  <tr key={j}>
                    {r.map((c, k) => (
                      <td key={k}>{inline(c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
        if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>
              ))}
            </ul>
          )
        }
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <span key={j}>
                {inline(l.replace(/^#+\s*/, ''))}
                {j < lines.length - 1 && <br />}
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
