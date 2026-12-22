// How the connection is doing, and the way out of it. On the Canvas screen and in Settings.

import { Plus, RefreshCw } from 'lucide-react'
import { assistantReads, type CanvasProblemCode, type CanvasView } from '../../../core/canvas'
import { dayKey, fmtDayShort, fmtTime } from '../../../core/time'
import { t } from '../i18n'
import { api, useStore } from '../store'
import { IconButton, Menu, Switch, cx } from '../ui'
import { Group } from '../settings/parts'
import { useCanvas } from './use-canvas'

/** Trying again does not help here: the login itself is the problem. */
const LOGIN_PROBLEMS: CanvasProblemCode[] = ['loginOver', 'tokenRejected', 'refused', 'feedGone', 'sealed', 'moved']

export function CanvasStatus({ view, onReconnect }: { view: CanvasView; onReconnect(): void }) {
  const { doc, tz, today, toast, dispatch } = useStore()
  const { connection, busy, problem, snapshot } = view
  if (!connection) return null
  const at = snapshot?.fetchedAt
  const day = at && dayKey(at, tz)
  const end = (handIns: 'keep' | 'remove') => {
    api.disconnectCanvas(handIns)
    if (connection.kind === 'login') toast(t('Canvas is disconnected. To end the login everywhere, log out of Canvas in your browser.'))
    else if (handIns === 'keep') toast(t('Canvas is disconnected.'))
  }
  return (
    <div className="cv-status">
      <div>
        <b>{new URL(connection.origin).host}</b>
        <span aria-live="polite">{busy ? t('Updating…') : at && day ? t('Updated {when}', { when: `${day === today ? '' : `${fmtDayShort(day)} `}${fmtTime(at, tz, doc.settings.hour12)}` }) : ''}</span>
      </div>
      <IconButton label={t('Update from Canvas')} className={cx('cv-refresh', busy && 'spin')} onClick={() => void api.refreshCanvas()}>
        <RefreshCw size={15} />
      </IconButton>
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
