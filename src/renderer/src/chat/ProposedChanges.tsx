// What an answer suggests, in the conversation where it was asked for.

import type { Proposal } from '../../../core/types'
import { useUi } from '../app-context'
import { t } from '../i18n'
import { describeChange } from '../ProposalBar'
import { api, useStore } from '../store'

const VERBS = { create_event: 'Add', update_event: 'Move', delete_event: 'Remove', create_calendar: 'Calendar', create_todo: 'To-do', update_todo: 'To-do', create_note: 'Note' } as const
const SHOWN = 6

export function ProposedChanges({ p }: { p: Proposal }) {
  const { doc, tz, dispatch, undoLabel } = useStore()
  const ui = useUi()
  const open = p.changes.filter((c) => c.status === 'pending')
  const pending = p.status === 'pending' && open.length > 0
  const list = p.changes.filter((c) => c.op !== 'create_calendar')
  const accepted = list.filter((c) => c.status === 'accepted').length
  const resolve = (yes: boolean) => dispatch({ type: 'proposal/resolve', proposalId: p.id, accept: yes ? open.map((c) => c.id) : [], reject: yes ? [] : open.map((c) => c.id), at: Date.now() })
  const latest = doc.proposals[doc.proposals.length - 1]?.id === p.id
  return (
    <div className="changes">
      <ul>
        {list.slice(0, SHOWN).map((ch) => {
          // Once accepted, a move no longer has an "after": the event is already there.
          const d = describeChange(ch, doc, tz, doc.settings.hour12)
          return (
            <li key={ch.id}>
              <span>{t(VERBS[ch.op])}</span>
              <b title={d.title}>{ch.op === 'create_event' ? ch.title : d.title.replace(/^(Move|Delete) “(.*)”$/, '$2')}</b>
              <span className="when">{d.detail}</span>
            </li>
          )
        })}
      </ul>
      <div className="changes-foot">
        {list.length > SHOWN && (
          <button type="button" className="link" onClick={() => ui.goTo(describeChange(list[0], doc, tz, false).day ?? doc.ui.date, 'week')}>
            {t('{n} more', { n: list.length - SHOWN })}
          </button>
        )}
        {pending ? (
          <>
            <span />
            <button type="button" className="btn small" onClick={() => resolve(false)}>
              {t('Discard')}
            </button>
            <button type="button" className="btn small spark" onClick={() => resolve(true)}>
              {t('Accept')}
            </button>
          </>
        ) : (
          <>
            <span>{accepted === list.length ? t('Done') : accepted ? t('{n} of {total} accepted', { n: accepted, total: list.length }) : t('Discarded')}</span>
            {accepted > 0 && latest && undoLabel === 'Proposal applied' && (
              <button type="button" className="btn small" onClick={() => api.undo()}>
                {t('Undo')}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
