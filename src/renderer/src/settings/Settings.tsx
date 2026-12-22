import { AlertCircle, Check as CheckIcon, Copy, Download, FolderOpen, RefreshCw, Trash2, Upload } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { ChatGptView, SignInChoice } from '../../../core/chatgpt'
import { DateField, TimeField } from '../fields'
import { MANAGE_USAGE } from '../chat/Connect'
import { CanvasSettings } from '../canvas/CanvasStatus'
import { DEFAULT_RULES, TEMPLATES } from '../../../core/defaults'
import { WEEKDAYS, dayKey, fmtDayShort, fmtTime, isValidTimeZone } from '../../../core/time'
import type { PlanningRules, Settings as SettingsType } from '../../../core/types'
import type { SettingsTab } from '../app-context'
import { useUi } from '../app-context'
import { plural, t } from '../i18n'
import { describeChange, sourceName } from '../ProposalBar'
import { api, useChatGpt, useStore, type ProviderStatus } from '../store'
import { ColorField, CommitInput, CommitTextarea, Field, IconButton, Modal, Segmented, Switch, colorVar, cx } from '../ui'
import { SubjectsTab } from './Subjects'

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'calendars', label: 'Calendars' },
  { id: 'subjects', label: 'Classes' },
  { id: 'rules', label: 'Planning rules' },
  { id: 'assistant', label: 'Assistant' },
  { id: 'connect', label: 'Connect' },
  { id: 'data', label: 'Data and templates' }
]

export function Settings({ tab: initialTab, subjectId, onClose }: { tab?: SettingsTab; subjectId?: string; onClose(): void }) {
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? 'general')
  return (
    <Modal title={t('Settings')} onClose={onClose} wide>
      <div className="settings">
        <nav className="settings-nav" aria-label={t('Settings sections')}>
          {TABS.map((x) => (
            <button key={x.id} type="button" className={cx(tab === x.id && 'on')} aria-current={tab === x.id} onClick={() => setTab(x.id)}>
              {t(x.label)}
            </button>
          ))}
        </nav>
        <div className="settings-pane">
          {tab === 'general' && <General />}
          {tab === 'calendars' && (
            <>
              <Calendars />
              <CanvasSettings onClose={onClose} />
            </>
          )}
          {tab === 'subjects' && <SubjectsTab initial={subjectId} />}
          {tab === 'rules' && <Rules />}
          {tab === 'assistant' && <Assistant />}
          {tab === 'connect' && <Connect />}
          {tab === 'data' && <Data onClose={onClose} />}
        </div>
      </div>
    </Modal>
  )
}

function Group({ title, children, lead }: { title: string; children: ReactNode; lead?: string }) {
  return (
    <section className="group">
      <h3>{title}</h3>
      {lead && <p className="lead">{lead}</p>}
      {children}
    </section>
  )
}

function NumberField({ label, hint, value, min, max, step, onChange }: { label: string; hint?: string; value: number; min: number; max: number; step?: number; onChange(n: number): void }) {
  return (
    <Field label={label} hint={hint} row>
      <CommitInput type="number" min={min} max={max} step={step ?? 1} value={String(value)} onCommit={(v) => {
        const n = Number(v)
        if (!isNaN(n)) onChange(Math.min(max, Math.max(min, n)))
      }} />
    </Field>
  )
}

function LeadField({ label, value, options, onChange }: { label: string; value: number | null; options: number[]; onChange(v: number | null): void }) {
  const text = (m: number) => (m === 0 ? t('When it starts') : m < 60 ? t('{n} minutes before', { n: m }) : m === 60 ? t('1 hour before') : m < 1440 ? t('{n} hours before', { n: m / 60 }) : m === 1440 ? t('1 day before') : m === 10080 ? t('1 week before') : t('{n} days before', { n: m / 1440 }))
  const all = value === null || options.includes(value) ? options : [...options, value].sort((a, b) => a - b)
  return (
    <Field label={label} row>
      <select value={value ?? 'off'} onChange={(e) => onChange(e.target.value === 'off' ? null : Number(e.target.value))}>
        <option value="off">{t('Off')}</option>
        {all.map((m) => (
          <option key={m} value={m}>
            {text(m)}
          </option>
        ))}
      </select>
    </Field>
  )
}

