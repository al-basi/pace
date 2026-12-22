// The built-in planner. What it finds is filed as a suggestion, for the user to accept.

import { useMemo } from 'react'
import { missedSessions, planHandIn, planMissed, planStudySessions, type PlanResult } from '../../core/planner'
import { addDays, dayKey, dayStart, startOfWeek } from '../../core/time'
import type { Deadline, Subject } from '../../core/types'
import { newId } from '../../core/util'
import { useUi } from './app-context'
import { useStore } from './store'

/** How many study sessions of the last week did not happen. */
export function useMissed(): number {
  const { doc, all, now } = useStore()
  return useMemo(() => missedSessions(doc, all, now).length, [doc, all, now])
}

export function usePlanner() {
  const { doc, all, tz, today, dispatch, toast } = useStore()
  const ui = useUi()

  const suggest = (plan: PlanResult, now: number, day?: string) => {
    if (!plan.changes.length) return toast(plan.rationale, { error: plan.unplaced > 0 })
    dispatch({ type: 'proposal/add', proposal: { id: newId(), createdAt: now, source: 'autoplan', rationale: plan.rationale, changes: plan.changes, status: 'pending' } })
    const starts = plan.changes.flatMap((c) => (c.op === 'create_event' ? [c.start] : c.op === 'update_event' && c.patch.start ? [c.patch.start] : []))
    ui.goTo(day ?? dayKey(Math.min(...starts), tz), 'week')
  }
  return {
    /** Goes through lectures that have not been reviewed. */
    review: (opts: { nextWeek?: boolean; limit?: number; subjectIds?: string[] } = {}) => {
      const now = Date.now()
      const weekStart = startOfWeek(today, doc.settings.weekStart)
      const first = opts.nextWeek ? addDays(weekStart, 7) : today
      const end = addDays(opts.nextWeek ? first : weekStart, 7)
      suggest(planStudySessions({ doc, occurrences: all, from: dayStart(first, tz), to: dayStart(end, tz), now, limit: opts.limit, subjectIds: opts.subjectIds }), now, first)
    },
    /** Sets time aside for a hand-in before it is due. */
    handIn: (subject: Subject, deadline: Deadline, minutes: number) => {
      const now = Date.now()
      suggest(planHandIn({ doc, occurrences: all, now, subject, deadline, minutes }), now)
    },
    /** Moves the study sessions that did not happen. */
    missed: () => {
      const now = Date.now()
      suggest(planMissed({ doc, occurrences: all, now }), now)
    }
  }
}
