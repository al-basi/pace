import { EventEmitter } from 'node:events'
import type { AppUpdater } from 'electron-updater'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdateView } from '../src/core/update'
import { startUpdates } from '../src/main/updates'

class FakeUpdater extends EventEmitter {
  requestHeaders: Record<string, string> | null = null
  looked = 0
  installed = 0
  found: () => void = () => this.emit('update-not-available', {})
  async checkForUpdates(): Promise<void> {
    this.looked++
    this.emit('checking-for-update')
    this.found()
  }
  quitAndInstall() {
    this.installed++
  }
}

async function start(automatic = true) {
  const updater = new FakeUpdater()
  const seen: UpdateView[] = []
  const setting = { automatic }
  const updates = await startUpdates({ load: async () => updater as unknown as AppUpdater, automatic: () => setting.automatic, changed: (v) => seen.push(v) })
  return { updater, updates, seen, setting }
}

describe('updating the app', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('looks a little after the start and every six hours, unless that is switched off', async () => {
    const { updater, setting } = await start()
    expect(updater.looked).toBe(0)
    await vi.advanceTimersByTimeAsync(11_000)
    expect(updater.looked).toBe(1)
    await vi.advanceTimersByTimeAsync(6 * 3600_000)
    expect(updater.looked).toBe(2)
    setting.automatic = false
    await vi.advanceTimersByTimeAsync(24 * 3600_000)
    expect(updater.looked).toBe(2)
  })

  it('goes from found to downloaded, and only then can be installed', async () => {
    const { updater, updates, seen } = await start()
    updater.found = () => updater.emit('update-available', { version: '0.2.0' })
    await updates.check()
    updates.install()
    expect(updater.installed).toBe(0)
    updater.emit('download-progress', { percent: 41.7 })
    updater.emit('download-progress', { percent: 41.9 })
    updater.emit('update-downloaded', { version: '0.2.0' })
    expect(seen.map((v) => v.state)).toEqual(['checking', 'downloading', 'downloading', 'ready'])
    updates.install()
    expect(updater.installed).toBe(1)
  })

  it('keeps offering a downloaded version', async () => {
    const { updater, updates } = await start()
    updater.emit('update-downloaded', { version: '0.2.0' })
    updater.emit('error', new Error('offline'))
    await updates.check()
    expect(updates.view()).toEqual({ state: 'ready', version: '0.2.0' })
    expect(updater.looked).toBe(0)
  })

  it('takes a failure quietly and can look again', async () => {
    const { updater, updates } = await start()
    updater.checkForUpdates = async () => Promise.reject(new Error('404'))
    await updates.check()
    expect(updates.view()).toEqual({ state: 'failed' })
    delete (updater as Partial<FakeUpdater>).checkForUpdates
    await updates.check()
    expect(updates.view()).toEqual({ state: 'current' })
  })

  it('sends the same id for everyone', async () => {
    const { updater } = await start()
    expect(updater.requestHeaders).toEqual({ 'x-user-staging-id': '00000000-0000-0000-0000-000000000000' })
  })

  it('does nothing in a copy that cannot update itself', async () => {
    const updates = await startUpdates({ load: async () => null, automatic: () => true, changed: () => {} })
    await updates.check()
    expect(updates.view()).toEqual({ state: 'unsupported' })
  })
})
