import { describe, expect, it } from 'vitest'
import { makeBackup, readBackup } from '../src/core/backup'
import { defaultDoc } from '../src/core/defaults'
import { thoughtAction } from '../src/core/notes'
import { reduce, undoLabel } from '../src/core/reducer'
import { DEFAULT_CAPTURE, isShortcut, shortcutOf, shortcutText } from '../src/core/shortcut'
import { travel } from '../src/core/undo'

const today = '2027-01-11'
const press = (keyCode: number, held: string) => shortcutOf({ keyCode, ctrlKey: held.includes('c'), altKey: held.includes('a'), shiftKey: held.includes('s'), metaKey: held.includes('w') })

describe('a shortcut for every program', () => {
  it('is read from the keys that are pressed', () => {
    expect([press(78, 'as'), press(32, 'cs'), press(113, 'ca'), press(49, 'csaw')]).toEqual(['Alt+Shift+N', 'Ctrl+Shift+Space', 'Ctrl+Alt+F2', 'Ctrl+Alt+Shift+Super+1'])
  })
  it('never takes a key that programs need on its own or with one other', () => {
    expect([press(67, 'c'), press(65, 's'), press(115, 'a'), press(78, ''), press(16, 'cs'), press(13, 'cs')]).toEqual([null, null, null, null, null, null])
  })
  it('is only accepted in the form the system takes', () => {
    expect(['Alt+Shift+N', 'Ctrl+Alt+Shift+Super+F24'].every(isShortcut)).toBe(true)
    expect(['', 'N', 'Ctrl+C', 'Shift+Alt+N', 'Ctrl+Ctrl+N', 'Ctrl+Alt+F25', 'Ctrl+Alt+Å', 'Ctrl+Alt+', 7, null].some(isShortcut)).toBe(false)
  })
  it('is shown with the name the key has on the computer', () => {
    expect([shortcutText('Ctrl+Super+N', 'win32'), shortcutText('Ctrl+Super+N', 'darwin')]).toEqual(['Ctrl+Win+N', 'Ctrl+Cmd+N'])
  })
  it('survives a backup, and is off with the suggestion in data without it', () => {
    const doc = defaultDoc(today)
    const read = (capture: unknown) => readBackup(JSON.stringify(makeBackup({ ...doc, settings: { ...doc.settings, capture: capture as never } }, {}, 1)), today).doc.settings.capture
    expect(read({ on: true, keys: 'Ctrl+Shift+Space' })).toEqual({ on: true, keys: 'Ctrl+Shift+Space' })
    for (const old of [undefined, true, { on: true, keys: 'Ctrl+C' }, { on: true }]) expect(read(old)).toEqual(DEFAULT_CAPTURE)
    expect(DEFAULT_CAPTURE.on).toBe(false)
    expect(isShortcut(DEFAULT_CAPTURE.keys)).toBe(true)
  })
  it('saves what was written as one step that can be undone', () => {
    const doc = defaultDoc(today)
    for (const action of [thoughtAction({ kind: 'note', text: 'An idea' }, 'a', 1), thoughtAction({ kind: 'todo', text: 'Buy milk', dueOn: today }, 'b', 1)]) {
      const next = reduce(doc, action)
      expect([...next.notes, ...next.todos]).toHaveLength(doc.notes.length + doc.todos.length + 1)
      expect(undoLabel(action)).toBeTruthy()
      expect(travel(next, next, doc)).toEqual(doc)
    }
  })
})
