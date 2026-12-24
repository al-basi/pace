import { contextBridge, ipcRenderer } from 'electron'

// The renderer gets this narrow API and nothing else: no Node, no file system.
const api = {
  getState: () => ipcRenderer.invoke('state:get'),
  dispatch: (action: unknown) => ipcRenderer.send('dispatch', action),
  undo: () => ipcRenderer.send('undo'),
  redo: () => ipcRenderer.send('redo'),
  onState: (cb: (state: unknown) => void) => {
    ipcRenderer.on('state', (_e, s) => cb(s))
  },
  onFeeds: (cb: (feeds: unknown) => void) => {
    ipcRenderer.on('feeds', (_e, f) => cb(f))
  },
  onNotify: (cb: (n: unknown) => void) => {
    ipcRenderer.on('notify', (_e, n) => cb(n))
  },
  addFeed: (input: unknown) => ipcRenderer.invoke('feed:add', input),
  addSchool: (input: unknown) => ipcRenderer.invoke('feed:addSchool', input),
  addFeedFile: (input: unknown) => ipcRenderer.invoke('feed:addFile', input),
  refreshFeeds: (id?: string) => ipcRenderer.invoke('feed:refresh', id),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  exportIcs: (id: string) => ipcRenderer.invoke('calendar:exportIcs', id),
  loadDemo: () => ipcRenderer.invoke('demo:load'),
  getChatGpt: () => ipcRenderer.invoke('chatgpt:get'),
  chatGpt: (command: unknown) => ipcRenderer.send('chatgpt:do', command),
  onChatGpt: (cb: (view: unknown) => void) => {
    ipcRenderer.on('chatgpt', (_e, v) => cb(v))
  },
  getCanvas: () => ipcRenderer.invoke('canvas:get'),
  connectCanvas: (login: unknown) => ipcRenderer.invoke('canvas:connect', login),
  refreshCanvas: () => ipcRenderer.invoke('canvas:refresh'),
  canvasShown: () => ipcRenderer.send('canvas:shown'),
  disconnectCanvas: (handIns: 'keep' | 'remove') => ipcRenderer.send('canvas:disconnect', handIns),
  onCanvas: (cb: (view: unknown) => void) => {
    ipcRenderer.on('canvas', (_e, v) => cb(v))
  },
  ownPictures: () => ipcRenderer.invoke('pictures:list'),
  ownPicture: (id: string) => ipcRenderer.invoke('pictures:full', id),
  addPictures: () => ipcRenderer.invoke('pictures:add'),
  removePicture: (id: string) => ipcRenderer.invoke('pictures:remove', id),
  getUpdate: () => ipcRenderer.invoke('update:get'),
  checkForUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.send('update:install'),
  onUpdate: (cb: (view: unknown) => void) => {
    ipcRenderer.on('update', (_e, v) => cb(v))
  },
  chatProviders: () => ipcRenderer.invoke('chat:providers'),
  chatSend: (text: string, images?: unknown[]) => ipcRenderer.send('chat:send', text, images),
  pickImages: () => ipcRenderer.invoke('chat:pickImages'),
  chatCancel: () => ipcRenderer.send('chat:cancel'),
  defaultInstruction: () => ipcRenderer.invoke('instruction:default'),
  connectInfo: () => ipcRenderer.invoke('connect:info'),
  writeClaudeDesktop: () => ipcRenderer.invoke('connect:writeClaudeDesktop'),
  captureKeys: (next?: unknown) => ipcRenderer.invoke('capture:keys', next),
  setTitleBar: (colors: { symbolColor: string }) => ipcRenderer.send('window:titlebar', colors),
  openExternal: (url: string) => ipcRenderer.send('open:external', url),
  showInFolder: (path: string) => ipcRenderer.send('open:path', path)
}

contextBridge.exposeInMainWorld('pace', api)
