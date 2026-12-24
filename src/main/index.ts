import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeTheme, Notification, safeStorage, shell } from 'electron'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import defaultInstruction from '../../resources/planning-instruction.md?raw'
import { keepGuards, makeBackup, readBackup } from '../core/backup'
import { withLectures, worthAsking } from '../core/canvas-courses'
import { applyCanvas, newsSince, newsText, type CanvasLogin, type CanvasSnapshot } from '../core/canvas'
import type { ChatGptCommand } from '../core/chatgpt'
import { currentConversation } from '../core/conversations'
import { demoData } from '../core/demo'
import { writeIcs } from '../core/ical'
import { reduce, undoLabel, type Action } from '../core/reducer'
import { remember, travel, type UndoEntry } from '../core/undo'
import { defaultRule, hasWord, suggestSubjects } from '../core/subjects'
import { allCopies } from '../core/occurrences'
import { giveBack, sameIn, takeOver } from '../core/take-over'
import { MIN, WEEKDAYS, dayKey, toLocalIso, weekdayOf } from '../core/time'
import { SCHOOLS, codesOf, linksOf, readCodes, unchosen } from '../core/timetable'
import { runTool } from '../core/tools'
import type { Calendar, Doc, Feeds, Subject } from '../core/types'
import type { UpdateView } from '../core/update'
import { newId, pickColor } from '../core/util'
import { openConnection, type CanvasConnection } from './canvas/connection'
import type { fakeCanvas } from './canvas/fake'
import { logIn } from './canvas/login'
import { PROVIDERS, detectProviders, type BridgeCommand, type ChatImage } from './chat'
import { ChatProblem, openAccount, type ChatGptAccount, type Vault } from './chatgpt/account'
import type { fakeOpenAi } from './chatgpt/fake'
import { chatGptProvider } from './chatgpt/provider'
import { listModels, type ApiDeps } from './chatgpt/responses'
import { iconFile, startBackground } from './background'
import { startCapture } from './capture'
import { fakeTimetable } from './fake-timetable'
import { fetchLink, fetchNames, fetchSchool, normalizeUrl, readFeed } from './feeds'
import { startToolServer } from './mcpServer'
import { runScreenshots } from './screenshots'
import { bringOldData } from './old-data'
import { runSelfTest } from './selftest'
import type { fakeSystemKeys } from './selftest/system-keys'
import { ownPictures } from './own-pictures'
import { Store } from './store'
import { startUpdates, type Updates } from './updates'

// Started from a terminal that has since been closed, there is nobody to write to. That is no
// reason to stop, or to show the student an error box.
for (const out of [process.stdout, process.stderr]) out.on('error', () => {})

app.setName('Pace')
// Windows shows notifications only for an app it can name: the installed one by its id, a development build by its file.
if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? 'app.pace.calendar' : process.execPath)
// Native date and time fields follow this locale: 24-hour clock, day before month.
app.commandLine.appendSwitch('lang', 'en-GB')
const selfTestMode = process.argv.includes('--selftest')
// Both modes run off-screen against demo data in a throwaway folder.
const screenshotMode = process.argv.includes('--screenshots') || selfTestMode
// A test that crashes ends there. It never leaves an error box on the screen of whoever runs it.
if (screenshotMode)
  process.on('uncaughtException', (err) => {
    console.error('CRASH', err)
    app.exit(1)
  })
if (process.env.PACE_DATA_DIR) app.setPath('userData', process.env.PACE_DATA_DIR)
else if (!screenshotMode) bringOldData(join(app.getPath('appData'), 'Chroniq'), app.getPath('userData'))
else {
  // A process id is not enough: Windows gives them out again, and the run would find what an earlier one left behind.
  const temp = app.getPath('temp')
  for (const name of readdirSync(temp)) {
    const old = join(temp, name)
    try {
      if (name.startsWith('pace-test-') && Date.now() - statSync(old).mtimeMs > 60 * MIN) rmSync(old, { recursive: true, force: true })
    } catch {
      /* still in use: the next run takes it */
    }
  }
  app.setPath('userData', mkdtempSync(join(temp, 'pace-test-')))
}

if (!app.requestSingleInstanceLock()) app.quit()

let win: BrowserWindow | null = null
let background: ReturnType<typeof startBackground> | null = null
let capture: ReturnType<typeof startCapture> | null = null
let store: Store
let doc: Doc
let feeds: Feeds = {}
let startupWarning: string | undefined
let updates: Updates | null = null
/** What the self-test pretends the updater found. */
let shownUpdate: UpdateView | null = null
let firstRun = false
/** What the school's Canvas said last. Its hand-ins are in `doc`, and are put back in after anything that could change them. */
let canvasSnapshot: CanvasSnapshot | null = null

/** How old the news from Canvas may get, and how old once someone looks at it. */
const CANVAS_MINUTES = 15
const CANVAS_LOOK_MINUTES = 5

const today = () => dayKey(Date.now(), doc?.settings.timezone ?? 'Europe/Oslo')

// ---- State, undo and broadcasting -------------------------------------------------

const undoStack: UndoEntry[] = []
const redoStack: UndoEntry[] = []

function undoState() {
  return { undo: undoStack[undoStack.length - 1]?.label ?? null, redo: redoStack[redoStack.length - 1]?.label ?? null }
}

