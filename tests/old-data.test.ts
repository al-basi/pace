import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { defaultDoc } from '../src/core/defaults'
import { bringOldData } from '../src/main/old-data'
import { Store } from '../src/main/store'

const TODAY = '2026-12-22'
let root: string
let from: string
let to: string
const put = (path: string, text: string) => writeFileSync(join(from, path), text)

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pace-old-'))
  from = join(root, 'Chroniq')
  to = join(root, 'Pace')
  mkdirSync(join(from, 'data', 'snapshots'), { recursive: true })
  mkdirSync(join(from, 'data', 'feeds'))
  const base = defaultDoc(TODAY)
  const doc = JSON.stringify({ ...base, settings: { ...base.settings, accent: '#112233' } })
  put('data/chroniq.json', doc)
  put('data/chroniq.json.bak', doc)
  put('data/snapshots/chroniq-2026-11-14.json', doc)
  put('data/snapshots/chroniq-before-demo-1.json', doc)
  put('data/feeds/a.json', '{}')
  put('Local State', 'key')
  put('chatgpt.json', 'sealed')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('opens what the app had under its old name, and leaves the old folder alone', () => {
  bringOldData(from, to)
  const { doc, warning } = new Store(to).load(TODAY)
  expect(doc.settings.accent).toBe('#112233')
  expect(warning).toBeUndefined()
  expect(readFileSync(join(to, 'chatgpt.json'), 'utf8')).toBe('sealed')
  expect(readFileSync(join(to, 'Local State'), 'utf8')).toBe('key')
  expect(readdirSync(join(to, 'data', 'snapshots'))).toEqual(expect.arrayContaining(['2026-11-14.json', 'before-demo-1.json']))
  expect(readdirSync(join(from, 'data')).sort()).toEqual(['chroniq.json', 'chroniq.json.bak', 'feeds', 'snapshots'])
})

it('never writes over data the app already has', () => {
  mkdirSync(join(to, 'data'), { recursive: true })
  bringOldData(from, to)
  expect(readdirSync(join(to, 'data'))).toEqual([])
  expect(existsSync(join(to, 'chatgpt.json'))).toBe(false)
})

it('starts over after a copy that was cut short, and does nothing without old data', () => {
  mkdirSync(join(to, 'data.part'), { recursive: true })
  writeFileSync(join(to, 'data.part', 'half'), '')
  bringOldData(from, to)
  expect(readdirSync(join(to, 'data')).sort()).toEqual(['calendar.json', 'calendar.json.bak', 'feeds', 'snapshots'])
  bringOldData(join(root, 'none'), join(root, 'Other'))
  expect(existsSync(join(root, 'Other'))).toBe(false)
})
