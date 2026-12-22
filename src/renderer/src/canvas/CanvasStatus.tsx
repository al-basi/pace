// How the connection is doing, how to update it, and the way out of it.

import { Plus, RefreshCw } from 'lucide-react'
import { assistantReads, type CanvasProblemCode, type CanvasView } from '../../../core/canvas'
import { dayKey, fmtDayShort, fmtTime } from '../../../core/time'
import { t } from '../i18n'
import { api, useStore } from '../store'
import { Menu, Switch, cx } from '../ui'
import { Group } from '../settings/parts'
import { useCanvas } from './use-canvas'

/** Trying again does not help here: the login itself is the problem. */
const LOGIN_PROBLEMS: CanvasProblemCode[] = ['loginOver', 'tokenRejected', 'refused', 'feedGone', 'sealed', 'moved']

/** When Canvas was last asked, and asking again. */
export function CanvasUpdate({ view, className }: { view: CanvasView; className?: string }) {
  const { doc, tz, today } = useStore()
  const at = view.snapshot?.fetchedAt
  const day = at && dayKey(at, tz)
  const when = at && day ? `${day === today ? '' : `${fmtDayShort(day)} `}${fmtTime(at, tz, doc.settings.hour12)}` : ''
  const text = view.busy ? t('Updating…') : !when ? t('Update') : view.problem ? t('Not updated since {when}', { when }) : t('Updated {when}', { when })
  return (
    <button type="button" className={cx('btn cv-refresh', className, view.busy && 'spin', view.problem && 'late')} title={view.problem ? t(view.problem.text) : t('Update from Canvas now. It also updates by itself.')} onClick={() => void api.refreshCanvas()}>
      <RefreshCw size={14} />
      <span aria-live="polite">{text}</span>
    </button>
  )
}

export function CanvasStatus({ view, onReconnect }: { view: CanvasView; onReconnect(): void }) {
  const { doc, toast, dispatch } = useStore()
  const { connection, problem } = view
  if (!connection) return null
  const end = (handIns: 'keep' | 'remove') => {
    api.disconnectCanvas(handIns)
    if (connection.kind === 'login') toast(t('Canvas is disconnected. To end the login everywhere, log out of Canvas in your browser.'))
    else if (handIns === 'keep') toast(t('Canvas is disconnected.'))
  }
  return (
    <div className="cv-status">
      <b>{new URL(connection.origin).host}</b>
      <Menu
        label={t('Disconnect Canvas')}
        buttonClass="btn small cv-disconnect"
        items={[
          { label: t('Keep the hand-ins'), onSelect: () => end('keep') },
          { label: t('Remove the hand-ins'), onSelect: () => end('remove') }
        ]}
      >
        {t('Disconnect')}
      </Menu>
      {connection.kind !== 'feed' && <Switch checked={assistantReads(doc.canvas, connection.kind)} onChange={(on) => dispatch({ type: 'canvas/assistant', on })} label={t('The assistant can read announcements and grades')} />}
      {problem && (
        <p role="alert">
          {t(problem.text)}
          {LOGIN_PROBLEMS.includes(problem.code) && (
            <button type="button" className="link" onClick={onReconnect}>
              {t('Connect again')}
            </button>
          )}
        </p>
      )}
    </div>
  )
}

export function CanvasSettings({ onClose }: { onClose(): void }) {
  const { dispatch } = useStore()
  const view = useCanvas()
  const show = () => {
    dispatch({ type: 'ui/update', patch: { screen: 'canvas' } })
    onClose()
  }
  return (
    <Group title={t('Canvas')}>
      {view?.connection ? (
        <CanvasStatus view={view} onReconnect={show} />
      ) : (
        <button type="button" className="set-row set-add" onClick={show}>
          <Plus size={16} />
          {t('Connect Canvas')}
        </button>
      )}
    </Group>
  )
}
