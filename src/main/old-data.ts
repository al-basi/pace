// The app was called Chroniq before, and kept its data in a folder of that name.

import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/** `Local State` holds the key that the logins are sealed with, so it must be in place before Electron reads it. */
const FILES = ['Local State', 'chatgpt.json', 'canvas.json', 'background.jpg', 'reminded.txt']

/**
 * Copies what the user had, once. The old folder stays as it is. `data` arrives
 * last and in one step, so a copy that was cut short is simply made again.
 */
export function bringOldData(from: string, to: string): void {
  const data = join(to, 'data')
  if (existsSync(data) || !existsSync(join(from, 'data'))) return
  mkdirSync(to, { recursive: true })
  for (const name of FILES) if (existsSync(join(from, name))) copyFileSync(join(from, name), join(to, name))
  const part = join(to, 'data.part')
  rmSync(part, { recursive: true, force: true })
  cpSync(join(from, 'data'), part, { recursive: true })
  for (const dir of [part, join(part, 'snapshots')]) {
    if (!existsSync(dir)) continue
    for (const name of readdirSync(dir)) {
      const now = name.replace(/^chroniq-/, '').replace(/^chroniq\./, 'calendar.')
      if (now !== name) renameSync(join(dir, name), join(dir, now))
    }
  }
  renameSync(part, data)
}
