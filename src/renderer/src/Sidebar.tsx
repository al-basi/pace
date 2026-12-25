import { shortName } from '../../core/subjects'
import { ClassMark } from './ClassMark'
import { AlertCircle, ChevronDown, Eye, EyeOff, Pencil, Plus, RefreshCw, Rss } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { unchosen } from '../../core/timetable'
import { useUi } from './app-context'
import { t } from './i18n'
import { MiniMonth } from './MiniMonth'
import { PickActivities } from './settings/PickActivities'
import { api, useStore } from './store'
import { IconButton, colorVar, cx } from './ui'

/** Beside the calendar: a small month, what is shown, and the classes. */
export function Sidebar() {
  const { doc, feeds, stats, activeView, dispatch } = useStore()
  const ui = useUi()
  const [refreshing, setRefreshing] = useState(false)
  const [picking, setPicking] = useState('')
  const groups = useMemo(() => new Map(doc.calendars.flatMap((c) => (feeds[c.id] && c.visible ? [[c.id, unchosen(c, feeds[c.id])]] : []))), [doc.calendars, feeds])
  const subscribed = doc.calendars.filter((c) => c.kind === 'subscribed')
  const local = doc.calendars.filter((c) => c.kind === 'local')
  const subjects = doc.subjects.filter((s) => !s.archived)
  const picked = activeView?.calendarIds ?? null

  // In a narrow window it lies over the screen (see responsive.css), and gives way
  // once the user turns to what is under it.
  const ref = useRef<HTMLElement>(null)
  const stepAside = () => {
    const slide = ref.current?.parentElement
    if (slide && parseFloat(getComputedStyle(slide).marginRight) < 0) dispatch({ type: 'ui/update', patch: { sidebarOpen: false } })
  }
  useEffect(() => {
    const on = (e: PointerEvent) => (e.target as HTMLElement).closest('.stage') && stepAside()
    document.addEventListener('pointerdown', on)
    return () => document.removeEventListener('pointerdown', on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refresh = async () => {
    setRefreshing(true)
    await api.refreshFeeds()
    setRefreshing(false)
  }
  const shown = (c: (typeof doc.calendars)[number]) => (picked ? picked.includes(c.id) : c.visible)
  // A saved view with its own calendar list is what the switches edit while it is active.
  const toggle = (c: (typeof doc.calendars)[number]) => {
    if (picked && activeView) dispatch({ type: 'view/update', id: activeView.id, patch: { calendarIds: picked.includes(c.id) ? picked.filter((id) => id !== c.id) : [...picked, c.id] } })
    else dispatch({ type: 'calendar/update', id: c.id, patch: { visible: !c.visible } })
  }

  const row = (c: (typeof doc.calendars)[number]) => (
    <li key={c.id} className={cx('side-row', !shown(c) && 'off')} style={colorVar(c.color)}>
      <button type="button" className="side-toggle" role="checkbox" aria-checked={shown(c)} aria-label={t('Show {name}', { name: c.name })} onClick={() => toggle(c)}>
        <span className="side-dot" />
        <span className="side-name">{c.name}</span>
      </button>
      {c.lastError && (
        <span className="side-error" title={t('Could not update: {error} Showing the last copy.', { error: c.lastError })}>
          <AlertCircle size={14} />
        </span>
      )}
      {!!groups.get(c.id)?.length && (
        <button type="button" className="side-groups" title={t('Choose groups in {codes}', { codes: groups.get(c.id)!.join(', ') })} onClick={() => setPicking(c.id)}>
          {t('Groups')}
        </button>
      )}
      <span className="side-eye">{shown(c) ? <Eye size={13} /> : <EyeOff size={13} />}</span>
    </li>
  )

  return (
    <aside className="side glass" aria-label={t('Side bar')} ref={ref}>
      <MiniMonth
        onPick={(day) => {
          ui.goTo(day)
          stepAside()
        }}
      />

      <section className="side-section">
        <header>
          <h2>{t('Views')}</h2>
          <IconButton label={t('New view')} onClick={() => ui.editView('new')}>
            <Plus size={15} />
          </IconButton>
        </header>
        <ul>
          <li className={cx('side-view', !activeView && 'on')}>
            <button type="button" onClick={() => dispatch({ type: 'ui/update', patch: { viewId: null } })}>
              {t('Everything')}
            </button>
          </li>
          {doc.views.map((v) => (
            <li key={v.id} className={cx('side-view', activeView?.id === v.id && 'on')}>
              <button type="button" onClick={() => dispatch({ type: 'ui/update', patch: { viewId: v.id } })}>
                {v.name}
              </button>
              <IconButton label={t('Edit view')} onClick={() => ui.editView(v.id)}>
                <Pencil size={13} />
              </IconButton>
            </li>
          ))}
        </ul>
      </section>

      <section className="side-section">
        <header>
          <h2>{t('My calendars')}</h2>
          <IconButton label={t('Add a calendar')} onClick={() => ui.openAddCalendar()}>
            <Plus size={15} />
          </IconButton>
        </header>
        <ul>{local.map(row)}</ul>
        <header>
          <h2>{t('Subscribed')}</h2>
          {subscribed.length > 0 && (
            <IconButton label={t('Update subscribed calendars now')} onClick={refresh} className={cx(refreshing && 'spin')}>
              <RefreshCw size={14} />
            </IconButton>
          )}
        </header>
        {subscribed.length ? (
          <ul>{subscribed.map(row)}</ul>
        ) : (
          <button type="button" className="side-empty" onClick={() => ui.openAddCalendar()}>
            <Rss size={14} /> {t('Add your timetable')}
          </button>
        )}
      </section>

      <section className="side-section">
        <header>
          <h2>
            <button type="button" aria-expanded={doc.ui.sideClasses} onClick={() => dispatch({ type: 'ui/update', patch: { sideClasses: !doc.ui.sideClasses } })}>
              {t('Classes')}
              <ChevronDown size={14} />
            </button>
          </h2>
          <IconButton label={t('Add a class')} onClick={() => ui.openSettings('subjects', 'new')}>
            <Plus size={15} />
          </IconButton>
        </header>
        {!doc.ui.sideClasses ? null : subjects.length ? (
          <ul>
            {subjects.map((s) => {
              const st = stats.get(s.id)
              const pct = st && st.outOf ? Math.round((st.reviewed / st.outOf) * 100) : 0
              return (
                <li key={s.id} className="side-subject" style={colorVar(s.color)}>
                  <button type="button" onClick={() => ui.openSubject(s.id)} title={t(st?.counted ? '{reviewed} of {held} lectures reviewed' : '{reviewed} of {held} held lectures reviewed', { reviewed: st?.reviewed ?? 0, held: st?.outOf ?? 0 })}>
                    <ClassMark s={s} />
                    <span className="side-subject-text">
                      <span className="side-name">{shortName(s)}</span>
                      <span className="side-sub">{s.name}</span>
                    </span>
                    {st && st.backlog.length > 0 ? <span className="side-debt">{st.backlog.length}</span> : st && st.outOf > 0 && st.reviewed >= st.outOf ? <span className="side-ok">✓</span> : null}
                    <span className="side-meter">
                      <span style={{ width: `${pct}%` }} />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <button type="button" className="side-empty" onClick={() => ui.openSettings('subjects', 'new')}>
            <Plus size={14} /> {t('Add a class')}
          </button>
        )}
      </section>
      {picking && <PickActivities calendarId={picking} onClose={() => setPicking('')} />}
    </aside>
  )
}
