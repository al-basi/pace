// The desk: everything you wrote down, as big as it matters right now, with the to-dos
// beside it and the piles along the foot. One press opens a note into a large sheet.

import { Milestone, NotebookPen, Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LOOSE, deskOrder, findNotes, fold, lectureNow, noteLectures, noteWords, openCount, pileOf, piles, withEarlier, type DeskNote } from '../../../core/desk'
import { hasTopic, noteParts, readThought, taskGroups, thoughtAction, topics, type TaskGroupId } from '../../../core/notes'
import { dayOfTodo, deskPages, madeOf, pagesOf, type DeskPage } from '../../../core/pages'
import { bareLine } from '../../../core/paper'
import { MONTHS, dayKey, fmtDayShort } from '../../../core/time'
import type { ID, Note } from '../../../core/types'
import { newId } from '../../../core/util'
import type { Back } from '../app-context'
import { ClassMark } from '../ClassMark'
import { t } from '../i18n'
import { useStore } from '../store'
import { IconButton, colorVar, cx } from '../ui'
import { DeskCard, type CardActions } from './DeskCard'
import { NewNote } from './NewNote'
import { MomentGuess, useMomentGuess } from './moment'
import { Sheet } from './Sheet'
import { TaskRow, dayText } from './tasks'

const GROUPS: Record<TaskGroupId, string> = { late: 'Overdue', today: 'Today', week: 'Next 7 days', later: 'Later', open: 'Any day', done: 'Done today' }

/** A note or to-do picked somewhere else, and the way back to where that was. */
export interface NoteFocus extends Back {
  id: ID
}

export interface NotesProps {
  focus: NoteFocus | null
  find: string
  onFind(query: string): void
  /** A class id, 'loose', '#topic', or nothing for the whole desk. */
  pile: string
  onPile(id: string): void
}

