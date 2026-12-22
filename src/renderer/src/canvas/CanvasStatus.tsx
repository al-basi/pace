// How the connection is doing, and the way out of it. On the Canvas screen and in Settings.

import { RefreshCw } from 'lucide-react'
import type { CanvasProblemCode, CanvasView } from '../../../core/canvas'
import { dayKey, fmtDayShort, fmtTime } from '../../../core/time'
import { t } from '../i18n'
import { api, useStore } from '../store'
import { IconButton, Menu, cx } from '../ui'
import { useCanvas } from './use-canvas'

/** Trying again does not help here: the login itself is the problem. */
const LOGIN_PROBLEMS: CanvasProblemCode[] = ['tokenRejected', 'refused', 'feedGone', 'sealed', 'moved']

export function CanvasStatus({ view, onReconnect }: { view: CanvasView; onReconnect(): void }) {
  const { doc, tz, today, toast } = useStore()
  const { connection, busy, problem, snapshot } = view
  if (!connection) return null
  const at = snapshot?.fetchedAt
  const day = at && dayKey(at, tz)
  const end = (handIns: 'keep' | 'remove') => {
    api.disconnectCanvas(handIns)
    if (handIns === 'keep') toast(t('Canvas is disconnected.'))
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
    <section className="group">
      <h3>{t('Canvas')}</h3>
      {view?.connection ? (
        <CanvasStatus view={view} onReconnect={show} />
      ) : (
        <button type="button" className="btn" onClick={show}>
          {t('Connect Canvas')}
        </button>
      )}
    </section>
  )
}
