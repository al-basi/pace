// One row: the keys that open the small window from any program, and whether they do.

import { useEffect, useState } from 'react'
import { shortcutOf, shortcutText } from '../../../core/shortcut'
import { t } from '../i18n'
import { api, useStore } from '../store'
import { cx } from '../ui'
import { Row } from './parts'

const HELD = ['Control', 'Alt', 'AltGraph', 'Shift', 'Meta', 'OS']

export function CaptureRow() {
  const { doc, info } = useStore()
  const { on, keys } = doc.settings.capture
  const [listening, setListening] = useState(false)
  const [problem, setProblem] = useState('')
  const name = (k: string) => shortcutText(k, info.platform)
  const taken = (k: string) => t('Another program uses {keys}. Press the keys to choose others.', { keys: name(k) })
  // They may have been taken since they were chosen.
  useEffect(() => {
    void api.captureKeys().then((works) => !works && setProblem(taken(keys)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const choose = async (next: typeof doc.settings.capture) => setProblem((await api.captureKeys(next)) ? '' : taken(next.keys))
  const stop = () => {
    if (listening) (setListening(false), setProblem(''))
  }
  const press = (e: React.KeyboardEvent) => {
    if (!listening || e.key === 'Tab') return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') return stop()
    if (HELD.includes(e.key) || e.repeat) return
    if (e.getModifierState('AltGraph') && e.key.length === 1) return setProblem(t('Those keys type {character}. Press others.', { character: e.key }))
    const next = shortcutOf(e)
    if (!next) return setProblem(t('Hold two of Ctrl, Alt and Shift, and press a letter or a number.'))
    setListening(false)
    void choose({ on: true, keys: next })
  }
  const hint = problem || (on && !doc.settings.keepRunning ? t('Works until you close Pace') : '')
  return (
    <Row label={t('Write from any program')} hint={hint} error={!!problem}>
      <button
        type="button"
        className="btn small"
        aria-label={listening ? t('Press the keys') : t('Change the keys, now {keys}', { keys: name(keys) })}
        onClick={() => (setProblem(''), setListening(true))}
        onBlur={stop}
        onKeyDown={press}
      >
        {listening ? t('Press the keys') : name(keys)}
      </button>
      <button type="button" role="switch" aria-checked={on} aria-label={t('Write from any program')} className={cx('switch', on && 'on')} onClick={() => void choose({ on: !on, keys })}>
        <span />
      </button>
    </Row>
  )
}