export function Notes({ focus, find, onFind, pile: chosen, onPile }: NotesProps) {
  const { doc, all, tz, now, today, dispatch, nextOf } = useStore()
  const [open, setOpen] = useState<{ id: ID; from?: DOMRect } | null>(null)
  // Notes written in this sitting stay at the front, so you can see where they landed.
  const [fresh, setFresh] = useState<ID[]>([])
  const scroll = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ width: 1000, height: 700 })

  useEffect(() => {
    const el = scroll.current!
    const on = new ResizeObserver(([e]) => setRoom({ width: e.contentRect.width, height: e.contentRect.height }))
    on.observe(el)
    return () => on.disconnect()
  }, [])
  useEffect(() => {
    if (focus && doc.notes.some((n) => n.id === focus.id)) setOpen({ id: focus.id })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])
  // Closing a note puts the keyboard back on the card it was opened from, not on nothing at all.
  const was = useRef<ID | null>(null)
  useEffect(() => {
    if (open) {
      was.current = open.id
      return
    }
    const card = was.current && scroll.current?.querySelector<HTMLElement>(`[data-nav][data-id="${was.current}"]`)
    was.current = null
    if (card && document.activeElement === document.body) card.focus()
  }, [open])

  const known = topics(doc)
  const topic = known.find((x) => `#${x}` === chosen)
  const subject = doc.subjects.find((s) => s.id === chosen && !s.archived)
  const choose = (id: string) => {
    onPile(id)
    setOpen(null)
    scroll.current?.scrollTo({ top: 0 })
  }
  const showTopic = (x: string) => {
    onFind('')
    choose(`#${x}`)
  }
  // The last note of a topic can be deleted while it is open: then there is nothing to be in.
  useEffect(() => {
    if ((chosen.startsWith('#') && !topic) || (chosen && !LOOSE[chosen] && !chosen.startsWith('#') && !subject)) onPile('')
  })

  const words = useMemo(() => noteWords(doc.notes), [doc.notes])
  const lectures = useMemo(() => noteLectures(doc.notes, withEarlier(all, doc.subjects)), [doc.notes, doc.subjects, all])
  const over = useMemo(() => new Set(doc.subjects.filter((s) => s.archived).map((s) => s.id)), [doc.subjects])
  const onNow = useMemo(() => lectureNow(all, now), [all, now])
  const pages = useMemo(() => pagesOf(doc.notes), [doc.notes])
  /** Counts the presses on "New page", each of which readies the paper for one. */
  const [newPage, setNewPage] = useState(0)
  const made = useMemo(() => madeOf(pages, tz, doc.settings.hour12), [pages, tz, doc.settings.hour12])
  const isPage = useMemo(() => new Set(pages.map((p) => p.note.id)), [pages])

  const about = (text: string) => !topic || hasTopic(text, topic)
  const inPile = (n: Note) => !chosen || !!topic || pileOf(n, doc.subjects) === chosen
  const here = (n: Note) => inPile(n) && about(n.text)
  // A page has a block of its own, so it does not lie among the cards as well. What was looked
  // for is the one exception: there, everything that answers is an answer.
  const mine = doc.notes.filter((n) => here(n) && !isPage.has(n.id))
  const dayOf = useMemo(() => dayOfTodo(doc.events, today, tz, nextOf), [doc.events, today, tz, nextOf])
  // A plan of a class that is over lies in the pile of earlier classes, like its other notes.
  const running = (n: Note) => !!chosen || !n.subjectId || !over.has(n.subjectId)
  const rows = useMemo(() => deskPages(pages.filter((p) => here(p.note) && running(p.note)), doc.todos, doc.notes, dayOf), [pages, doc.todos, doc.notes, doc.subjects, dayOf, chosen, topic])

  const found = useMemo(() => (find.trim() ? findNotes(find, doc.notes, doc.subjects, now) : null), [find, doc.notes, doc.subjects, now])
  const lit = useMemo(() => (find.trim() ? new Set(fold(find).split(/[^\p{L}\p{N}]+/u).filter(Boolean)) : undefined), [find])
  // The writing field redraws on a new array, so it must be the same one until the words change.
  const litList = useMemo(() => (lit ? [...lit] : undefined), [lit])
  const list: DeskNote[] = found ? found.filter((f) => inPile(f.note)).map((f) => ({ note: f.note })) : deskOrder(mine, { today, fresh, lectures, over, ...(chosen || topic ? {} : { now: onNow }) })
  const hits = useMemo(() => new Map(found?.map((f) => [f.note.id, f.hits])), [found])

  const tasks = taskGroups(doc, today, tz, subject?.id, nextOf)
    .map((g) => ({ ...g, tasks: g.tasks.filter((x) => about(x.kind === 'todo' ? x.todo.title : x.deadline.title)) }))
    .filter((g) => g.tasks.length)

  // Three columns need a wide window. The taller it is, the more lies open.
  const columns = room.width >= 900 ? 3 : room.width >= 540 ? 2 : 1
  const shownPages = found ? [] : rows
  const lies = useFit(scroll, openCount(room.height, columns), list, `${columns} ${room.height} ${chosen} ${find} ${shownPages.length}`)
  // Whatever does not lie open waits further down, by month. What was found keeps its order: the best first.
  const under = list.filter((x) => !lies.includes(x)).map((x) => x.note)
  const rest = found ? under : under.sort((a, b) => b.createdAt - a.createdAt)
  // A large card in a short window would be cut off at the foot: there, all of them are small
  // and stand side by side, so a short desk still holds more than one note. The paper and a large
  // card together take about 400 px, so under that much again there is no room for a second row.
  const grand = room.height >= 560
  const spread = spreadOut(grand ? lies.slice(1) : lies, columns, grand ? UNDER_LEAD : 0, columns === 3 ? pagesTall(shownPages) : 0)

  const act: CardActions = {
    open: (note, from) => setOpen({ id: note.id, from }),
    pin: (note) => dispatch({ type: 'note/update', id: note.id, patch: { pinned: note.pinned ? undefined : true } }),
    seen: (note) => dispatch({ type: 'note/update', id: note.id, patch: { showOn: undefined } }),
    remove: (note) => dispatch({ type: 'note/remove', id: note.id }),
    toTodo: (note) => dispatch({ type: 'note/toTodo', id: note.id, todo: { id: newId(), title: note.text.trim().replace(/\s*\n\s*/g, ', '), createdAt: Date.now(), ...(note.subjectId ? { subjectId: note.subjectId } : {}) } }),
    topic: showTopic
  }
  const card = (x: DeskNote, size: 'L' | 'M') => <DeskCard key={x.note.id} note={x.note} size={size} why={x.why} lit={hits.get(x.note.id) ?? lit} act={act} />

  const openNote = open && doc.notes.find((n) => n.id === open.id)
  const back = openNote && focus?.id === openNote.id ? focus : { label: t('Desk'), go: () => setOpen(null) }

  return (
    <div className="desk">
      <section className="desk-tasks glass" aria-label={t('To do')}>
        <NewTodo subject={subject} topic={topic} />
        <div className="desk-tasks-list">
          {tasks.length ? (
            tasks.map((g) => (
              <div key={g.id} className={cx('task-group', g.id)}>
                <h2>{t(GROUPS[g.id])}</h2>
                <ul>
                  {g.tasks.map((task) => (
                    <TaskRow key={task.id} task={task} hideClass={!!subject} markClass hideDay={g.id === 'today'} open={task.id === focus?.id} />
                  ))}
                </ul>
              </div>
            ))
          ) : (
            <p className="desk-none">{subject || topic ? t('Nothing to do here') : t('Nothing to do')}</p>
          )}
        </div>
      </section>

      <div className="desk-board" onKeyDown={walk}>
        <div className={cx('desk-scroll', rest.length > 0 && 'more')} ref={scroll} {...(openNote ? { inert: '' } : {})}>
          <div className={cx('desk-grid', `c${columns}`)}>
            <div className="desk-main">
              {!found && <NewNote subject={subject} topic={topic} lecture={onNow} pages={pages} newPage={newPage} autoFocus={!focus} onKept={(id) => setFresh((x) => [id, ...x])} onOpen={(id) => setOpen({ id })} />}
              {columns < 3 && <Pages rows={shownPages} made={made} wide={false} onOpen={(id) => setOpen({ id })} onNew={() => setNewPage((n) => n + 1)} />}
              {grand && lies[0] && card(lies[0], 'L')}
              {columns > 1 ? (
                <div className="desk-subs">
                  {spread.slice(columns === 3 ? 1 : 0).map((col, i) => (
                    <div key={i} className="desk-col">
                      {col.map((x) => card(x, 'M'))}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="desk-col">{spread[0]?.map((x) => card(x, 'M'))}</div>
              )}
              {/* With nothing kept at all, the paper and what it offers to write already say so. */}
              {!list.length && (find.trim() || chosen) && <Nothing find={find} where={subject?.name || (topic && `#${topic}`) || (LOOSE[chosen] ? t(LOOSE[chosen]) : '')} />}
            </div>
            {columns === 3 && (
              <div className="desk-col desk-side">
                <Pages rows={shownPages} made={made} wide onOpen={(id) => setOpen({ id })} onNew={() => setNewPage((n) => n + 1)} />
                {spread[0]?.map((x) => card(x, 'M'))}
              </div>
            )}
          </div>
          {rest.length > 0 && <Older notes={rest} byMonth={!found} lit={lit} onOpen={(id) => setOpen({ id })} />}
        </div>

        <Piles notes={doc.notes.filter((n) => about(n.text))} found={found?.map((f) => f.note)} chosen={chosen} onChoose={(id) => choose(id === chosen ? '' : id)} tall={columns === 3 && !chosen && !found} inert={!!openNote} width={room.width} />

        {openNote && (
          <Sheet
            key={openNote.id}
            note={openNote}
            back={back}
            order={list.map((x) => x.note.id)}
            lit={litList}
            words={words}
            lectures={lectures}
            from={open?.from}
            onOpen={(id, from) => setOpen({ id, ...(from ? { from } : {}) })}
            onClose={() => setOpen(null)}
            onTopic={showTopic}
          />
        )}
      </div>
    </div>
  )
}

/**
 * The arrows walk from note to note by where it lies, not by its place in the page: the cards
 * stand in columns, so the one under this one is rarely the next one written.
 */
function walk(e: React.KeyboardEvent<HTMLDivElement>): void {
  const now = document.activeElement
  if (!/^Arrow/.test(e.key) || e.altKey || e.ctrlKey || !(now instanceof HTMLElement) || !now.matches('[data-nav]')) return
  const here = now.getBoundingClientRect()
  const [up, down, right] = [e.key === 'ArrowUp', e.key === 'ArrowDown', e.key === 'ArrowRight']
  const beyond = (r: DOMRect) => (up ? r.bottom <= here.top + 1 : down ? r.top >= here.bottom - 1 : right ? r.left >= here.right - 1 : r.right <= here.left + 1)
  // Straight on counts for more than near, three to one, so a column is walked down before across.
  const far = (r: DOMRect) => (up || down ? Math.abs(r.top - here.top) + Math.abs(r.left - here.left) * 3 : Math.abs(r.left - here.left) + Math.abs(r.top - here.top) * 3)
  const next = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-nav]')]
    .filter((el) => el !== now && el.getClientRects().length && beyond(el.getBoundingClientRect()))
    .sort((a, b) => far(a.getBoundingClientRect()) - far(b.getBoundingClientRect()))[0]
  if (!next) return
  e.preventDefault()
  next.focus()
  next.scrollIntoView({ block: 'nearest' })
}

/** How many notes too long for the room left are passed over before the desk is full. */
const PASSED = 5

/**
 * The cards that fit whole, since a card half under the edge says less than no card at all.
 * A guess from the sizes alone is near enough to start with. From there a card at a time is
 * laid down, and one that is too long for the room left gives its place to the next.
 */
function useFit(box: React.RefObject<HTMLDivElement | null>, guess: number, list: DeskNote[], when: string): DeskNote[] {
  const key = `${when} ${list.slice(0, 40).map((x) => x.note.id + x.note.text.length).join()}`
  const [last, setFit] = useState({ key, count: guess, long: [] as ID[] })
  const fit = last.key === key ? last : { key, count: guess, long: [] }
  const lies = list.filter((x) => !fit.long.includes(x.note.id)).slice(0, fit.count)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || el.scrollTop) return
    const floor = el.getBoundingClientRect().bottom
    const cut = new Set([...el.querySelectorAll<HTMLElement>('.desk-grid .card')].filter((c) => c.getBoundingClientRect().bottom > floor).map((c) => c.dataset.id))
    // Cards are laid in order and never move the ones before them, so all up to the first cut one stay.
    const i = lies.findIndex((x, at) => at > 0 && cut.has(x.note.id))
    if (i > 0) setFit({ key, count: i, long: [...fit.long, lies[i].note.id] })
    else if (lies.length === fit.count && fit.count < 40 && fit.long.length < PASSED) setFit({ ...fit, count: fit.count + 1 })
    // Measured only when something that changes the fit changes: not on every letter typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fit.count, fit.long.length])
  return lies
}