function broadcast(extra: Record<string, unknown> = {}): void {
  win?.webContents.send('state', { doc, ...undoState(), ...extra })
}

function broadcastFeeds(): void {
  win?.webContents.send('feeds', feeds)
}

/** `internal` marks bookkeeping changes (fetch status and the like) that the user should not be able to undo. */
function dispatch(action: Action, internal = false): void {
  if (action.type === 'calendar/remove') action = { ...action, back: giveBack(doc, feeds, action.id, Date.now()) }
  if (action.type === 'done/set' || action.type === 'todo/done') {
    // A session ticks its lectures, in every calendar that has them.
    const what = action
    const id = what.type === 'done/set' ? what.key.slice(2) : doc.todos.find((x) => x.id === what.id)?.eventId
    const lectures = doc.events.find((e) => e.id === id)?.linkedLectureKeys
    if (lectures) action = { ...action, also: allCopies(doc, feeds, lectures, Date.now()) }
  }
  const before = doc
  const next = reduce(doc, action)
  if (next === before) return
  doc = next.subjects !== before.subjects || next.canvas !== before.canvas ? applyCanvas(next, canvasSnapshot) : next
  const label = internal ? null : undoLabel(action)
  if (label) {
    remember(undoStack, { label, before, after: next, action })
    redoStack.length = 0
  }
  if (action.type === 'settings/update') applySettings()
  followClasses(before)
  // Announcements were not asked for while the course was hidden.
  if (action.type === 'canvas/show' && action.on) void canvas.refresh()
  store.save(doc)
  // A tick stays where it was made and the words on an open sheet are read as they are
  // written, so neither has anything to tell. Both can still be undone.
  const quiet = action.type === 'note/tick' || action.type === 'habit/day' || (action.type === 'note/update' && !!action.sitting)
  broadcast({ changed: quiet ? null : label })
}

/** Settings that live outside the window. */
function applySettings(): void {
  nativeTheme.themeSource = doc.settings.theme
  background?.apply()
  capture?.apply()
}

/** Undo and redo end here. */
function go(next: Doc): void {
  const before = doc
  const { shown } = doc.canvas
  doc = applyCanvas(next, canvasSnapshot)
  followClasses(before)
  if (doc.canvas.shown !== shown) void canvas.refresh()
}

function undo(): void {
  const entry = undoStack.pop()
  if (!entry) return
  go(travel(doc, entry.after, entry.before))
  redoStack.push(entry)
  store.save(doc)
  broadcast({ toast: `Undone: ${entry.label.toLowerCase()}` })
}

function redo(): void {
  const entry = redoStack.pop()
  if (!entry) return
  go(travel(doc, entry.before, entry.after))
  undoStack.push(entry)
  store.save(doc)
  broadcast({ toast: `Redone: ${entry.label.toLowerCase()}` })
}

// ---- Subscribed calendars ------------------------------------------------------------

const refreshing = new Set<string>()

/** The tests never reach a school. */
const ask: typeof fetch = screenshotMode || process.env.PACE_STAND_IN ? fakeTimetable : fetch

const linksNow = (cal: Calendar, d = doc) => linksOf(cal, codesOf(d.subjects), today())

/** A school's timetable has what the classes are, so it is asked again when those change. */
function followClasses(before: Doc): void {
  if (before.subjects === doc.subjects) return
  for (const cal of doc.calendars) if (cal.school && linksNow(cal, before).join() !== linksNow(cal).join()) void refreshFeed(cal)
}

async function refreshFeed(cal: Calendar): Promise<void> {
  // One already under way asks again by itself when the classes have changed since.
  if (refreshing.has(cal.id)) return
  const links = linksNow(cal)
  const last = feeds[cal.id]
  refreshing.add(cal.id)
  try {
    const feed = await (cal.school ? fetchSchool(cal.school, doc.subjects, today(), Date.now(), last, ask) : fetchLink(cal.url!, Date.now(), last, ask))
    const now = doc.calendars.find((c) => c.id === cal.id)
    // Removed while it was asked.
    if (!now) return
    feeds = { ...feeds, [cal.id]: feed }
    store.saveFeed(cal.id, feed)
    broadcastFeeds()
    dispatch({ type: 'calendar/update', id: cal.id, patch: { lastFetched: feed.fetchedAt, lastError: undefined } }, true)
    if (cal.school) nameClasses(cal.school)
    // A class that came along by itself has groups nobody was asked about.
    const asked = last ? unchosen(now, last) : []
    const groups = unchosen(now, feed).filter((c) => !asked.includes(c))
    if (groups.length) broadcast({ toast: `${groups.join(', ')} ${groups.length > 1 ? 'have' : 'has'} groups. Choose yours beside the calendar.` })
  } catch (err) {
    // The last good copy stays in place; only the error note changes.
    dispatch({ type: 'calendar/update', id: cal.id, patch: { lastError: (err as Error).message } }, true)
  } finally {
    refreshing.delete(cal.id)
  }
  const still = doc.calendars.find((c) => c.id === cal.id)
  if (still?.school && linksNow(still).join() !== links.join()) await refreshFeed(still)
}

/** What the school answered, also when it does not know the code. */
const schoolNames = new Map<string, string>()
let naming = Promise.resolve()

