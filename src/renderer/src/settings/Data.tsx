import { useState } from 'react'
import { TEMPLATES } from '../../../core/defaults'
import { plural, t } from '../i18n'
import { api, useStore } from '../store'
import { Group, Row } from './parts'

export function DataTab({ onClose }: { onClose(): void }) {
  const { info, doc, dispatch, toast } = useStore()
  const [confirmDemo, setConfirmDemo] = useState(false)
  const save = async () => {
    const res = await api.exportBackup()
    if (res.ok) toast(t('Backup saved.'))
    else if (res.error) toast(res.error, { error: true })
  }
  const restore = async () => {
    const res = await api.importBackup()
    if (res.ok) {
      toast(t('Backup restored. Your previous data was kept as a snapshot.'))
      onClose()
    } else if (res.error) toast(t('Nothing was changed. {error}', { error: res.error }), { error: true })
  }
  return (
    <>
      <Group title={t('Backup')} note={t('Everything is saved on this computer, with a copy for each of the last ten days')}>
        <Row label={t('Save everything to a file')}>
          <button type="button" className="btn small" onClick={() => void save()}>
            {t('Save')}
          </button>
        </Row>
        <Row label={t('Restore from a file')} hint={t('Replaces what is here. A copy is kept first.')}>
          <button type="button" className="btn small" onClick={() => void restore()}>
            {t('Choose')}
          </button>
        </Row>
        <Row label={t('Data folder')}>
          <button type="button" className="btn small" onClick={() => api.showInFolder(info.dataDir)}>
            {t('Show')}
          </button>
        </Row>
      </Group>
      <Group title={t('Start from a setup')} note={t('Replaces the home screen and some planning rules. It can be undone.')}>
        {TEMPLATES.map((tpl) => (
          <Row key={tpl.id} label={t(tpl.name)} hint={t(tpl.description)}>
            <button
              type="button"
              className="btn small"
              aria-label={t('Use {name}', { name: t(tpl.name) })}
              onClick={() => {
                dispatch({ type: 'template/apply', id: tpl.id })
                onClose()
              }}
            >
              {t('Use')}
            </button>
          </Row>
        ))}
      </Group>
      <Group>
        <Row label={t('Demo week')} hint={confirmDemo ? t('This replaces your {n}. A copy is kept first.', { n: plural(doc.events.length, 'event', 'events') }) : undefined}>
          {confirmDemo ? (
            <>
              <button type="button" className="btn small" onClick={() => setConfirmDemo(false)}>
                {t('Cancel')}
              </button>
              <button
                type="button"
                className="btn small danger"
                onClick={async () => {
                  await api.loadDemo()
                  onClose()
                }}
              >
                {t('Replace')}
              </button>
            </>
          ) : (
            <button type="button" className="btn small" onClick={() => setConfirmDemo(true)}>
              {t('Load')}
            </button>
          )}
        </Row>
      </Group>
    </>
  )
}
