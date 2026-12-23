import { Archive, Bot, CalendarDays, Clock3, GraduationCap, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { isValidTimeZone } from '../../../core/time'
import type { Settings as SettingsType } from '../../../core/types'
import type { SettingsTab } from '../app-context'
import { DateField } from '../fields'
import { t } from '../i18n'
import { api, useStore } from '../store'
import { useUpdate } from '../use-update'
import { CommitInput, Modal, Segmented, cx } from '../ui'
import { AssistantTab } from './Assistant'
import { CalendarsTab } from './Calendars'
import { CaptureRow } from './CaptureRow'
import { DataTab } from './Data'
import { Group, Num, Row, Toggle } from './parts'
import { PlanningTab } from './Planning'
import { SubjectsTab } from './Subjects'

const TABS: { id: SettingsTab; label: string; Icon: typeof Bot }[] = [
  { id: 'general', label: 'General', Icon: SlidersHorizontal },
  { id: 'calendars', label: 'Calendars', Icon: CalendarDays },
  { id: 'subjects', label: 'Classes', Icon: GraduationCap },
  { id: 'rules', label: 'Planning', Icon: Clock3 },
  { id: 'assistant', label: 'Assistant', Icon: Bot },
  { id: 'data', label: 'Data', Icon: Archive }
]

export function Settings({ tab: initialTab, subjectId, onClose }: { tab?: SettingsTab; subjectId?: string; onClose(): void }) {
  const { info } = useStore()
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? 'general')
  // Choosing "Classes" again leads from one class back to all of them.
  const [visit, setVisit] = useState(0)
  return (
    <Modal title={t('Settings')} onClose={onClose} wide>
      <div className="settings">
        <nav className="settings-nav" aria-label={t('Settings sections')}>
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} type="button" className={cx(tab === id && 'on')} aria-current={tab === id} onClick={() => (setTab(id), setVisit(visit + 1))}>
              <Icon size={16} />
              {t(label)}
            </button>
          ))}
          <span>Pace {info.version}</span>
        </nav>
        <div className="settings-pane" key={`${tab}${visit}`}>
          {tab === 'general' && <General />}
          {tab === 'calendars' && <CalendarsTab onClose={onClose} />}
          {tab === 'subjects' && <SubjectsTab initial={visit ? undefined : subjectId} />}
          {tab === 'rules' && <PlanningTab />}
          {tab === 'assistant' && <AssistantTab />}
          {tab === 'data' && <DataTab onClose={onClose} />}
        </div>
      </div>
    </Modal>
  )
}

function LeadRow({ label, value, options, onChange }: { label: string; value: number | null; options: number[]; onChange(v: number | null): void }) {
  const text = (m: number) => (m === 0 ? t('When it starts') : m < 60 ? t('{n} minutes before', { n: m }) : m === 60 ? t('1 hour before') : m < 1440 ? t('{n} hours before', { n: m / 60 }) : m === 1440 ? t('1 day before') : m === 10080 ? t('1 week before') : t('{n} days before', { n: m / 1440 }))
  const all = value === null || options.includes(value) ? options : [...options, value].sort((a, b) => a - b)
  return (
    <Row label={label}>
      <select value={value ?? 'off'} aria-label={label} onChange={(e) => onChange(e.target.value === 'off' ? null : Number(e.target.value))}>
        <option value="off">{t('Off')}</option>
        {all.map((m) => (
          <option key={m} value={m}>
            {text(m)}
          </option>
        ))}
      </select>
    </Row>
  )
}

function Updates({ automatic, onAutomatic }: { automatic: boolean; onAutomatic(on: boolean): void }) {
  const { info } = useStore()
  const update = useUpdate()
  if (update.state === 'unsupported') return null
  const busy = update.state === 'checking' || update.state === 'downloading'
  const hint = {
    idle: '',
    checking: t('Looking for a new version'),
    current: t('This is the newest version'),
    downloading: update.state === 'downloading' ? t('Downloading {version}, {n}%', { version: update.version, n: update.percent }) : '',
    ready: update.state === 'ready' ? t('{version} is ready', { version: update.version }) : '',
    failed: t('Could not look for a new version')
  }[update.state]
  return (
    <Group title={t('Updates')}>
      <Row label={`Pace ${info.version}`} hint={hint}>
        {update.state === 'ready' ? (
          <button type="button" className="btn small primary" onClick={() => api.installUpdate()}>
            {t('Restart to update')}
          </button>
        ) : (
          <button type="button" className="btn small" disabled={busy} onClick={() => void api.checkForUpdate()}>
            {t('Check now')}
          </button>
        )}
      </Row>
      <Toggle checked={automatic} onChange={onAutomatic} label={t('Update automatically')} />
    </Group>
  )
}