/** Gives the classes without a name the one the school has. One at a time: the list is long. */
function nameClasses(school: string): void {
  const nameless = () => doc.subjects.flatMap((s) => (!s.archived && !s.name.trim() ? [{ id: s.id, code: readCodes(s.code)[0] ?? '' }] : []))
  naming = naming.then(async () => {
    const codes = [...new Set(nameless().map((s) => s.code))].filter((c) => c && !schoolNames.has(`${school} ${c}`))
    // Nobody waits for it, and the next update asks again.
    const found = codes.length ? await fetchNames(school, codes, today(), ask).catch(() => null) : null
    if (found) for (const c of codes) schoolNames.set(`${school} ${c}`, found.get(c) ?? '')
    for (const { id, code } of nameless()) {
      const name = schoolNames.get(`${school} ${code}`)
      if (name) dispatch({ type: 'subject/update', id, patch: { name } }, true)
    }
  })
}

function refreshDue(force = false, id?: string): Promise<void[]> {
  const now = Date.now()
  // A copy that something stands in for is a backup, asked again once it is shown.
  const rests = (c: Calendar) => !c.visible && doc.calendars.some((x) => x.id === c.replacedBy)
  const due = doc.calendars.filter((c) => c.kind === 'subscribed' && (c.url || c.school) && !(rests(c) && !id) && (id ? c.id === id : force || now - (c.lastFetched ?? 0) > doc.settings.refreshMinutes * MIN))
  return Promise.all(due.map(refreshFeed))
}

function addSubscribed(name: string, color: string | undefined, feed: Feeds[string], url?: string) {
  const once = sameIn(doc, feeds, feed, Date.now()).map((c) => c.name)
  const cal: Calendar = {
    id: newId(),
    name: name.trim() || feed.name || 'Subscribed calendar',
    color: color ?? pickColor(doc.calendars.map((c) => c.color)),
    visible: true,
    kind: 'subscribed',
    lastFetched: feed.fetchedAt,
    ...(url ? { url } : {})
  }
  feeds = { ...feeds, [cal.id]: feed }
  store.saveFeed(cal.id, feed)
  broadcastFeeds()
  dispatch({ type: 'calendar/add', calendar: cal })
  const suggestions = suggestSubjects(feed.events.map((e) => ({ title: e.summary, description: e.description, repeats: !!e.rrule })), doc.subjects)
  return { ok: true as const, calendarId: cal.id, events: feed.events.length, suggestions, once }
}

async function addSchool(input: { school: string; codes: string; color?: string }) {
  const school = SCHOOLS.find((s) => s.id === input.school)
  if (!school) throw new Error('Choose your school first.')
  if (doc.calendars.some((c) => c.school === school.id)) throw new Error('You already have this timetable. Add a class, and it comes along.')
  const mine = codesOf(doc.subjects)
  const codes = [...new Set([...mine, ...readCodes(input.codes)])]
  if (!codes.length) throw new Error('Write the code of at least one class, like MATH2100.')
  const cal: Calendar = { id: newId(), name: school.name, color: input.color ?? pickColor(doc.calendars.map((c) => c.color)), visible: true, kind: 'subscribed', school: school.id }
  const asked = codes.map((code): Subject => ({ id: code, code, name: '', color: '', deadlines: [], rule: defaultRule(code) }))
  const feed = await fetchSchool(school.id, asked, today(), Date.now(), undefined, ask)
  const has = (code: string) => feed.events.some((e) => hasWord(e.summary, code))
  const missing = codes.filter((c) => !has(c))
  if (missing.length === codes.length) throw new Error(`${school.name} has no timetable for ${missing.join(', ')} yet. Check the code, or try again later.`)
  for (const code of codes.filter((c) => !mine.includes(c) && has(c)))
    dispatch({ type: 'subject/add', subject: { id: newId(), code, name: '', color: pickColor(doc.subjects.map((s) => s.color)), deadlines: [], rule: defaultRule(code) } })
  const instead = takeOver(doc, feeds, feed, Date.now())
  feeds = { ...feeds, [cal.id]: feed }
  store.saveFeed(cal.id, feed)
  broadcastFeeds()
  const named = (ids: string[]) => doc.calendars.filter((c) => ids.includes(c.id)).map((c) => c.name)
  const [hid, once] = [named(instead.calendars), named(instead.partly)]
  dispatch({ type: 'calendar/add', calendar: { ...cal, lastFetched: feed.fetchedAt }, ...(hid.length || once.length ? { instead } : {}) })
  nameClasses(school.id)
  return { ok: true as const, calendarId: cal.id, events: feed.events.length, missing: missing.filter((c) => mine.includes(c)), unknown: missing.filter((c) => !mine.includes(c)), hid, once }
}

// ---- Canvas: the school's hand-ins, announcements and grades --------------------------

let canvas: CanvasConnection
/** Set only under --selftest and --screenshots, which must never reach a school. */
let fakeSchool: ReturnType<typeof fakeCanvas> | null = null

// Without a key store the files are protected by their owner-only permissions alone.
const vault: Vault = {
  seal: async (text) => ((await safeStorage.isAsyncEncryptionAvailable()) ? `sealed:${(await safeStorage.encryptStringAsync(text)).toString('base64')}` : `plain:${text}`),
  open: async (sealed) => (sealed.startsWith('plain:') ? sealed.slice(6) : (await safeStorage.decryptStringAsync(Buffer.from(sealed.slice(7), 'base64'))).result)
}