function General() {
  const { doc, dispatch } = useStore()
  const s = doc.settings
  const set = (patch: Partial<SettingsType>) => dispatch({ type: 'settings/update', patch })
  const [zoneError, setZoneError] = useState('')
  const hours = Array.from({ length: 25 }, (_, i) => i)
  return (
    <>
      <Group title={t('Calendar')}>
        <Field label={t('Week starts on')} row>
          <Segmented label={t('Week starts on')} value={String(s.weekStart)} onChange={(v) => set({ weekStart: v === '0' ? 0 : 1 })} options={[{ value: '1', label: t('Monday') }, { value: '0', label: t('Sunday') }]} />
        </Field>
        <Field label={t('Hours shown in week and day view')} hint={t('Events outside these hours still show; the view stretches to fit')} row>
          <span className="inline">
            <select value={s.dayStartHour} onChange={(e) => set({ dayStartHour: Math.min(Number(e.target.value), s.dayEndHour - 1) })} aria-label={t('First hour')}>
              {hours.slice(0, 24).map((h) => (
                <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
              ))}
            </select>
            {t('to')}
            <select value={s.dayEndHour} onChange={(e) => set({ dayEndHour: Math.max(Number(e.target.value), s.dayStartHour + 1) })} aria-label={t('Last hour')}>
              {hours.slice(1).map((h) => (
                <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
              ))}
            </select>
          </span>
        </Field>
        <NumberField label={t('Default length of a new event')} hint={t('Minutes')} value={s.defaultEventMinutes} min={5} max={720} step={5} onChange={(n) => set({ defaultEventMinutes: n })} />
        <Field label={t('Clock')} row>
          <Segmented label={t('Clock')} value={s.hour12 ? '12' : '24'} onChange={(v) => set({ hour12: v === '12' })} options={[{ value: '24', label: '14:30' }, { value: '12', label: '2:30pm' }]} />
        </Field>
        <Switch checked={s.showWeekends} onChange={(v) => set({ showWeekends: v })} label={t('Show weekends')} />
        <Switch checked={s.showWeekNumbers} onChange={(v) => set({ showWeekNumbers: v })} label={t('Show week numbers')} />
        <Switch checked={s.dimPast} onChange={(v) => set({ dimPast: v })} label={t('Tone down days and events that have passed')} hint={t('They stay editable.')} />
      </Group>
      <Group title={t('Reminders')}>
        <LeadField label={t('Lectures and events')} value={s.reminders.events} options={[0, 5, 10, 15, 30, 60]} onChange={(events) => set({ reminders: { ...s.reminders, events } })} />
        <LeadField label={t('Hand-ins')} value={s.reminders.handIns} options={[60, 180, 1440, 2880, 10080]} onChange={(handIns) => set({ reminders: { ...s.reminders, handIns } })} />
        <LeadField label={t('Exams')} value={s.reminders.exams} options={[180, 1440, 2880, 10080]} onChange={(exams) => set({ reminders: { ...s.reminders, exams } })} />
        <Switch checked={s.keepRunning} onChange={(v) => set({ keepRunning: v })} label={t('Keep running when the window is closed')} hint={t('Chroniq stays by the clock in the taskbar. Without this, reminders only come while it is open.')} />
      </Group>
      <Group title={t('Time and term')}>
        <Field label={t('Time zone')} hint={zoneError || t('For example Europe/Oslo. Daylight saving time is handled for you')} row>
          <CommitInput
            value={s.timezone}
            list="zones"
            spellCheck={false}
            onCommit={(v) => {
              if (isValidTimeZone(v.trim())) {
                setZoneError('')
                set({ timezone: v.trim() })
              } else setZoneError(t('“{zone}” is not a time zone name.', { zone: v }))
            }}
          />
        </Field>
        <datalist id="zones">
          {['Europe/Oslo', 'Europe/Stockholm', 'Europe/Copenhagen', 'Europe/London', 'Europe/Berlin', 'Europe/Helsinki', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo', 'UTC'].map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        <Field label={t('Term starts')} hint={t('Optional. Lectures before this date are left out of progress')} row>
          <DateField value={s.termStart ?? ''} clearable onCommit={(v) => set({ termStart: v || undefined })} />
        </Field>
        <NumberField label={t('Update subscribed calendars every')} hint={t('Minutes')} value={s.refreshMinutes} min={5} max={1440} step={5} onChange={(n) => set({ refreshMinutes: n })} />
      </Group>
      <Group title={t('Focus timer')}>
        <NumberField label={t('Focus round')} hint={t('Minutes')} value={s.focusMinutes} min={1} max={180} onChange={(n) => set({ focusMinutes: n })} />
        <NumberField label={t('Break')} hint={t('Minutes')} value={s.breakMinutes} min={1} max={60} onChange={(n) => set({ breakMinutes: n })} />
      </Group>
    </>
  )
}

function Calendars() {
  const { doc, feeds, tz, dispatch, toast } = useStore()
  const ui = useUi()
  const [busy, setBusy] = useState<string | null>(null)
  return (
    <Group title={t('Calendars')} lead={t('Your own calendars can be edited. Subscribed calendars are read-only copies that update by themselves; what you tick off or note on them is kept locally.')}>
      <ul className="cal-list">
        {doc.calendars.map((c) => (
          <li key={c.id} style={colorVar(c.color)}>
            <div className="cal-main">
              <CommitInput value={c.name} onCommit={(v) => v.trim() && dispatch({ type: 'calendar/update', id: c.id, patch: { name: v.trim() } })} aria-label={t('Calendar name')} />
              <span className={cx('pill', c.kind === 'local' ? 'good' : 'muted')}>{c.kind === 'local' ? t('yours') : c.url ? t('subscribed') : t('imported file')}</span>
              {c.kind === 'subscribed' && c.url && (
                <IconButton
                  label={t('Update now')}
                  className={cx(busy === c.id && 'spin')}
                  onClick={async () => {
                    setBusy(c.id)
                    await api.refreshFeeds(c.id)
                    setBusy(null)
                  }}
                >
                  <RefreshCw size={14} />
                </IconButton>
              )}
              {c.kind === 'local' && (
                <IconButton
                  label={t('Export as .ics')}
                  onClick={async () => {
                    const res = await api.exportIcs(c.id)
                    if (res.ok) toast(t('Calendar exported.'))
                    else if (res.error) toast(res.error, { error: true })
                  }}
                >
                  <Download size={14} />
                </IconButton>
              )}
              <IconButton label={c.kind === 'local' ? t('Delete calendar and its events') : t('Remove subscription')} onClick={() => dispatch({ type: 'calendar/remove', id: c.id })}>
                <Trash2 size={14} />
              </IconButton>
            </div>
            <ColorField value={c.color} onChange={(color) => dispatch({ type: 'calendar/update', id: c.id, patch: { color } })} />
            {c.kind === 'subscribed' && (
              <p className="cal-meta">
                {c.url && <span className="cal-url">{c.url.replace(/([?&/])[A-Za-z0-9_%-]{24,}/g, '$1…')}</span>}
                <span>
                  {plural(feeds[c.id]?.events.length ?? 0, 'event', 'events')}
                  {c.lastFetched ? `, ${t('updated {when}', { when: `${fmtDayShort(dayKey(c.lastFetched, tz))} ${fmtTime(c.lastFetched, tz, doc.settings.hour12)}` })}` : ''}
                </span>
              </p>
            )}
            {c.lastError && (
              <p className="form-error">
                <AlertCircle size={14} /> {t('Could not update: {error} Showing the last copy.', { error: c.lastError })}
              </p>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="btn primary" onClick={() => ui.openAddCalendar()}>
        {t('Add a calendar')}
      </button>
    </Group>
  )
}

function Rules() {
  const { doc, dispatch } = useStore()
  const r = doc.rules
  const set = (patch: Partial<PlanningRules>) => dispatch({ type: 'rules/update', patch })
  return (
    <Group title={t('Planning rules')} lead={t('The assistant and the built-in planner both follow these when they look for study time.')}>
      <Field label={t('Study between')} row>
        <span className="inline">
          <TimeField value={r.earliestStart} onCommit={(v) => set({ earliestStart: v })} aria-label={t('Earliest start')} />
          {t('and')}
          <TimeField value={r.latestEnd} onCommit={(v) => set({ latestEnd: v })} aria-label={t('Latest end')} />
        </span>
      </Field>
      <NumberField label={t('Most study per day')} hint={t('Hours, on top of lectures')} value={r.maxStudyHoursPerDay} min={0} max={16} step={0.5} onChange={(n) => set({ maxStudyHoursPerDay: n })} />
      <Field label={t('Days off')} hint={t('No study is planned on these days')}>
        <div className="daypick">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <button key={d} type="button" aria-pressed={r.daysOff.includes(d)} className={cx(r.daysOff.includes(d) && 'on')} onClick={() => set({ daysOff: r.daysOff.includes(d) ? r.daysOff.filter((x) => x !== d) : [...r.daysOff, d] })}>
              {t(WEEKDAYS[d]).slice(0, 3)}
            </button>
          ))}
        </div>
      </Field>
      <Switch checked={r.holidaysOff} onChange={(v) => set({ holidaysOff: v })} label={t('Keep Norwegian holidays free')} hint={t('Christmas Eve and New Year’s Eve too')} />
      <NumberField label={t('Break between sessions')} hint={t('Minutes')} value={r.breakMinutes} min={0} max={240} step={5} onChange={(n) => set({ breakMinutes: n })} />
      <NumberField label={t('Buffer around appointments')} hint={t('Minutes kept free before and after')} value={r.bufferMinutes} min={0} max={240} step={5} onChange={(n) => set({ bufferMinutes: n })} />
      <NumberField label={t('Time to review one lecture')} hint={t('Minutes')} value={r.lectureMinutes} min={15} max={480} step={15} onChange={(n) => set({ lectureMinutes: n })} />
      <Field label={t('Your own rules')} hint={t('In plain words. The assistant reads them; the built-in planner cannot')}>
        <CommitTextarea rows={4} value={r.custom} placeholder={t('Two days before an exam: only that class. No studying after football on Wednesdays.')} onCommit={(v) => set({ custom: v })} />
      </Field>
      <button type="button" className="btn" onClick={() => set({ ...DEFAULT_RULES })}>
        {t('Reset rules to defaults')}
      </button>
    </Group>
  )
}

function ChatGptAccount({ view }: { view: ChatGptView }) {
  const signIn = (choice: SignInChoice) => api.chatGpt({ type: 'signIn', choice })
  const { session, busy, saved, notice } = view
  const others = saved.filter((a) => !('account' in session) || a.clientId !== session.account.clientId)
  return (
    <div className="provider-account" aria-live="polite">
      {notice && <p>{t(notice.text)}</p>}
      <div className="form-actions">
        {busy === 'signingIn' ? (
          <>
            <span className="hint">{t('Finish in your browser.')}</span>
            <button type="button" className="btn small" onClick={() => api.chatGpt({ type: 'cancelSignIn' })}>
              {t('Cancel')}
            </button>
          </>
        ) : (
          <>
            {(session.state === 'signedOut' || session.state === 'expired') && (
              <button type="button" className="btn small primary" onClick={() => signIn({ kind: 'continue' })}>
                {t('Continue with ChatGPT')}
              </button>
            )}
            {session.state === 'planOff' && (
              <button type="button" className="btn small primary" onClick={() => signIn({ kind: 'enablePlan' })}>
                {t('Let Chroniq use my plan')}
              </button>
            )}
            {session.state === 'ready' && (
              <button type="button" className="btn small" onClick={() => api.openExternal(MANAGE_USAGE)}>
                {t('Manage usage')}
              </button>
            )}
            {others.map((a) => (
              <button key={a.clientId} type="button" className="btn small" onClick={() => signIn({ kind: 'saved', clientId: a.clientId })}>
                {t('Use {account}', { account: a.label })}
              </button>
            ))}
            {saved.length > 0 && (
              <button type="button" className="btn small" onClick={() => signIn({ kind: 'new' })}>
                {t('Use another account')}
              </button>
            )}
            {session.state !== 'signedOut' && (
              <button type="button" className="btn small" disabled={busy === 'signingOut'} onClick={() => api.chatGpt({ type: 'signOut' })}>
                {t('Sign out')}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function Assistant() {
  const { doc, tz, dispatch } = useStore()
  const chatGpt = useChatGpt()
  const [providers, setProviders] = useState<ProviderStatus[]>([])
  const [fallback, setFallback] = useState('')
  useEffect(() => {
    void api.chatProviders().then(setProviders)
    void api.defaultInstruction().then(setFallback)
  }, [])
  const history = [...doc.proposals].reverse()
  return (
    <>
      <Group title={t('Assistant')} lead={t('The assistant runs on a subscription you already have. A ChatGPT sign-in is kept on this computer only and never enters a backup.')}>
        <ul className="providers">
          <li className={cx(doc.settings.chatProvider === 'chatgpt' && 'on')}>
            <label>
              <input type="radio" name="provider" checked={doc.settings.chatProvider === 'chatgpt'} onChange={() => dispatch({ type: 'settings/update', patch: { chatProvider: 'chatgpt' } })} />
              <strong>ChatGPT</strong>
              {chatGpt && 'account' in chatGpt.session && <span className="pill good">{chatGpt.session.account.label}</span>}
            </label>
            {chatGpt && <ChatGptAccount view={chatGpt} />}
          </li>
          {providers.map((p) => (
            <li key={p.id} className={cx(doc.settings.chatProvider === p.id && 'on')}>
              <label>
                <input type="radio" name="provider" checked={doc.settings.chatProvider === p.id} onChange={() => dispatch({ type: 'settings/update', patch: { chatProvider: p.id } })} />
                <strong>{p.name}</strong>
                {p.experimental && <span className="pill warn">{t('experimental')}</span>}
                <span className={cx('pill', p.installed ? 'good' : 'muted')}>{p.installed ? (p.version ?? t('installed')) : t('not installed')}</span>
              </label>
              <p>{t(p.note)}</p>
            </li>
          ))}
        </ul>
      </Group>
      <Group title={t('Planning instruction')} lead={t('This is the system prompt the assistant gets: its role, its limits and how it plans. Edit it to change how it works for you.')}>
        <CommitTextarea className="instruction" rows={16} spellCheck={false} value={doc.instruction ?? fallback} onCommit={(v) => dispatch({ type: 'instruction/set', text: v.trim() && v.trim() !== fallback.trim() ? v : null })} aria-label={t('Planning instruction')} />
        <div className="form-actions">
          <button type="button" className="btn" disabled={doc.instruction === null} onClick={() => dispatch({ type: 'instruction/set', text: null })}>
            {t('Reset to default')}
          </button>
          <span className="hint">{doc.instruction === null ? t('Using the default instruction.') : t('Using your edited instruction.')}</span>
        </div>
      </Group>
      <Group title={t('Proposal history')} lead={t('Everything the assistant has proposed and what you decided.')}>
        {history.length === 0 && <p className="hint">{t('No proposals yet.')}</p>}
        <ul className="history">
          {history.map((p) => {
            const accepted = p.changes.filter((c) => c.status === 'accepted' && c.op !== 'create_calendar').length
            const total = p.changes.filter((c) => c.op !== 'create_calendar').length
            return (
              <li key={p.id}>
                <details>
                  <summary>
                    <span className={cx('pill', p.status === 'accepted' ? 'good' : p.status === 'pending' ? 'warn' : 'muted')}>{t(p.status)}</span>
                    <strong>{fmtDayShort(dayKey(p.createdAt, tz))}</strong>
                    <span>{t('{who}: {a} of {n} accepted', { who: sourceName(p.source), a: accepted, n: plural(total, 'change', 'changes') })}</span>
                  </summary>
                  {p.rationale && <p>{p.rationale}</p>}
                  <ul>
                    {p.changes.map((ch) => {
                      const d = describeChange(ch, doc, tz, doc.settings.hour12)
                      return (
                        <li key={ch.id} className={ch.status}>
                          {ch.status === 'accepted' ? <CheckIcon size={12} /> : <span className="dash">–</span>} {d.title} <em>{d.detail}</em>
                        </li>
                      )
                    })}
                  </ul>
                </details>
              </li>
            )
          })}
        </ul>
        {history.some((p) => p.status !== 'pending') && (
          <button type="button" className="btn" onClick={() => dispatch({ type: 'proposal/clearHistory' })}>
            {t('Clear history')}
          </button>
        )}
      </Group>
    </>
  )
}

function CopyBlock({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="copy">
      <pre aria-label={label}>{text}</pre>
      <button
        type="button"
        className="btn small"
        onClick={() => {
          void navigator.clipboard.writeText(text)
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1600)
        }}
      >
        {copied ? <CheckIcon size={13} /> : <Copy size={13} />} {copied ? t('Copied') : t('Copy')}
      </button>
    </div>
  )
}

function Connect() {
  const { toast } = useStore()
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.connectInfo>> | null>(null)
  useEffect(() => void api.connectInfo().then(setInfo), [])
  if (!info) return null
  return (
    <>
      <Group title={t('Use Chroniq from your own AI app')} lead={t('Chroniq is an MCP server. Connect an app you already use and plan from there, with your own subscription. Proposals show up in this window as you chat. Keep Chroniq open while you use it; if it is closed, the connection starts it.')}>
        <h4>Claude Desktop</h4>
        <p className="hint">{t('Add this to {path}, then restart Claude Desktop.', { path: info.claudeDesktopPath })}</p>
        <CopyBlock text={info.claudeDesktopJson} label={t('Claude Desktop configuration')} />
        <button
          type="button"
          className="btn"
          onClick={async () => {
            const res = await api.writeClaudeDesktop()
            if (res.ok) toast(t('Added to the Claude Desktop config. Restart Claude Desktop to use it.'))
            else toast(res.error ?? t('Could not write the config.'), { error: true })
          }}
        >
          {t('Add it to Claude Desktop for me')}
        </button>
        <p className="hint">{t('This keeps your other servers and saves a copy of the old file next to it.')}</p>

        <h4>Claude Code</h4>
        <p className="hint">{t('Run this once in a terminal:')}</p>
        <CopyBlock text={info.claudeCode} label={t('Claude Code command')} />

        <h4>Codex</h4>
        <p className="hint">{t('Add this to ~/.codex/config.toml:')}</p>
        <CopyBlock text={info.codexToml} label={t('Codex configuration')} />
      </Group>
      <Group title={t('What works and what does not')}>
        <ul className="plain-list">
          <li>{t('Works: Claude Desktop, Claude Code, Codex and other MCP clients that can start a local (stdio) server.')}</li>
          <li>{t('Does not work: ChatGPT connectors. They need a public HTTPS server, and Chroniq only listens on this computer.')}</li>
          <li>{t('Whatever you connect can read your calendar and propose changes. It can never save a change; you accept or reject every proposal here.')}</li>
        </ul>
      </Group>
    </>
  )
}

function Data({ onClose }: { onClose(): void }) {
  const { info, doc, dispatch, toast } = useStore()
  const [confirmDemo, setConfirmDemo] = useState(false)
  return (
    <>
      <Group title={t('Backup')} lead={t('Everything is stored on this computer and saved automatically. A backup is one file with all calendars, classes, check-offs, widgets and settings.')}>
        <div className="form-actions">
          <button
            type="button"
            className="btn primary"
            onClick={async () => {
              const res = await api.exportBackup()
              if (res.ok) toast(t('Backup saved.'))
              else if (res.error) toast(res.error, { error: true })
            }}
          >
            <Download size={14} /> {t('Export backup')}
          </button>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              const res = await api.importBackup()
              if (res.ok) {
                toast(t('Backup restored. Your previous data was kept as a snapshot.'))
                onClose()
              } else if (res.error) toast(t('Nothing was changed. {error}', { error: res.error }), { error: true })
            }}
          >
            <Upload size={14} /> {t('Restore from backup')}
          </button>
          <button type="button" className="btn" onClick={() => api.showInFolder(info.dataDir)}>
            <FolderOpen size={14} /> {t('Show data folder')}
          </button>
        </div>
        <p className="hint">{t('Restoring replaces what is here now. Chroniq first saves a snapshot of the current data in the data folder, and it also keeps a daily snapshot for ten days.')}</p>
      </Group>
      <Group title={t('Templates')} lead={t('A template adds calendars it needs, sets up the home screen and adjusts the planning rules in one step. Your events and classes are not touched, and it can be undone.')}>
        <div className="templates">
          {TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                dispatch({ type: 'template/apply', id: tpl.id })
                onClose()
              }}
            >
              <strong>{t(tpl.name)}</strong>
              <span>{t(tpl.description)}</span>
            </button>
          ))}
        </div>
      </Group>
      <Group title={t('Demo data')} lead={t('A made-up NTNU week with lectures, work and a backlog, to try things out.')}>
        {confirmDemo ? (
          <div className="form-actions">
            <span>{t('This replaces your {n}. A snapshot is saved first.', { n: plural(doc.events.length, 'event', 'events') })}</span>
            <button
              type="button"
              className="btn danger"
              onClick={async () => {
                await api.loadDemo()
                onClose()
              }}
            >
              {t('Replace with demo data')}
            </button>
            <button type="button" className="btn" onClick={() => setConfirmDemo(false)}>
              {t('Cancel')}
            </button>
          </div>
        ) : (
          <button type="button" className="btn" onClick={() => setConfirmDemo(true)}>
            {t('Load demo data')}
          </button>
        )}
      </Group>
      <p className="hint">
        Chroniq {info.version}. {t('Open source under the MIT licence. No account, no cloud, no telemetry.')}
      </p>
    </>
  )
}
