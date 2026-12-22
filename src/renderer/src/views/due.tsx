// Hand-ins shown on the day they are due: outlined, because they are a moment and not a block of time.

import { useMemo } from 'react'
import { dayKey, fmtTime } from '../../../core/time'
import { useUi } from '../app-context'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { colorVar } from '../ui'

export interface Due {
  id: string
  title: string
  at: number
  subjectId: string
  code: string
  color: string
}

export function useDueByDay(): Map<string, Due[]> {
  const { doc, tz } = useStore()
  return useMemo(() => {
    const map = new Map<string, Due[]>()
    for (const s of doc.subjects) {
      if (s.archived) continue
      for (const d of s.deadlines) {
        if (d.done) continue
        const day = dayKey(d.dueAt, tz)
        map.set(day, [...(map.get(day) ?? []), { id: d.id, title: d.title, at: d.dueAt, subjectId: s.id, code: s.code, color: s.color }])
      }
    }
    return map
  }, [doc.subjects, tz])
}

export function DueChip({ d }: { d: Due }) {
  const { doc, tz, subjects } = useStore()
  const ui = useUi()
  const s = subjects.get(d.subjectId)
  return (
    <button type="button" className="due" style={colorVar(d.color)} title={t('{code}: {title}, due {time}', { code: d.code, title: d.title, time: fmtTime(d.at, tz, doc.settings.hour12) })} onClick={() => ui.openSubject(d.subjectId)}>
      {s && <ClassMark s={s} plain />}
      {d.title}
    </button>
  )
}