async function openCanvas(): Promise<void> {
  canvas = await openConnection({
    file: join(app.getPath('userData'), 'canvas.json'),
    fetch: fakeSchool?.fetch ?? ((url, init) => fetch(url, init)),
    sleep: (ms) => new Promise((r) => setTimeout(r, fakeSchool ? 0 : ms)),
    vault,
    logIn: (origin, works, signal) => logIn(origin, works, signal, !fakeSchool),
    now: () => Date.now() + (fakeSchool?.later ?? 0),
    timezone: () => doc.settings.timezone,
    withLectures: (courses, now) => withLectures(courses, doc, feeds, now),
    worthAsking: (snapshot) => worthAsking(snapshot, doc),
    snapshot: store.loadCanvas(),
    onChange: (view) => win?.webContents.send('canvas', view),
    onSnapshot: (snapshot, before) => {
      canvasSnapshot = snapshot
      store.saveCanvas(snapshot)
      const next = applyCanvas(doc, snapshot)
      if (next !== doc) {
        doc = next
        store.save(doc)
        broadcast()
      }
      const text = snapshot && before && newsText(newsSince(before, snapshot, doc), snapshot.courses, doc, Date.now(), doc.settings.timezone)
      if (text) tellNews(text)
    },
    onNewSchool: () => dispatch({ type: 'canvas/newSchool' }, true)
  })
  canvasSnapshot = canvas.view().snapshot
}

function tellNews(text: string): void {
  win?.webContents.send('notify', { kind: 'canvas', text })
  if (fakeSchool) return void fakeSchool.notices.push(text)
  if (!win || win.isFocused() || !Notification.isSupported()) return
  const notice = new Notification({ title: 'Canvas', body: text })
  notice.on('click', () => {
    dispatch({ type: 'ui/update', patch: { screen: 'canvas' } })
    if (win?.isMinimized()) win.restore()
    win?.show()
    win?.focus()
  })
  notice.show()
}

function disconnectCanvas(handIns: 'keep' | 'remove'): void {
  canvas.disconnect()
  if (handIns === 'remove') dispatch({ type: 'canvas/clear' })
}

// ---- Assistant: tools, bridge, chat ---------------------------------------------------

function bridgeCommand(): BridgeCommand {
  const script = join(__dirname, 'mcp-bridge.js').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')
  return { command: process.execPath, args: [script, '--data-dir', app.getPath('userData')], env: { ELECTRON_RUN_AS_NODE: '1' } }
}

interface ActiveChat {
  messageId: string
  provider: string
  cancel(): void
  question?: string
}
let activeChat: ActiveChat | null = null

function handleTool(tool: string, args: unknown, source: string): unknown {
  const fromChat = source.startsWith('chat:') && activeChat
  if (fromChat) {
    const msg = doc.conversations.flatMap((c) => c.messages).find((m) => m.id === activeChat!.messageId)
    dispatch({ type: 'chat/patch', id: activeChat!.messageId, patch: { tools: [...(msg?.tools ?? []), tool] } })
  }
  return runTool(tool, args, {
    doc,
    feeds,
    canvas: canvasSnapshot,
    now: Date.now(),
    source,
    addProposal: (p) => {
      dispatch({ type: 'proposal/add', proposal: p })
      if (fromChat) {
        dispatch({ type: 'chat/patch', id: activeChat!.messageId, patch: { proposalId: p.id } })
        if (doc.settings.reviewChanges) return 'pending'
        dispatch({ type: 'proposal/resolve', proposalId: p.id, accept: p.changes.map((c) => c.id), reject: [], at: Date.now() })
        return 'accepted'
      }
      win?.webContents.send('notify', { kind: 'proposal', proposalId: p.id })
      if (win && !win.isFocused()) win.flashFrame(true)
      return 'pending'
    },
    ask: fromChat ? (q) => void (activeChat!.question = q) : undefined
  })
}

// ---- ChatGPT: the user's own plan -----------------------------------------------------

let chatGpt: ChatGptAccount
let chatGptApi: Pick<ApiDeps, 'fetch' | 'sleep'>
/** Set only under --selftest and --screenshots, which must never reach OpenAI. */
let fake: ReturnType<typeof fakeOpenAi> | null = null

async function openChatGpt(): Promise<void> {
  chatGptApi = { fetch: fake?.fetch ?? ((url, init) => fetch(url, init)), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }
  chatGpt = await openAccount({
    file: join(app.getPath('userData'), 'chatgpt.json'),
    fetch: chatGptApi.fetch,
    vault,
    openBrowser: fake?.openBrowser ?? ((url) => shell.openExternal(url)),
    listModels: (access) => listModels({ ...chatGptApi, access }),
    now: () => Date.now(),
    onChange: (view) => win?.webContents.send('chatgpt', view),
    onSwitch: () => activeChat?.provider === 'chatgpt' && activeChat.cancel()
  })
}

async function runChatGpt(command: ChatGptCommand): Promise<void> {
  await chatGpt.run(command)
  if (command.type === 'signIn' && !chatGpt.view().busy) win?.focus()
}

