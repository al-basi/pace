// Persistence. Everything is JSON files in the app's data folder:
//
//   data/chroniq.json          the document (calendars, events, subjects, ...)
//   data/chroniq.json.bak      the previous good save
//   data/feeds/<id>.json      last fetched copy of each subscribed calendar
//   data/canvas.json          what the school's Canvas said last
//   data/snapshots/           one copy per day, plus copies taken before risky operations
//
// Rules: writes are atomic (temp file + rename), a file that cannot be read is
// set aside and never overwritten, and loading falls back through the backups.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sanitizeDoc, sanitizeFeed } from '../core/backup'
import { readSnapshot, type CanvasSnapshot } from '../core/canvas'
import { defaultDoc } from '../core/defaults'
import type { Doc, FeedData, Feeds } from '../core/types'

export interface LoadResult {
  doc: Doc
  feeds: Feeds
  /** Set when the main file was unreadable and something else was loaded instead. */
  warning?: string
  firstRun: boolean
}

export function atomicWrite(path: string, text: string, mode?: number): void {
  const tmp = `${path}.tmp-${process.pid}`
  writeFileSync(tmp, text, { encoding: 'utf8', mode })
  renameSync(tmp, path)
}

export class Store {
  private dir: string
  private file: string
  private feedDir: string
  private snapDir: string
  private canvasFile: string
  private timer: NodeJS.Timeout | null = null
  private pending: Doc | null = null

  constructor(userData: string) {
    this.dir = join(userData, 'data')
    this.file = join(this.dir, 'chroniq.json')
    this.feedDir = join(this.dir, 'feeds')
    this.snapDir = join(this.dir, 'snapshots')
    this.canvasFile = join(this.dir, 'canvas.json')
    for (const d of [this.dir, this.feedDir, this.snapDir]) mkdirSync(d, { recursive: true })
  }

  private tryRead(path: string, today: string): Doc | null {
    try {
      return sanitizeDoc(JSON.parse(readFileSync(path, 'utf8')), today)
    } catch {
      return null
    }
  }

  private snapshots(): string[] {
    try {
      return readdirSync(this.snapDir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .reverse()
        .map((f) => join(this.snapDir, f))
    } catch {
      return []
    }
  }

  load(today: string): LoadResult {
    let doc: Doc | null = null
    let warning: string | undefined
    const firstRun = !existsSync(this.file) && !existsSync(this.file + '.bak') && !this.snapshots().length
    if (existsSync(this.file)) {
      doc = this.tryRead(this.file, today)
      if (!doc) {
        // Move the unreadable file aside: it is kept for inspection, and the next
        // save can no longer copy it over the good .bak file.
        const aside = join(this.dir, `chroniq.unreadable-${Date.now()}.json`)
        try {
          renameSync(this.file, aside)
        } catch {
          /* nothing more we can do */
        }
        warning = `Your data file could not be read. It was kept as ${aside}.`
      }
    }
    if (!doc && !firstRun) {
      for (const candidate of [this.file + '.bak', ...this.snapshots()]) {
        if (!existsSync(candidate)) continue
        doc = this.tryRead(candidate, today)
        if (doc) {
          warning = `${warning ?? 'Your data file was missing.'} Restored the latest backup instead.`
          break
        }
      }
      if (!doc) warning = `${warning ?? 'Your data file was missing.'} No backup could be read, so Chroniq started empty.`
    }
    doc ??= defaultDoc(today)

    const feeds: Feeds = {}
    const subscribed = new Set(doc.calendars.filter((c) => c.kind === 'subscribed').map((c) => c.id))
    for (const id of subscribed) {
      try {
        const feed = sanitizeFeed(JSON.parse(readFileSync(join(this.feedDir, `${id}.json`), 'utf8')))
        if (feed) feeds[id] = feed
      } catch {
        /* missing or damaged: the calendar shows as empty until the next refresh */
      }
    }
    // Feed files of calendars that no longer exist.
    try {
      for (const f of readdirSync(this.feedDir)) if (f.endsWith('.json') && !subscribed.has(f.slice(0, -5))) rmSync(join(this.feedDir, f), { force: true })
    } catch {
      /* ignore */
    }
    this.dailySnapshot(today)
    return { doc, feeds, warning, firstRun }
  }

  /** Saves soon. Many quick changes become one write. */
  save(doc: Doc): void {
    this.pending = doc
    if (this.timer) return
    this.timer = setTimeout(() => this.flush(), 250)
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (!this.pending) return
    const doc = this.pending
    this.pending = null
    try {
      try {
        copyFileSync(this.file, this.file + '.bak')
      } catch {
        /* a missing .bak is not fatal */
      }
      atomicWrite(this.file, JSON.stringify(doc))
    } catch (err) {
      console.error('Could not save data:', err)
      this.pending = doc // try again with the next change
    }
  }

  saveFeed(id: string, feed: FeedData): void {
    try {
      atomicWrite(join(this.feedDir, `${id}.json`), JSON.stringify(feed))
    } catch (err) {
      console.error('Could not save feed:', err)
    }
  }

  loadCanvas(): CanvasSnapshot | null {
    try {
      return readSnapshot(JSON.parse(readFileSync(this.canvasFile, 'utf8')))
    } catch {
      return null // missing or damaged: the next refresh brings it back
    }
  }

  saveCanvas(snapshot: CanvasSnapshot | null): void {
    try {
      if (snapshot) atomicWrite(this.canvasFile, JSON.stringify(snapshot))
      else rmSync(this.canvasFile, { force: true })
    } catch (err) {
      console.error('Could not save what Canvas said:', err)
    }
  }

  /** Copy of the current file, e.g. before importing a backup over it. */
  snapshot(label: string): void {
    this.flush()
    if (!existsSync(this.file)) return
    try {
      copyFileSync(this.file, join(this.snapDir, `chroniq-${label}.json`))
    } catch {
      /* ignore */
    }
  }

  private dailySnapshot(today: string): void {
    if (!existsSync(this.file)) return
    const target = join(this.snapDir, `chroniq-${today}.json`)
    if (existsSync(target)) return
    try {
      copyFileSync(this.file, target)
      const daily = this.snapshots().filter((f) => /chroniq-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      for (const old of daily.slice(10)) rmSync(old, { force: true })
    } catch {
      /* ignore */
    }
  }

  get dataDir(): string {
    return this.dir
  }
}
