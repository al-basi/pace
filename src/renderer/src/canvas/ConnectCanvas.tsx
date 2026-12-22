// The two ways into a school's Canvas. What is typed here goes to the main process and is not kept.

import { ExternalLink } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { CALENDAR_PAGE, TOKEN_PAGE, schoolOrigin, type CanvasKind, type CanvasProblem } from '../../../core/canvas'
import { t } from '../i18n'
import { api } from '../store'
import { Segmented } from '../ui'

const WAYS: Record<CanvasKind, { gives: string; page: string; open: string; path: string; field: string }> = {
  token: { gives: 'Hand-ins, what you have handed in, announcements and grades.', page: TOKEN_PAGE, open: 'Open Canvas settings', path: 'Press “New Access Token”, then “Generate Token”.', field: 'Paste the token' },
  feed: { gives: 'Hand-ins only. No announcements, no grades, and not what you have handed in.', page: CALENDAR_PAGE, open: 'Open Canvas calendar', path: 'Press “Calendar Feed” at the side and copy the link.', field: 'Paste the link' }
}

export function ConnectCanvas({ start, onDone, onCancel }: { start: { kind: CanvasKind; address: string }; onDone(): void; onCancel?(): void }) {
  const [kind, setKind] = useState(start.kind)
  const [address, setAddress] = useState(start.address)
  const [secret, setSecret] = useState('')
  const [problem, setProblem] = useState<CanvasProblem | null>(null)
  const [busy, setBusy] = useState(false)
  const id = useId()
  const way = WAYS[kind]
  const origin = schoolOrigin(address)

  const connect = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setProblem(null)
    const wrong = await api.connectCanvas(kind === 'token' ? { kind, address, token: secret } : { kind, link: secret })
    setBusy(false)
    if (wrong) return setProblem(wrong)
    setSecret('')
    onDone()
  }

  return (
    <form className="cv-connect glass" onSubmit={connect} aria-label={t('Connect Canvas')}>
      <h2>{t('Connect Canvas')}</h2>
      <Segmented
        label={t('How to connect')}
        value={kind}
        onChange={(k) => {
          setKind(k)
          setSecret('')
          setProblem(null)
        }}
        options={[
          { value: 'token', label: t('Access token') },
          { value: 'feed', label: t('Calendar feed') }
        ]}
      />
      <p>{t(way.gives)}</p>
      <ol>
        <li>
          <label htmlFor={`${id}-address`}>{t('The address of your Canvas')}</label>
          <input id={`${id}-address`} name="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="school.instructure.com" spellCheck={false} autoComplete="off" />
        </li>
        <li>
          <span>{t(way.path)}</span>
          <button type="button" className="btn small" disabled={!origin} onClick={() => origin && api.openExternal(origin + way.page)}>
            {t(way.open)} <ExternalLink size={13} />
          </button>
        </li>
        <li>
          <label htmlFor={`${id}-secret`}>{t(way.field)}</label>
          <input id={`${id}-secret`} name="secret" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} spellCheck={false} autoComplete="off" />
        </li>
      </ol>
      {problem && <p role="alert">{t(problem.text)}</p>}
      <footer>
        <button type="submit" className="btn primary" disabled={busy || !secret.trim() || (kind === 'token' && !address.trim())}>
          {busy ? t('Connecting…') : t('Connect')}
        </button>
        {onCancel && (
          <button type="button" className="btn quiet" onClick={onCancel}>
            {t('Cancel')}
          </button>
        )}
      </footer>
    </form>
  )
}