function chatPrompt(text: string): string {
  const tz = doc.settings.timezone
  const now = Date.now()
  const subjects = doc.subjects.filter((s) => !s.archived).map((s) => `${s.code} (${s.name}${s.alias ? `, which the student calls "${s.alias}": always write that instead` : ''}${s.examAt ? `, exam ${toLocalIso(s.examAt, tz).slice(0, 16)}` : ''})`)
  const history = (currentConversation(doc)?.messages ?? [])
    .filter((m) => !m.pending && !m.error && m.text.trim())
    .slice(-12)
    .map((m) => `${m.role === 'user' ? 'Student' : 'Assistant'}: ${m.text.trim()}`)
  const pending = doc.proposals.filter((p) => p.status === 'pending').length
  return [
    '<context>',
    `Now: ${WEEKDAYS[weekdayOf(dayKey(now, tz))]} ${toLocalIso(now, tz).slice(0, 16)} (${tz}). Weeks start on ${doc.settings.weekStart === 0 ? 'Sunday' : 'Monday'}.`,
    `The student is looking at: ${doc.ui.view} view, ${doc.ui.date}.`,
    `Subjects: ${subjects.join('; ') || 'none set up yet'}.`,
    `Local (editable) calendars: ${doc.calendars.filter((c) => c.kind === 'local').map((c) => c.name).join(', ') || 'none'}.`,
    `Proposals waiting for the student's decision: ${pending}.`,
    '</context>',
    ...(history.length ? ['', '<conversation_so_far>', ...history, '</conversation_so_far>'] : []),
    '',
    `Student: ${text}`
  ].join('\n')
}

interface IncomingImage {
  name: string
  dataUrl: string
}

/** Pictures arrive from the window as data URLs; anything that is not a reasonably sized image is dropped. */
function readImages(list: IncomingImage[] | undefined): ChatImage[] {
  const out: ChatImage[] = []
  for (const img of (Array.isArray(list) ? list : []).slice(0, 4)) {
    const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(img?.dataUrl ?? '')
    if (m && m[2].length < 7_000_000) out.push({ name: String(img.name || 'image').slice(0, 80), mime: m[1], base64: m[2] })
  }
  return out
}

async function sendChat(text: string, incoming?: IncomingImage[]): Promise<void> {
  const images = readImages(incoming)
  if (activeChat || (!text.trim() && !images.length)) return
  const provider = PROVIDERS.find((p) => p.id === doc.settings.chatProvider) ?? chatGptProvider(chatGpt, chatGptApi)
  const prompt = chatPrompt(text.trim() || 'See the attached picture.')
  const conversationId = currentConversation(doc)?.id ?? newId()
  dispatch({ type: 'chat/add', conversationId, message: { id: newId(), role: 'user', text: text.trim(), at: Date.now(), ...(images.length ? { images: images.map((i) => i.name) } : {}) } })
  const id = newId()
  dispatch({ type: 'chat/add', conversationId, message: { id, role: 'assistant', text: '', at: Date.now(), provider: provider.id, pending: true } })

  let streamed = ''
  let timer: NodeJS.Timeout | null = null
  const flush = () => {
    timer = null
    dispatch({ type: 'chat/patch', id, patch: { text: streamed } })
  }
  const run = provider.run({
    system: doc.instruction ?? defaultInstruction,
    prompt,
    bridge: bridgeCommand(),
    model: doc.settings.chatModels[provider.id] || undefined,
    effort: doc.settings.chatEfforts[provider.id] || undefined,
    images,
    callTool: (name, args) => handleTool(name, args, `chat:${provider.id}`),
    onText: (delta) => {
      streamed += delta
      timer ??= setTimeout(flush, 60)
    },
    onTool: () => undefined // tool use is recorded when the call reaches handleTool
  })
  let cancelled = false
  activeChat = {
    messageId: id,
    provider: provider.id,
    cancel: () => {
      cancelled = true
      run.cancel()
    }
  }
  try {
    const answer = await run.done
    if (timer) clearTimeout(timer)
    const said = answer || streamed.trim()
    const { question } = activeChat
    const final = [said, question && !said.includes(question) ? question : ''].filter(Boolean).join('\n\n') || (cancelled ? 'Stopped.' : 'No answer came back. Try again.')
    dispatch({ type: 'chat/patch', id, patch: { text: final, pending: false } })
  } catch (err) {
    if (timer) clearTimeout(timer)
    const { problem } = err instanceof ChatProblem ? err : { problem: undefined }
    dispatch({ type: 'chat/patch', id, patch: cancelled ? { text: streamed.trim() || 'Stopped.', pending: false } : { text: [streamed.trim(), (err as Error).message].filter(Boolean).join('\n\n'), pending: false, error: true, action: problem?.action } })
    if (problem?.code === 'modelRejected') void chatGpt.run({ type: 'reloadModels' })
  } finally {
    activeChat = null
  }
}

function connectInfo() {
  const b = bridgeCommand()
  const q = (s: string) => `"${s}"`
  const toml = (s: string) => `'${s}'`
  const desktopPath =
    process.platform === 'win32'
      ? join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json')
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
        : join(homedir(), '.config', 'Claude', 'claude_desktop_config.json')
  return {
    bridge: b,
    claudeDesktopJson: JSON.stringify({ mcpServers: { pace: { command: b.command, args: b.args, env: b.env } } }, null, 2),
    claudeDesktopPath: desktopPath,
    claudeCode: `claude mcp add pace --scope user --env ELECTRON_RUN_AS_NODE=1 -- ${q(b.command)} ${b.args.map(q).join(' ')}`,
    codexToml: `[mcp_servers.pace]\ncommand = ${toml(b.command)}\nargs = [${b.args.map(toml).join(', ')}]\nenv = { ELECTRON_RUN_AS_NODE = '1' }`
  }
}