/** About how far down the paper and the large card reach, so the column beside them holds more. */
const UNDER_LEAD = 430

/** The lines of a note a card shows, past which it stops growing (`-webkit-line-clamp` in notes.css). */
const LINES = 7

/**
 * Fills the columns one card at a time, always the one standing lowest. The first is the one
 * beside, which starts under the block of pages when there is one.
 */
function spreadOut(list: DeskNote[], columns: number, head: number, side: number): DeskNote[][] {
  const out: DeskNote[][] = Array.from({ length: columns }, () => [])
  const tall = out.map((_, i) => (columns === 3 && i === 0 ? side : head))
  for (const x of list) {
    const i = tall.indexOf(Math.min(...tall))
    out[i].push(x)
    // Near enough without measuring: a line of about forty letters, and a footer. A card never
    // grows past the seven lines it shows, so a long note does not make its column look full.
    tall[i] += 70 + Math.min(LINES, Math.ceil(x.note.text.length / 40)) * 21
  }
  return out
}

function Nothing({ find, where }: { find: string; where: string }) {
  if (find.trim())
    return (
      <div className="desk-none big">
        <h3>{t('Nothing says \u201c{what}\u201d', { what: find.trim() })}</h3>
        <p>{t('Try one other word from the same thought.')}</p>
      </div>
    )
  return <p className="desk-none">{where ? t('Nothing about {name} yet', { name: where }) : t('No notes yet')}</p>
}

