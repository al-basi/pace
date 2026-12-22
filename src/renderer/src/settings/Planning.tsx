// The rules the assistant and the built-in planner both keep to.

import { DEFAULT_RULES } from '../../../core/defaults'
import { WEEKDAYS } from '../../../core/time'
import type { PlanningRules } from '../../../core/types'
import { TimeField } from '../fields'
import { t } from '../i18n'
import { useStore } from '../store'
import { CommitTextarea, cx } from '../ui'
import { Group, Num, Row, Toggle } from './parts'

export function PlanningTab() {
  const { doc, dispatch } = useStore()
  const r = doc.rules
  const set = (patch: Partial<PlanningRules>) => dispatch({ type: 'rules/update', patch })
  const changed = (Object.keys(DEFAULT_RULES) as (keyof PlanningRules)[]).some((k) => JSON.stringify(r[k]) !== JSON.stringify(DEFAULT_RULES[k]))
  return (
    <>
      <Group title={t('When to study')}>
        <Row label={t('Between')}>
          <TimeField value={r.earliestStart} onCommit={(v) => set({ earliestStart: v })} aria-label={t('Earliest start')} />
          {t('and')}
          <TimeField value={r.latestEnd} onCommit={(v) => set({ latestEnd: v })} aria-label={t('Latest end')} />
        </Row>
        <Num label={t('At most each day')} unit={t('hours')} value={r.maxStudyHoursPerDay} min={0} max={16} step={0.5} onChange={(n) => set({ maxStudyHoursPerDay: n })} />
        <Row label={t('Days off')}>
          <span className="daypick">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button key={d} type="button" aria-pressed={r.daysOff.includes(d)} aria-label={t(WEEKDAYS[d])} className={cx(r.daysOff.includes(d) && 'on')} onClick={() => set({ daysOff: r.daysOff.includes(d) ? r.daysOff.filter((x) => x !== d) : [...r.daysOff, d] })}>
                {t(WEEKDAYS[d]).slice(0, 2)}
              </button>
            ))}
          </span>
        </Row>
        <Toggle checked={r.holidaysOff} onChange={(v) => set({ holidaysOff: v })} label={t('Norwegian holidays off')} />
      </Group>
      <Group title={t('Sessions')}>
        <Num label={t('Going through one lecture')} unit={t('min')} value={r.lectureMinutes} min={15} max={480} step={15} onChange={(n) => set({ lectureMinutes: n })} />
        <Num label={t('Break between two')} unit={t('min')} value={r.breakMinutes} min={0} max={240} step={5} onChange={(n) => set({ breakMinutes: n })} />
        <Num label={t('Free time around events')} unit={t('min')} value={r.bufferMinutes} min={0} max={240} step={5} onChange={(n) => set({ bufferMinutes: n })} />
      </Group>
      <Group title={t('In your own words')} note={t('Only the assistant can follow these')}>
        <CommitTextarea rows={3} value={r.custom} placeholder={t('Two days before an exam, only that class')} onCommit={(v) => set({ custom: v })} aria-label={t('In your own words')} />
      </Group>
      {changed && (
        <button type="button" className="btn small" onClick={() => set({ ...DEFAULT_RULES })}>
          {t('Reset planning')}
        </button>
      )}
    </>
  )
}