function writeClaudeDesktopConfig(): { ok: boolean; path: string; error?: string } {
  const info = connectInfo()
  const path = info.claudeDesktopPath
  try {
    let config: Record<string, unknown> = {}
    if (existsSync(path)) {
      const text = readFileSync(path, 'utf8')
      if (text.trim()) {
        try {
          config = JSON.parse(text)
        } catch {
          return { ok: false, path, error: 'The existing Claude Desktop config is not valid JSON, so Pace left it alone. Paste the snippet in by hand.' }
        }
        copyFileSync(path, path + '.before-pace.bak')
      }
    } else mkdirSync(dirname(path), { recursive: true })
    const servers = (config.mcpServers && typeof config.mcpServers === 'object' ? config.mcpServers : {}) as Record<string, unknown>
    // The app's first name. That entry would start a program that is gone.
    delete servers.chroniq
    servers.pace = { command: info.bridge.command, args: info.bridge.args, env: info.bridge.env }
    config.mcpServers = servers
    writeFileSync(path, JSON.stringify(config, null, 2), 'utf8')
    return { ok: true, path }
  } catch (err) {
    return { ok: false, path, error: (err as Error).message }
  }
}

// ---- IPC --------------------------------------------------------------------------------

function registerIpc(): void {
  ipcMain.handle('state:get', () => ({
    doc,
    feeds,
    ...undoState(),
    info: { version: app.getVersion(), platform: process.platform, dataDir: store.dataDir, warning: startupWarning, firstRun, screenshotMode }
  }))
  ipcMain.on('dispatch', (_e, action: Action) => dispatch(action))
  ipcMain.on('undo', undo)
  ipcMain.on('redo', redo)

  ipcMain.handle('feed:add', async (_e, input: { url: string; name: string; color?: string }) => {
    try {
      const url = normalizeUrl(input.url)
      if (doc.calendars.some((c) => c.url === url)) return { ok: false, error: 'You already subscribe to this calendar.' }
      return addSubscribed(input.name, input.color, await fetchLink(url, Date.now(), undefined, ask), url)
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  ipcMain.handle('feed:addSchool', async (_e, input: { school: string; codes: string; color?: string }) => {
    try {
      return await addSchool(input)
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  ipcMain.handle('feed:addFile', async (_e, input: { name: string; color?: string }) => {
    const res = await dialog.showOpenDialog(win!, { title: 'Import calendar file', filters: [{ name: 'Calendar files', extensions: ['ics', 'ical', 'ifb', 'txt'] }], properties: ['openFile'] })
    if (res.canceled || !res.filePaths[0]) return { ok: false, cancelled: true }
    try {
      return addSubscribed(input.name, input.color, readFeed(readFileSync(res.filePaths[0], 'utf8'), Date.now()))
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  ipcMain.handle('feed:refresh', async (_e, id?: string) => {
    await refreshDue(true, id)
  })

  ipcMain.handle('backup:export', async () => {
    const res = await dialog.showSaveDialog(win!, { title: 'Export backup', defaultPath: `pace-backup-${today()}.json`, filters: [{ name: 'Pace backup', extensions: ['json'] }] })
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true }
    try {
      writeFileSync(res.filePath, JSON.stringify(makeBackup(doc, feeds, Date.now()), null, 1), 'utf8')
      return { ok: true, path: res.filePath }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  ipcMain.handle('backup:import', async () => {
    const res = await dialog.showOpenDialog(win!, { title: 'Restore backup', filters: [{ name: 'Pace backup', extensions: ['json'] }], properties: ['openFile'] })
    if (res.canceled || !res.filePaths[0]) return { ok: false, cancelled: true }
    try {
      // Validate everything first; the current data is only replaced by a backup that reads cleanly.
      const restored = readBackup(readFileSync(res.filePaths[0], 'utf8'), today())
      store.snapshot(`before-restore-${Date.now()}`, makeBackup(doc, feeds, Date.now()))
      // A daily snapshot holds only the document; the calendars it names may still be here.
      const kept = Object.fromEntries(restored.doc.calendars.flatMap((c) => (feeds[c.id] ? [[c.id, feeds[c.id]]] : [])))
      replaceAll(keepGuards(restored.doc, doc), { ...kept, ...restored.feeds })
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  ipcMain.handle('calendar:exportIcs', async (_e, id: string) => {
    const cal = doc.calendars.find((c) => c.id === id)
    if (!cal) return { ok: false, error: 'Calendar not found.' }
    const res = await dialog.showSaveDialog(win!, { title: 'Export calendar', defaultPath: `${cal.name}.ics`, filters: [{ name: 'iCalendar', extensions: ['ics'] }] })
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true }
    writeFileSync(res.filePath, writeIcs(cal.name, doc.events.filter((e) => e.calendarId === id), Date.now()), 'utf8')
    return { ok: true, path: res.filePath }
  })
  ipcMain.handle('demo:load', () => {
    store.snapshot(`before-demo-${Date.now()}`, makeBackup(doc, feeds, Date.now()))
    const demo = demoData(Date.now(), doc.settings.timezone)
    replaceAll({ ...demo.doc, settings: { ...doc.settings }, ui: { ...doc.ui, date: today() } }, demo.feeds)
    return { ok: true }
  })

  ipcMain.handle('chatgpt:get', () => chatGpt.view())
  ipcMain.on('chatgpt:do', (_e, command: ChatGptCommand) => void runChatGpt(command))
  ipcMain.handle('canvas:get', () => canvas.view())
  ipcMain.handle('canvas:connect', (_e, login: CanvasLogin) => canvas.connect(login))
  ipcMain.handle('canvas:refresh', () => canvas.refresh())
  ipcMain.on('canvas:shown', () => void canvas.refreshDue(CANVAS_LOOK_MINUTES))
  ipcMain.on('canvas:disconnect', (_e, handIns: 'keep' | 'remove') => disconnectCanvas(handIns))
  const pictures = ownPictures(app.getPath('userData'))
  ipcMain.handle('pictures:list', () => pictures.list())
  ipcMain.handle('pictures:full', (_e, id: string) => pictures.full(id))
  ipcMain.handle('pictures:add', async () => {
    const res = await dialog.showOpenDialog(win!, { title: 'Add backgrounds', filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png'] }], properties: ['openFile', 'multiSelections'] })
    if (res.canceled) return { added: [] }
    const added = res.filePaths.flatMap((path) => pictures.add(path) ?? [])
    return { added, ...(added.length < res.filePaths.length ? { error: 'Not every picture could be read. Use JPG or PNG.' } : {}) }
  })
  // The recycle bin, because this may be the only copy.
  ipcMain.handle('pictures:remove', (_e, id: string) => pictures.remove(id, async (path) => (screenshotMode ? rmSync(path) : shell.trashItem(path))))
  ipcMain.handle('update:get', () => shownUpdate ?? updates?.view() ?? { state: 'idle' })
  ipcMain.handle('update:check', () => updates?.check())
  ipcMain.on('update:install', () => {
    store.flush()
    updates?.install()
  })
  ipcMain.handle('chat:providers', () => detectProviders())
  ipcMain.on('chat:send', (_e, text: string, images?: IncomingImage[]) => void sendChat(text, images))
  ipcMain.handle('chat:pickImages', async () => {
    const res = await dialog.showOpenDialog(win!, { title: 'Attach pictures', filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }], properties: ['openFile', 'multiSelections'] })
    if (res.canceled) return []
    return res.filePaths.slice(0, 4).flatMap((path) => {
      try {
        const ext = path.split('.').pop()!.toLowerCase()
        const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`
        return [{ name: path.split(/[\\/]/).pop()!, dataUrl: `data:${mime};base64,${readFileSync(path).toString('base64')}` }]
      } catch {
        return []
      }
    })
  })
  ipcMain.on('chat:cancel', () => activeChat?.cancel())
  ipcMain.handle('instruction:default', () => defaultInstruction)
  ipcMain.handle('connect:info', () => connectInfo())
  ipcMain.handle('connect:writeClaudeDesktop', () => writeClaudeDesktopConfig())

  ipcMain.on('window:titlebar', (_e, colors: { symbolColor: string }) => {
    try {
      if (process.platform !== 'darwin') win?.setTitleBarOverlay({ color: '#00000000', symbolColor: colors.symbolColor, height: 34 })
    } catch {
      /* overlay not supported on this platform */
    }
  })
  ipcMain.on('open:external', (_e, url: string) => {
    if (!/^https?:\/\//i.test(url)) return
    // The self-test presses these buttons too, and no browser should open for it.
    if (fakeSchool) fakeSchool.opened.push(url)
    else void shell.openExternal(url)
  })
  ipcMain.on('open:path', (_e, path: string) => shell.showItemInFolder(path))
}

function replaceAll(nextDoc: Doc, nextFeeds: Feeds): void {
  doc = applyCanvas(nextDoc, canvasSnapshot)
  feeds = nextFeeds
  undoStack.length = 0
  redoStack.length = 0
  for (const [id, feed] of Object.entries(feeds)) store.saveFeed(id, feed)
  applySettings()
  store.save(doc)
  store.flush()
  broadcastFeeds()
  broadcast()
}

// ---- Window and lifecycle -----------------------------------------------------------------

function createWindow(): void {
  win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 940,
    minHeight: 600,
    show: false,
    ...(screenshotMode ? { useContentSize: true } : {}),
    backgroundColor: '#0B0B0C',
    icon: iconFile(),
    titleBarStyle: 'hidden',
    ...(process.platform !== 'darwin' ? { titleBarOverlay: { color: '#00000000', symbolColor: '#FFFFFF', height: 34 } } : { trafficLightPosition: { x: 16, y: 17 } }),
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: screenshotMode }
  })
  // Run from the source code, Windows would show Electron's name and icon in the taskbar.
  if (process.platform === 'win32' && !app.isPackaged) win.setAppDetails({ appId: 'app.pace.dev', appIconPath: iconFile(), relaunchCommand: `"${process.execPath}" "${app.getAppPath()}"`, relaunchDisplayName: 'Pace' })
  win.once('ready-to-show', () => !screenshotMode && win?.show())
  win.on('focus', () => {
    win?.flashFrame(false)
    void canvas.refreshDue(CANVAS_LOOK_MINUTES)
  })
  win.on('closed', () => {
    win = null
    // Left alone, it would keep the app running without a window to see.
    capture?.stop()
  })
  win.on('session-end', () => store.flush())
  // Links never navigate the app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

/** Brings the window to the front. With a day (or 'today'), the calendar opens there. */
function openWindow(day?: string): void {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  if (day) dispatch({ type: 'ui/update', patch: { screen: 'calendar', date: day === 'today' ? today() : day, view: doc.ui.view === 'month' ? 'week' : doc.ui.view } }, true)
}

app.on('second-instance', () => openWindow())

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null)
  store = new Store(app.getPath('userData'))
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const loaded = store.load(dayKey(Date.now(), 'Europe/Oslo'))
  doc = loaded.doc
  feeds = loaded.feeds
  startupWarning = loaded.warning
  firstRun = loaded.firstRun
  // First start outside Norway: use the computer's zone instead of the Oslo default.
  if (firstRun && zone && zone !== doc.settings.timezone && !/^Europe\/(Oslo|Berlin|Stockholm|Copenhagen)$/.test(zone)) doc = { ...doc, settings: { ...doc.settings, timezone: zone } }
  // `--demo` fills a fresh data folder with the demo week (used for trying things out and in tests).
  if (screenshotMode || (firstRun && process.argv.includes('--demo'))) {
    const demo = demoData(Date.now(), doc.settings.timezone)
    doc = demo.doc
    feeds = demo.feeds
    firstRun = false
    for (const [id, feed] of Object.entries(feeds)) store.saveFeed(id, feed)
    store.save(doc)
  }
  nativeTheme.themeSource = doc.settings.theme
  let systemKeys: ReturnType<typeof fakeSystemKeys> | null = null
  if (screenshotMode) {
    fake = (await import('./chatgpt/fake')).fakeOpenAi()
    fakeSchool = (await import('./canvas/fake')).fakeCanvas(Date.now, doc.settings.timezone)
    systemKeys = (await import('./selftest/system-keys')).fakeSystemKeys()
  }
  await Promise.all([openChatGpt(), openCanvas()])
  registerIpc()

  const launch = app.isPackaged ? { command: process.execPath, args: [] } : { command: process.execPath, args: [app.getAppPath()] }
  const toolServer = await startToolServer(app.getPath('userData'), launch, handleTool).catch((err) => {
    console.error('Could not start the tool server:', err)
    return null
  })
  app.on('will-quit', () => {
    activeChat?.cancel()
    toolServer?.close()
    updates?.close()
    store.flush()
  })

  background = startBackground({ open: openWindow, getDoc: () => doc, getFeeds: () => feeds, file: screenshotMode ? null : join(app.getPath('userData'), 'reminded.txt') })
  const announce = (view: UpdateView) => win?.webContents.send('update', view)
  updates = await startUpdates({
    load: async () => {
      // Only the self-test may name another place to look, to try an update against a stand-in.
      const standIn = selfTestMode ? process.env.PACE_UPDATE_FEED : undefined
      if (!app.isPackaged || (screenshotMode && !standIn)) return null
      const { autoUpdater } = (await import('electron-updater')).default
      if (standIn) autoUpdater.setFeedURL({ provider: 'generic', url: standIn })
      return autoUpdater
    },
    automatic: () => doc.settings.autoUpdate,
    changed: announce
  })
  createWindow()
  background.watchWindow(win!)
  background.apply()
  capture = startCapture({ getDoc: () => doc, today, dispatch, keys: systemKeys ?? globalShortcut, offscreen: screenshotMode })
  capture.apply()
  if (selfTestMode) {
    void runSelfTest(win!, { dispatch, getDoc: () => doc, getFeeds: () => feeds, openAi: fake!, school: fakeSchool!, userData: app.getPath('userData'), remindersAt: (now) => background!.look(now), updates, capture, systemKeys: systemKeys!, showUpdate: (view) => announce((shownUpdate = view)) })
      .catch((err) => {
        console.error('SELFTEST FAILED', err)
        return false
      })
      .then((ok) => app.exit(ok ? 0 : 1))
    return
  }
  if (screenshotMode) {
    void runScreenshots(win!, { dispatch, getDoc: () => doc, getFeeds: () => feeds, openAi: fake!, school: fakeSchool! }).finally(() => app.quit())
    return
  }
  const refreshAll = () => {
    void refreshDue()
    void canvas.refreshDue(Math.min(doc.settings.refreshMinutes, CANVAS_MINUTES))
  }
  refreshAll()
  setInterval(refreshAll, MIN)

  // Developer smoke test: PACE_TEST_CHAT="plan my week" sends one chat message
  // through the real provider (PACE_TEST_PROVIDER=chatgpt|claude|codex), prints the outcome as JSON and quits.
  if (process.env.PACE_TEST_CHAT) {
    win!.webContents.once('did-finish-load', async () => {
      if (process.env.PACE_TEST_PROVIDER) dispatch({ type: 'settings/update', patch: { chatProvider: process.env.PACE_TEST_PROVIDER } })
      await sendChat(process.env.PACE_TEST_CHAT!)
      const last = currentConversation(doc)?.messages.at(-1)
      const proposal = doc.proposals.find((p) => p.id === last?.proposalId)
      console.log('CHAT_RESULT ' + JSON.stringify({ provider: last?.provider, error: !!last?.error, tools: last?.tools, text: last?.text, proposedChanges: proposal?.changes.length ?? 0, localEvents: doc.events.length }))
      app.quit()
    })
  }
})

app.on('window-all-closed', () => app.quit())