/** The light end of the desk: one line each, by the month they were written in. */
function Older({ notes, byMonth, lit, onOpen }: { notes: Note[]; byMonth: boolean; lit?: Set<string>; onOpen(id: ID): void }) {
  const { doc, tz, today } = useStore()
  // Two hundred lines is already more than anyone reads at once, but the rest of a pile
  // must be reachable: the foot of the list asks for the next two hundred.
  const [most, setMost] = useState(200)
  const rows: { head: string; notes: Note[] }[] = []
  for (const n of notes.slice(0, most)) {
    const [year, month] = dayKey(n.createdAt, tz).split('-')
    const head = byMonth ? `${t(MONTHS[Number(month) - 1])}${today.startsWith(year) ? '' : ` ${year}`}` : t('Also')
    if (rows.at(-1)?.head !== head) rows.push({ head, notes: [] })
    rows.at(-1)!.notes.push(n)
  }
  return (
    <section className="desk-older glass">
      {rows.map((r) => (
        <div key={r.head}>
          <h2>{r.head}</h2>
          <div className="desk-lines">
            {r.notes.map((n) => {
              const s = doc.subjects.find((x) => x.id === n.subjectId)
              const title = noteParts(n.text).title || bareLine(n.text.split('\n')[0])
              return (
                <button key={n.id} type="button" className="desk-line" data-nav data-id={n.id} onClick={() => onOpen(n.id)}>
                  {s ? <ClassMark s={s} size={16} plain /> : <span className="class-mark loose" />}
                  <b>{lit?.size ? title.split(/([\p{L}\p{N}]+)/u).map((w, i) => (lit.has(fold(w)) ? <mark key={i}>{w}</mark> : w)) : title}</b>
                  <span>{byMonth ? fmtDayShort(dayKey(n.createdAt, tz)).replace(/\s\w+$/, '') : dayText(dayKey(n.createdAt, tz), today)}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
      {notes.length > most && (
        <button type="button" className="btn small" onClick={() => setMost(most + 200)}>
          {t('Show {n} more', { n: Math.min(200, notes.length - most) })}
        </button>
      )}
    </section>
  )
}

/** Pages worth a row before the rest fold away. Past this the block would be the desk. */
const PAGES_SHOWN = 4

/**
 * About how far down the block of pages reaches, so the cards beside it start under it and not
 * behind it. A row with a next step takes two lines, one without takes one.
 */
function pagesTall(rows: DeskPage[]): number {
  if (!rows.length) return 0
  const shown = rows.slice(0, PAGES_SHOWN)
  return 62 + shown.reduce((h, r) => h + (r.next ? 52 : 33), 0) + (rows.length > shown.length ? 34 : 0)
}

/**
 * The plans that are running, at the top of the right column: the name, how far it has come,
 * and the one step that comes next. With no pages there is no block. Where there is no right
 * column the same thing is a row of chips over the cards.
 */
function Pages({ rows, made, wide, onOpen, onNew }: { rows: DeskPage[]; made: Map<ID, string>; wide: boolean; onOpen(id: ID): void; onNew(): void }) {
  const { today } = useStore()
  const [all, setAll] = useState(false)
  if (!rows.length) return null
  const shown = all ? rows : rows.slice(0, PAGES_SHOWN)
  const left = rows.length - shown.length
  const more = (className: string) => (
    <button type="button" className={className} onClick={() => setAll(true)}>
      {t('{n} more', { n: left })}
    </button>
  )
  if (!wide)
    return (
      <div className="page-chips" role="group" aria-label={t('Pages')}>
        {shown.map((r) => (
          <button key={r.page.note.id} type="button" className="page-chip" data-nav data-id={r.page.note.id} title={[r.page.name, made.get(r.page.note.id)].filter(Boolean).join(', ')} onClick={() => onOpen(r.page.note.id)}>
            <Milestone size={14} />
            <b>{r.page.name}</b>
            {made.has(r.page.note.id) && <small>{made.get(r.page.note.id)}</small>}
            {r.total > 0 && <i>{t('{done} of {total}', { done: r.done, total: r.total })}</i>}
          </button>
        ))}
        {left > 0 && more('page-chip more')}
      </div>
    )
  return (
    <section className="pages glass" aria-label={t('Pages')}>
      <header>
        <h2>{t('Pages')}</h2>
        <IconButton label={t('New page')} onClick={onNew}>
          <Plus size={16} />
        </IconButton>
      </header>
      {shown.map((r) => (
        <button key={r.page.note.id} type="button" className="page-row" data-nav data-id={r.page.note.id} onClick={() => onOpen(r.page.note.id)}>
          <span className="page-head">
            <b>{r.page.name}</b>
            {made.has(r.page.note.id) && <small>{made.get(r.page.note.id)}</small>}
            {r.total > 0 && <i>{t('{done} of {total}', { done: r.done, total: r.total })}</i>}
          </span>
          {r.next && (
            <span className="page-next">
              <em>{r.next.title}</em>
              {r.day && <span>{dayText(r.day, today)}</span>}
            </span>
          )}
        </button>
      ))}
      {left > 0 && more('btn small')}
    </section>
  )
}

const name = (x: string) => (Object.values(LOOSE).includes(x) ? t(x) : x)

const CHIP_GAP = 8
/** Under this a chip cannot hold even a short code, so rows grow no wider than they must. */
const CHIP_ROOM = 150

/** Chips per row, so that both rows come out even and there are never more than two. */
function chipsPerRow(count: number, width: number): number {
  const fit = Math.max(1, Math.floor((width + CHIP_GAP) / (CHIP_ROOM + CHIP_GAP)))
  return Math.ceil(count / Math.min(2, Math.max(1, Math.ceil(count / fit))))
}

/** What the mark, the count and the padding of a chip take, leaving the rest of its width for a name. */
const CHIP_TAKEN = 76

/** The full name where it fits, else the class code. Neither: it is for the caller to find more room. */
function chipLabel(full: string, code: string | undefined, room: number): string {
  const wide = (s: string) => s.length * 6.6 + 4
  if (room >= wide(full)) return full
  return code && room >= wide(code) ? code : ''
}

/** One pile per class along the foot, and one for everything else. */
function Piles({ notes, found, chosen, onChoose, tall, inert, width }: { notes: Note[]; found?: Note[]; chosen: string; onChoose(id: string): void; tall: boolean; inert: boolean; width: number }) {
  const { doc, tz, today, dispatch } = useStore()
  const all = piles(notes, doc.subjects, found)
  const [over, setOver] = useState('')
  // Past six, a pile card would be too narrow to say anything, so they all become chips.
  const big = tall && (all.length <= 6 || (all.length === 7 && width >= 1000))
  const perRow = chipsPerRow(all.length, width)
  const chip = (width - (perRow - 1) * CHIP_GAP) / perRow
  // The name goes beside the mark where every one of them fits. Once one does not, they all drop
  // to a line of their own, which is the whole width of the chip: a nameless chip is a riddle.
  const beside = all.map((p) => chipLabel(name(p.name), p.subject?.code, chip - CHIP_TAKEN))
  const under = !big && beside.some((x) => !x)
  // With no classes there is only "Everything else", and one pile says nothing.
  if (all.length < 2) return null
  return (
    <div className={cx('piles', big && 'tall')} style={big ? undefined : { gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))` }} role="group" aria-label={t('Notes by class')} {...(inert ? { inert: '' } : {})}>
      {all.map((p, i) => {
        const exam = p.subject?.examAt ? dayKey(p.subject.examAt, tz) : undefined
        const count = found ? p.found! : p.notes.length
        // On its own line the shortest of the two that fits, and failing both the name, cut short by the box.
        const label = under ? chipLabel(name(p.name), p.subject?.code, chip - 24) || p.subject?.code || name(p.name) : beside[i]
        return (
          <button
            key={p.id}
            type="button"
            className={cx('pile', chosen === p.id && 'on', found && !count && 'off', over === p.id && 'over', big && 'tall', big && !p.notes.length && 'empty', under && 'under')}
            style={colorVar(p.subject?.color ?? 'var(--surface)')}
            data-nav
            aria-pressed={chosen === p.id}
            title={p.name}
            onClick={() => onChoose(p.id)}
            onDragOver={(e) => p.id !== 'earlier' && e.dataTransfer.types.includes('application/pace-note') && (e.preventDefault(), setOver(p.id))}
            onDragLeave={() => setOver('')}
            onDrop={(e) => {
              e.preventDefault()
              setOver('')
              const id = e.dataTransfer.getData('application/pace-note')
              if (id) dispatch({ type: 'note/update', id, patch: { subjectId: p.subject?.id } })
            }}
          >
            <span className="pile-head">
              {p.subject ? <ClassMark s={p.subject} size={big ? 24 : under ? 16 : 20} /> : <span className="class-mark loose" style={{ '--mark': `${big ? 24 : under ? 16 : 20}px` } as React.CSSProperties}><NotebookPen /></span>}
              {!big && !under && label && <b>{label}</b>}
              <i>{count}</i>
            </span>
            {under && <b>{label}</b>}
            {big && (
              <>
                <b>{name(p.name)}</b>
                {p.notes.length > 0 && (
                  <span className="pile-top">
                    {p.notes.slice(0, 2).map((n) => (
                      <span key={n.id}>{noteParts(n.text).title || bareLine(n.text.split('\n')[0])}</span>
                    ))}
                  </span>
                )}
                {exam && exam >= today && !found && <em>{t('Exam {day}', { day: fmtDayShort(exam).replace(/^\w+\s/, '') })}</em>}
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** The line to-dos go in, above the list. */
function NewTodo({ subject, topic }: { subject?: { id: ID }; topic?: string }) {
  const { doc, today, dispatch } = useStore()
  const [text, setText] = useState('')
  const read = readThought(text, 'todo', doc.subjects, today)
  const named = read?.subjectId ?? subject?.id
  const guess = useMomentGuess(read, named)
  const { moment, again } = guess
  // Waiting for a class's own event says which class it is about.
  const s = doc.subjects.find((x) => x.id === (named ?? (moment && 'subjectId' in moment ? moment.subjectId : undefined)))
  const field = useRef<HTMLInputElement>(null)
  return (
    <>
    <label className="desk-adder">
      <Plus size={16} />
      <input
        ref={field}
        type="text"
        value={text}
        aria-label={t('New to-do')}
        placeholder={t('Add a to-do')}
        onChange={(e) => {
          setText(e.target.value)
          if (!e.target.value.trim()) again()
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !read) return
          e.preventDefault()
          dispatch(thoughtAction({ ...read, text: topic && !hasTopic(read.text, topic) ? `${read.text} #${topic}` : read.text, ...(s ? { subjectId: s.id } : {}), waits: moment }, newId(), Date.now()))
          setText('')
          again()
        }}
      />
      <span className="desk-adder-read">
        {read?.dueOn && <span>{dayText(read.dueOn, today)}</span>}
        {s && <ClassMark s={s} size={16} plain />}
      </span>
    </label>
    <div className="desk-adder-moment" aria-live="polite">
      <MomentGuess guess={guess} onDone={() => field.current?.focus()} />
    </div>
    </>
  )
}
