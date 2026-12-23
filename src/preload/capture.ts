import { contextBridge, ipcRenderer } from 'electron'

// The small window can write one thing down and close itself.
contextBridge.exposeInMainWorld('capture', {
  onState: (cb: (state: unknown) => void) => {
    ipcRenderer.on('capture', (_e, s) => cb(s))
  },
  save: (thought: unknown) => ipcRenderer.send('capture:save', thought),
  close: () => ipcRenderer.send('capture:close')
})
