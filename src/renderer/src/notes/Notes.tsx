// The desk: the paper always at hand, under it everything you wrote down, day by day, with the
// to-dos on one side and your pages and classes on the other. One press opens a note into a
// large sheet.

import { shortName, fullName } from '../../../core/subjects'
import { Hash, Milestone, NotebookPen, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { LOOSE, findNotes, fold, lectureNow, listByDay, noteLectures, noteWords, pileOf, piles, withEarlier } from '../../../core/desk'
import { hasTopic, readThought, taskGroups, thoughtAction, topics, type TaskGroupId } from '../../../core/notes'
import { aboutPages, dayOfTodo, deskPages, guessPage, madeOf, pagesOf, type DeskPage, type Page } from '../../../core/pages'
import { MONTHS, dayKey, fmtDayShort, fmtTime } from '../../../core/time'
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
import { TaskRow, dayText, useStepNews } from './tasks'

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
  // Notes written in this sitting stay first, so you can see where they landed.
  const [fresh, setFresh] = useState<ID[]>([])
  const board = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1000)

  useEffect(() => {
    const el = board.current!
    const on = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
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
    const card = was.current && board.current?.querySelector<HTMLElement>(`[data-nav][data-id="${was.current}"]`)
    was.current = null
    if (card && document.activeElement === document.body) card.focus()
  }, [open])

  const known = topics(doc)
  const topic = known.find((x) => `#${x}` === chosen)
  const subject = doc.subjects.find((s) => s.id === chosen && !s.archived)
  // Which of the two scrolls depends on the room: beside the pages the paper stands still.
  const toTop = () => board.current?.querySelectorAll('.desk-main, .desk-list').forEach((el) => el.scrollTo({ top: 0 }))
  const choose = (id: string) => {
    onPile(id)
    setOpen(null)
    toTop()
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
  const onNow = useMemo(() => lectureNow(all, now), [all, now])
  const pages = useMemo(() => pagesOf(doc.notes), [doc.notes])
  /** Counts the presses on "New page", each of which readies the paper for one. */
  const [newPage, setNewPage] = useState(0)
  const made = useMemo(() => madeOf(pages, tz, doc.settings.hour12), [pages, tz, doc.settings.hour12])

  const about = (text: string) => !topic || hasTopic(text, topic)
  const inPile = (n: Note) => !chosen || !!topic || pileOf(n, doc.subjects) === chosen
  const here = (n: Note) => inPile(n) && about(n.text)
  const dayOf = useMemo(() => dayOfTodo(doc.events, today, tz, nextOf), [doc.events, today, tz, nextOf])
  // A plan of a class that is over lies in the pile of earlier classes, like its other notes.
  const running = (n: Note) => !!chosen || !doc.subjects.some((s) => s.id === n.subjectId && s.archived)
  const rows = useMemo(() => deskPages(pages.filter((p) => here(p.note) && running(p.note)), doc.todos, doc.notes, dayOf), [pages, doc.todos, doc.notes, doc.subjects, dayOf, chosen, topic])
  // A page with a row of its own does not lie among the lines as well. One without a row there
  // is a line like any other, or it would be nowhere. What was looked for is the one exception:
  // there, everything that answers is an answer.
  const inColumn = useMemo(() => new Set(rows.map((r) => r.page.note.id)), [rows])
  const mine = doc.notes.filter((n) => here(n) && !inColumn.has(n.id))

  const found = useMemo(() => (find.trim() ? findNotes(find, doc.notes, doc.subjects, now) : null), [find, doc.notes, doc.subjects, now])
  const lit = useMemo(() => (find.trim() ? new Set(fold(find).split(/[^\p{L}\p{N}]+/u).filter(Boolean)) : undefined), [find])
  // The writing field redraws on a new array, so it must be the same one until the words change.
  const litList = useMemo(() => (lit ? [...lit] : undefined), [lit])
  const lists = found ? [{ id: 'found', notes: found.filter((f) => inPile(f.note)).map((f) => f.note) }].filter((x) => x.notes.length) : listByDay(mine, { today, tz, fresh, lectures, ...(chosen || topic ? {} : { now: onNow }) })
  // The other way round: which pages each note is written about, said beside its line.
  const written = useMemo(() => aboutPages(pages, doc.notes), [pages, doc.notes])
  const pagesAbout = useMemo(() => {
    const out = new Map<ID, Page[]>()
    for (const p of pages) for (const n of written.get(p.note.id) ?? []) out.set(n.id, [...(out.get(n.id) ?? []), p])
    return out
  }, [pages, written])
  const hits = useMemo(() => new Map(found?.map((f) => [f.note.id, f.hits])), [found])

  const tasks = taskGroups(doc, today, tz, subject?.id, nextOf)
    .map((g) => ({ ...g, tasks: g.tasks.filter((x) => about(x.kind === 'todo' ? x.todo.title : x.deadline.title)) }))
    .filter((g) => g.tasks.length)

  // The column with pages and classes needs a wide window. Without it they are rows of chips.
  const wide = width >= 900
  const shownPages = found ? [] : rows

  const act: CardActions = {
    open: (note, from) => setOpen({ id: note.id, from }),
    pin: (note) => dispatch({ type: 'note/update', id: note.id, patch: { pinned: note.pinned ? undefined : true } }),
    seen: (note) => dispatch({ type: 'note/update', id: note.id, patch: { showOn: undefined } }),
    remove: (note) => dispatch({ type: 'note/remove', id: note.id }),
    toTodo: (note) => dispatch({ type: 'note/toTodo', id: note.id, todo: { id: newId(), title: note.text.trim().replace(/\s*\n\s*/g, ', '), createdAt: Date.now(), ...(note.subjectId ? { subjectId: note.subjectId } : {}), ...(note.pageId ? { pageId: note.pageId } : {}) } }),
    topic: showTopic
  }
  const openNote = open && doc.notes.find((n) => n.id === open.id)
  /** While the sheet is up, the desk under it is out of the way. */
  const away = openNote ? { inert: '' } : {}
  const classes = (inColumn: boolean) => <Piles notes={found ? doc.notes : doc.notes.filter((n) => about(n.text))} found={found?.map((f) => f.note)} chosen={chosen} onChoose={(id) => choose(id === chosen ? '' : id)} inColumn={inColumn} inert={!!openNote} width={width} />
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

      <div className={cx('desk-board', wide && 'wide')} ref={board} onKeyDown={walk}>
        <div className="desk-main" {...away}>
          {!found && <NewNote subject={subject} topic={topic} lecture={onNow} pages={pages} newPage={newPage} autoFocus={!focus} onKept={(id) => (setFresh((x) => [id, ...x]), toTop())} onOpen={(id) => setOpen({ id })} />}
          {!wide && <Pages rows={shownPages} made={made} onOpen={(id) => setOpen({ id })} />}
          <div className="desk-list">
            <Lists lists={lists} open={openNote?.id} pagesAbout={pagesAbout} hideClass={!!subject} lit={(n) => hits.get(n.id) ?? lit} act={act} onPage={(id) => setOpen({ id })} />
            {/* With nothing kept at all, the paper and what it offers to write already say so. */}
            {!lists.length && (find.trim() || chosen) && <Nothing find={find} where={(subject && fullName(subject)) || (topic && `#${topic}`) || (LOOSE[chosen] ? t(LOOSE[chosen]) : '')} />}
          </div>
        </div>
        {wide ? (
          <aside className="desk-side glass" {...away}>
            {(shownPages.length > 0 || (!found && !chosen)) && <PageList rows={shownPages} about={written} made={made} onOpen={(id) => setOpen({ id })} onNew={() => setNewPage((n) => n + 1)} />}
            {classes(true)}
            <Topics known={known} notes={doc.notes} chosen={topic} onChoose={(x) => (x === topic ? choose('') : showTopic(x))} />
          </aside>
        ) : (
          classes(false)
        )}

        {openNote && (
          <Sheet
            key={openNote.id}
            note={openNote}
            back={back}
            order={lists.flatMap((x) => x.notes.map((n) => n.id))}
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
 * The arrows walk by where things lie, not by their place in the page: the list and the column
 * stand side by side, and in a small window the chips of the pages and classes above and below.
 */
function walk(e: React.KeyboardEvent<HTMLDivElement>): void {
  const now = document.activeElement
  if (!/^Arrow/.test(e.key) || e.altKey || e.ctrlKey || !(now instanceof HTMLElement) || !now.matches('[data-nav]')) return
  const here = now.getBoundingClientRect()
  const [up, down, right] = [e.key === 'ArrowUp', e.key === 'ArrowDown', e.key === 'ArrowRight']
  const beyond = (r: DOMRect) => (up ? r.bottom <= here.top + 1 : down ? r.top >= here.bottom - 1 : right ? r.left >= here.right - 1 : r.right <= here.left + 1)
  // Up and down, whatever stands straight over or under is next, however wide it is. Else
  // straight on counts for more than near, three to one.
  const across = (r: DOMRect) => (up || down ? (r.left < here.right && r.right > here.left ? 0 : Math.abs(r.left - here.left)) : Math.abs(r.top - here.top))
  const far = (r: DOMRect) => (up || down ? Math.abs(r.top - here.top) : Math.abs(r.left - here.left)) + across(r) * 3
  const next = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-nav]')]
    .filter((el) => el !== now && el.getClientRects().length && beyond(el.getBoundingClientRect()))
    .sort((a, b) => far(a.getBoundingClientRect()) - far(b.getBoundingClientRect()))[0]
  if (!next) return
  e.preventDefault()
  next.focus()
  next.scrollIntoView({ block: 'nearest' })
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

const HEADS: Record<string, string> = { fresh: 'Just written', back: 'Back today', lecture: 'Last lecture', pinned: 'Pinned' }

/** More rows than this at once is more than anyone reads, and slower to draw than a key press. */
const ROWS = 100

/** Everything written, one row each, under the day it was written. */
function Lists({ lists, open, pagesAbout, hideClass, lit, act, onPage }: { lists: { id: string; notes: Note[] }[]; open?: ID; pagesAbout: Map<ID, Page[]>; hideClass: boolean; lit(n: Note): Set<string> | undefined; act: CardActions; onPage(id: ID): void }) {
  const { doc, tz, today } = useStore()
  const [most, setMost] = useState(ROWS)
  const total = lists.reduce((n, x) => n + x.notes.length, 0)
  // The sheet steps on to notes further down than this. Closed there, it needs a row to come back to.
  const at = open ? lists.flatMap((x) => x.notes).findIndex((n) => n.id === open) : -1
  if (at >= most) setMost(Math.ceil((at + 1) / ROWS) * ROWS)
  let room = most
  return (
    <>
      {lists.map(({ id, notes }) => {
        const shown = notes.slice(0, Math.max(0, room))
        room -= notes.length
        if (!shown.length) return null
        const isDay = id.length === 10
        const month = /^(\d{4})-(\d\d)$/.exec(id)
        const head = isDay ? dayText(id, today) : month ? `${t(MONTHS[Number(month[2]) - 1])}${today.startsWith(month[1]) ? '' : ` ${month[1]}`}` : HEADS[id] && t(HEADS[id])
        return (
          <section key={id} className={cx('day', HEADS[id] && 'kept')}>
            {head && <h2>{head}</h2>}
            <div className="day-rows">
              {shown.map((n) => {
                const day = dayKey(n.createdAt, tz)
                const when = isDay ? fmtTime(n.createdAt, tz, doc.settings.hour12) : month ? fmtDayShort(day).replace(/^\S+ /, '') : dayText(day, today)
                return <DeskCard key={n.id} note={n} lit={lit(n)} act={act} row={{ when, pages: pagesAbout.get(n.id) ?? [], hideClass, onPage }} />
              })}
            </div>
          </section>
        )
      })}
      {total > most && (
        <button type="button" className="btn small desk-more" onClick={() => setMost(most + ROWS)}>
          {t('Show {n} more', { n: Math.min(ROWS, total - most) })}
        </button>
      )}
    </>
  )
}

/** Pages worth a row before the rest fold away: a screenful, with the classes still in sight. */
const PAGES_SHOWN = 8
const CHIPS_SHOWN = 4
/** Most students have four classes and some eight. Past that the topics under them would be out of sight. */
const CLASSES_SHOWN = 8
const CLASSES_FOLD = 10

/**
 * What lasts: plans, people, places, anything with a name. A plan says how far it has come and
 * the one step that comes next, and any other page how much is written about it.
 */
function PageList({ rows, about, made, onOpen, onNew }: { rows: DeskPage[]; about: Map<ID, Note[]>; made: Map<ID, string>; onOpen(id: ID): void; onNew(): void }) {
  const { today } = useStore()
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, PAGES_SHOWN)
  const left = rows.length - shown.length
  return (
    <section className="pages" aria-label={t('Pages')}>
      <header>
        <h2>{t('Pages')}</h2>
        <IconButton label={t('New page')} onClick={onNew}>
          <Plus size={16} />
        </IconButton>
      </header>
      {shown.map((r) => {
        const id = r.page.note.id
        const count = about.get(id)?.length ?? 0
        return (
          <button key={id} type="button" className="page-row" data-nav data-id={id} onClick={() => onOpen(id)}>
            <span className="page-head">
              <b>{r.page.name}</b>
              {made.has(id) && <small>{made.get(id)}</small>}
              {r.total > 0 ? <i>{t('{done} of {total}', { done: r.done, total: r.total })}</i> : count > 0 && <i title={t('Written about it')}>{count}</i>}
            </span>
            {r.next && (
              <span className="page-next">
                <em>{r.next.title}</em>
                {r.day && <span>{dayText(r.day, today)}</span>}
              </span>
            )}
          </button>
        )
      })}
      {left > 0 && (
        <button type="button" className="btn small" onClick={() => setAll(true)}>
          {t('{n} more', { n: left })}
        </button>
      )}
    </section>
  )
}

/** Where there is no column for them, the same pages are a row of chips. */
function Pages({ rows, made, onOpen }: { rows: DeskPage[]; made: Map<ID, string>; onOpen(id: ID): void }) {
  const [all, setAll] = useState(false)
  if (!rows.length) return null
  const shown = all ? rows : rows.slice(0, CHIPS_SHOWN)
  const left = rows.length - shown.length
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
      {left > 0 && (
        <button type="button" className="page-chip more" onClick={() => setAll(true)}>
          {t('{n} more', { n: left })}
        </button>
      )}
    </div>
  )
}

const TOPICS_SHOWN = 6

/** The #words in use, the most used first. */
function Topics({ known, notes, chosen, onChoose }: { known: string[]; notes: Note[]; chosen?: string; onChoose(topic: string): void }) {
  const [all, setAll] = useState(false)
  const shown = all ? known : known.filter((x, i) => i < TOPICS_SHOWN || x === chosen)
  const counts = useMemo(() => new Map(shown.map((x) => [x, notes.filter((n) => hasTopic(n.text, x)).length])), [notes, shown.join()])
  if (!known.length) return null
  return (
    <section className="side-topics" aria-label={t('Topics')}>
      <h2>{t('Topics')}</h2>
      {shown.map((x) => (
        <button key={x} type="button" className={cx('side-row', x === chosen && 'on')} data-nav aria-pressed={x === chosen} onClick={() => onChoose(x)}>
          <Hash size={15} />
          <b>{x}</b>
          <i>{counts.get(x)}</i>
        </button>
      ))}
      {known.length > shown.length && (
        <button type="button" className="btn small" onClick={() => setAll(true)}>
          {t('{n} more', { n: known.length - shown.length })}
        </button>
      )}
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

/** One pile per class and one for everything else: rows in the column, chips along the foot without one. */
function Piles({ notes, found, chosen, onChoose, inColumn, inert, width }: { notes: Note[]; found?: Note[]; chosen: string; onChoose(id: string): void; inColumn: boolean; inert: boolean; width: number }) {
  const { doc, dispatch } = useStore()
  const all = piles(notes, doc.subjects, found)
  const [over, setOver] = useState('')
  const [every, setEvery] = useState(false)
  // Folded, a class still shows when it is the chosen one or has an answer, and so do the loose piles.
  const shown = inColumn && !every && all.filter((p) => p.subject).length > CLASSES_FOLD ? all.filter((p, i) => i < CLASSES_SHOWN || !p.subject || p.id === chosen || !!p.found) : all
  const perRow = chipsPerRow(all.length, width)
  const chip = (width - (perRow - 1) * CHIP_GAP) / perRow
  // The name goes beside the mark where every one of them fits. Once one does not, they all drop
  // to a line of their own, which is the whole width of the chip: a nameless chip is a riddle.
  const beside = all.map((p) => chipLabel(name(p.name), shortName(p.subject), chip - CHIP_TAKEN))
  const under = !inColumn && beside.some((x) => !x)
  // With no classes there is only "Everything else", and one pile says nothing.
  if (all.length < 2) return null
  const size = inColumn || under ? 16 : 20
  return (
    <div className={cx('piles', inColumn && 'in-column')} style={inColumn ? undefined : { gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))` }} role="group" aria-label={t('Notes by class')} {...(inert ? { inert: '' } : {})}>
      {inColumn && <h2>{t('Classes')}</h2>}
      {shown.map((p, i) => {
        const count = found ? p.found! : p.notes.length
        // On its own line the shortest of the two that fits, and failing both the name, cut short by the box.
        const label = inColumn ? name(p.name) : under ? chipLabel(name(p.name), shortName(p.subject), chip - 24) || shortName(p.subject) || name(p.name) : beside[i]
        return (
          <button
            key={p.id}
            type="button"
            className={cx('pile', inColumn && 'side-row', chosen === p.id && 'on', found && !count && 'off', over === p.id && 'over', under && 'under')}
            style={colorVar(p.subject?.color ?? 'var(--surface)')}
            data-nav
            aria-pressed={chosen === p.id}
            title={name(p.name)}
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
              {p.subject ? <ClassMark s={p.subject} size={size} /> : <span className="class-mark loose" style={{ '--mark': `${size}px` } as React.CSSProperties}><NotebookPen /></span>}
              {!under && label && <b>{label}</b>}
              {(count > 0 || !inColumn) && <i>{count}</i>}
            </span>
            {under && <b>{label}</b>}
          </button>
        )
      })}
      {all.length > shown.length && (
        <button type="button" className="btn small" onClick={() => setEvery(true)}>
          {t('{n} more', { n: all.length - shown.length })}
        </button>
      )}
    </div>
  )
}

/** The line to-dos go in, above the list. */
function NewTodo({ subject, topic }: { subject?: { id: ID }; topic?: string }) {
  const { doc, tz, today, dispatch } = useStore()
  const stepNews = useStepNews()
  const [text, setText] = useState('')
  const read = readThought(text, 'todo', doc.subjects, today)
  const named = read?.subjectId ?? subject?.id
  const guess = useMomentGuess(read, named)
  const { moment, again } = guess
  const [noPage, setNoPage] = useState(false)
  const pages = useMemo(() => pagesOf(doc.notes), [doc.notes])
  const page = read && !noPage ? guessPage(read.text, pages) : undefined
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
          if (!e.target.value.trim()) (again(), setNoPage(false))
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !read) return
          e.preventDefault()
          const add = thoughtAction({ ...read, text: topic && !hasTopic(read.text, topic) ? `${read.text} #${topic}` : read.text, ...(s ? { subjectId: s.id } : {}), pageId: page?.note.id, waits: moment }, newId(), Date.now())
          dispatch(add)
          if (add.type === 'todo/add') stepNews(add.todo)
          setText('')
          setNoPage(false)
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
      {page && (
        <span className="new-page">
          <Milestone size={15} />
          <span>{[page.name, madeOf(pages, tz, doc.settings.hour12).get(page.note.id)].filter(Boolean).join(', ')}</span>
          <IconButton label={t('Not about {name}', { name: page.name })} onClick={() => (setNoPage(true), field.current?.focus())}>
            <X size={13} />
          </IconButton>
        </span>
      )}
    </div>
    </>
  )
}