const HOURS = Array.from({ length: 25 }, (_, i) => i)
const ZONES = ['Europe/Oslo', 'Europe/Stockholm', 'Europe/Copenhagen', 'Europe/London', 'Europe/Berlin', 'Europe/Helsinki', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo', 'UTC']

function General() {
  const { doc, dispatch } = useStore()
  const s = doc.settings
  const set = (patch: Partial<SettingsType>) => dispatch({ type: 'settings/update', patch })
  const [badZone, setBadZone] = useState('')
  const hour = (h: number) => (
    <option key={h} value={h}>
      {`${String(h).padStart(2, '0')}:00`}
    </option>
  )
  return (
    <>
      <Group title={t('Calendar')}>
        <Row label={t('Week starts on')}>
          <Segmented label={t('Week starts on')} value={String(s.weekStart)} onChange={(v) => set({ weekStart: v === '0' ? 0 : 1 })} options={[{ value: '1', label: t('Monday') }, { value: '0', label: t('Sunday') }]} />
        </Row>
        <Row label={t('Clock')}>
          <Segmented label={t('Clock')} value={s.hour12 ? '12' : '24'} onChange={(v) => set({ hour12: v === '12' })} options={[{ value: '24', label: '14:30' }, { value: '12', label: '2:30pm' }]} />
        </Row>
        <Row label={t('Hours shown')}>
          <select value={s.dayStartHour} onChange={(e) => set({ dayStartHour: Math.min(Number(e.target.value), s.dayEndHour - 1) })} aria-label={t('First hour')}>
            {HOURS.slice(0, 24).map(hour)}
          </select>
          {t('to')}
          <select value={s.dayEndHour} onChange={(e) => set({ dayEndHour: Math.max(Number(e.target.value), s.dayStartHour + 1) })} aria-label={t('Last hour')}>
            {HOURS.slice(1).map(hour)}
          </select>
        </Row>
        <Num label={t('Length of a new event')} unit={t('min')} value={s.defaultEventMinutes} min={5} max={720} step={5} onChange={(n) => set({ defaultEventMinutes: n })} />
        <Toggle checked={s.showWeekends} onChange={(v) => set({ showWeekends: v })} label={t('Weekends')} />
        <Toggle checked={s.showWeekNumbers} onChange={(v) => set({ showWeekNumbers: v })} label={t('Week numbers')} />
        <Toggle checked={s.dimPast} onChange={(v) => set({ dimPast: v })} label={t('Fade what has passed')} />
      </Group>
      <Group title={t('Reminders')}>
        <LeadRow label={t('Lectures and events')} value={s.reminders.events} options={[0, 5, 10, 15, 30, 60]} onChange={(events) => set({ reminders: { ...s.reminders, events } })} />
        <LeadRow label={t('Hand-ins')} value={s.reminders.handIns} options={[60, 180, 1440, 2880, 10080]} onChange={(handIns) => set({ reminders: { ...s.reminders, handIns } })} />
        <LeadRow label={t('Exams')} value={s.reminders.exams} options={[180, 1440, 2880, 10080]} onChange={(exams) => set({ reminders: { ...s.reminders, exams } })} />
        <Toggle checked={s.keepRunning} onChange={(v) => set({ keepRunning: v })} label={t('Remind me when the window is closed')} hint={t('Pace stays by the clock')} />
      </Group>
      <Group title={t('Notes')}>
        <CaptureRow />
      </Group>
      <Group title={t('Focus timer')}>
        <Num label={t('Focus')} unit={t('min')} value={s.focusMinutes} min={1} max={180} onChange={(n) => set({ focusMinutes: n })} />
        <Num label={t('Break')} unit={t('min')} value={s.breakMinutes} min={1} max={60} onChange={(n) => set({ breakMinutes: n })} />
      </Group>
      <Updates automatic={s.autoUpdate} onAutomatic={(autoUpdate) => set({ autoUpdate })} />
      <Group title={t('Time')}>
        <Row label={t('Time zone')} hint={badZone && t('“{zone}” is not a time zone name.', { zone: badZone })} error>
          <CommitInput
            value={s.timezone}
            list="zones"
            spellCheck={false}
            aria-label={t('Time zone')}
            onCommit={(v) => {
              const ok = isValidTimeZone(v.trim())
              setBadZone(ok ? '' : v)
              if (ok) set({ timezone: v.trim() })
            }}
          />
          <datalist id="zones">
            {ZONES.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </Row>
        <Row label={t('Term starts')} hint={t('Lectures before it are not counted')}>
          <DateField value={s.termStart ?? ''} clearable onCommit={(v) => set({ termStart: v || undefined })} aria-label={t('Term starts')} />
        </Row>
      </Group>
    </>
  )
}
