// Add a calendar: your own, a subscription by link, or a .ics file. After a
// subscription is added, subjects found in it are offered for one-click setup.

import { FileUp, Link as LinkIcon, PenLine } from 'lucide-react'
import { useState } from 'react'
import { defaultRule } from '../../../core/subjects'
import type { Subject } from '../../../core/types'
import { newId, pickColor } from '../../../core/util'
import { plural, t } from '../i18n'
import { api, useStore, type FeedResult } from '../store'
import { ColorField, Field, Modal, Segmented, cx } from '../ui'

type Kind = 'link' | 'local' | 'file'
type Suggestion = NonNullable<FeedResult['suggestions']>[number] & { on: boolean; color: string }

export function AddCalendar({ onClose }: { onClose(): void }) {
  const { doc, dispatch, toast } = useStore()
  const [kind, setKind] = useState<Kind>(doc.calendars.some((c) => c.kind === 'subscribed') ? 'local' : 'link')
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [color, setColor] = useState(pickColor(doc.calendars.map((c) => c.color)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [found, setFound] = useState<{ calendarId: string; list: Suggestion[]; events: number } | null>(null)

  const afterFeed = (res: FeedResult) => {
    setBusy(false)
    if (res.cancelled) return
    if (!res.ok) return setError(res.error ?? t('Something went wrong.'))
    const used = [...doc.subjects.map((s) => s.color)]
    const list = (res.suggestions ?? []).map((s) => {
      const c = pickColor(used)
      used.push(c)
      return { ...s, on: s.lectures > 0, color: c }
    })
    if (!list.length) {
      // The undo message already says it was added.
      if (!res.events) toast(t('This calendar is empty so far.'))
      return onClose()
    }
    setFound({ calendarId: res.calendarId!, list, events: res.events ?? 0 })
  }

  const submit = () => {
    setError('')
    if (kind === 'local') {
      if (!name.trim()) return setError(t('Give the calendar a name.'))
      dispatch({ type: 'calendar/add', calendar: { id: newId(), name: name.trim(), color, visible: true, kind: 'local' } })
      return onClose()
    }
    setBusy(true)
    if (kind === 'link') {
      if (!url.trim()) {
        setBusy(false)
        return setError(t('Paste the iCal link first.'))
      }
      void api.addFeed({ url, name, color }).then(afterFeed)
    } else void api.addFeedFile({ name, color }).then(afterFeed)
  }

  if (found) {
    const patch = (code: string, p: Partial<Suggestion>) => setFound({ ...found, list: found.list.map((s) => (s.code === code ? { ...s, ...p } : s)) })
    const create = () => {
      for (const s of found.list.filter((x) => x.on)) {
        const subject: Subject = { id: newId(), code: s.code, name: s.name, color: s.color, deadlines: [], rule: { ...defaultRule(s.code), calendarIds: [] } }
        dispatch({ type: 'subject/add', subject })
      }
      onClose()
    }
    return (
      <Modal
        title={t('Classes found in this calendar')}
        onClose={onClose}
        footer={
          <>
            <button type="button" className="btn" onClick={onClose}>
              {t('Skip')}
            </button>
            <button type="button" className="btn primary" onClick={create}>
              {t('Add {n}', { n: plural(found.list.filter((s) => s.on).length, 'subject', 'subjects') })}
            </button>
          </>
        }
      >
        <p className="lead">{t('The calendar was added with {n}. These course codes appear in it. Pick the ones you take; you can rename them and change colours now or later.', { n: plural(found.events, 'event', 'events') })}</p>
        <ul className="suggest">
          {found.list.map((s) => (
            <li key={s.code} className={cx(!s.on && 'off')}>
              <input type="checkbox" checked={s.on} onChange={(e) => patch(s.code, { on: e.target.checked })} aria-label={t('Add {code}', { code: s.code })} />
              <label className="suggest-color" style={{ background: s.color }}>
                <input type="color" value={s.color} onChange={(e) => patch(s.code, { color: e.target.value })} aria-label={t('Colour for {code}', { code: s.code })} />
              </label>
              <strong>{s.code}</strong>
              <input value={s.name} placeholder={t('Name')} onChange={(e) => patch(s.code, { name: e.target.value })} aria-label={t('Name for {code}', { code: s.code })} />
              <span className="suggest-count">{t('{l} lectures, {e} events', { l: s.lectures, e: s.events })}</span>
            </li>
          ))}
        </ul>
      </Modal>
    )
  }

  return (
    <Modal
      title={t('Add a calendar')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="button" className="btn primary" onClick={submit} disabled={busy}>
            {busy ? t('Fetching…') : kind === 'local' ? t('Create calendar') : kind === 'link' ? t('Subscribe') : t('Choose file…')}
          </button>
        </>
      }
    >
      <Segmented
        label={t('Kind of calendar')}
        value={kind}
        onChange={(k) => {
          setKind(k)
          setError('')
        }}
        options={[
          { value: 'link', label: t('Subscribe by link') },
          { value: 'local', label: t('My own') },
          { value: 'file', label: t('Import .ics file') }
        ]}
      />
      <p className="lead">
        {kind === 'link' && (
          <>
            <LinkIcon size={14} /> {t('Read-only, kept up to date automatically. Your check-offs and notes are stored here and survive every update.')}
          </>
        )}
        {kind === 'local' && (
          <>
            <PenLine size={14} /> {t('A calendar you edit here, for example Study plan, Exam prep or Events. The assistant can only propose changes in calendars like this.')}
          </>
        )}
        {kind === 'file' && (
          <>
            <FileUp size={14} /> {t('A one-time, read-only copy of a calendar file.')}
          </>
        )}
      </p>
      {kind === 'link' && (
        <>
          <Field label={t('iCal link')}>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/calendar.ics" autoFocus spellCheck={false} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          </Field>
          <ul className="howto">
            <li>
              <strong>{t('Your school’s timetable')}:</strong> {t('look for export, subscribe or iCal there, and copy the link.')}
            </li>
            <li>
              <strong>Google Calendar:</strong> {t('Settings, pick the calendar, then copy “Secret address in iCal format”.')}
            </li>
            <li>
              <strong>{t('Anything else')}:</strong> {t('any link that ends in .ics or starts with webcal:// works.')}
            </li>
          </ul>
        </>
      )}
      <Field label={t('Name')} hint={kind === 'local' ? undefined : t('Optional. Uses the calendar’s own name if left empty.')}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'local' ? t('Exam prep') : t('Timetable')} autoFocus={kind === 'local'} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      </Field>
      <Field label={t('Colour')}>
        <ColorField value={color} onChange={setColor} />
      </Field>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  )
}
