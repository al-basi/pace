// MCP server (stdio) that forwards calendar tool calls to the running Semester
// app. It holds no data and writes nothing itself: the app is the only writer,
// which is also why proposals show up live in the window.
//
// Run as:  <Semester executable> mcp-bridge.js [--data-dir <folder>]
// with ELECTRON_RUN_AS_NODE=1, or with plain `node`.

import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { request } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { TOOLS } from '../core/tools'

interface Endpoint {
  port: number
  token: string
  pid: number
  launch?: { command: string; args: string[] }
}

function defaultDataDir(): string {
  if (process.platform === 'win32') return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'Semester')
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'Semester')
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'Semester')
}

const argDir = process.argv.indexOf('--data-dir')
const dataDir = argDir > 0 && process.argv[argDir + 1] ? process.argv[argDir + 1] : (process.env.SEMESTER_DATA_DIR ?? defaultDataDir())
const source = process.env.SEMESTER_SOURCE ?? 'mcp'
const endpointFile = join(dataDir, 'mcp-endpoint.json')

function readEndpoint(): Endpoint | null {
  try {
    return JSON.parse(readFileSync(endpointFile, 'utf8')) as Endpoint
  } catch {
    return null
  }
}

function http(ep: Endpoint, method: string, path: string, body?: unknown): Promise<{ ok: boolean; result?: unknown; error?: string }> {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body)
    const req = request(
      { host: '127.0.0.1', port: ep.port, path, method, timeout: 30_000, headers: { Authorization: `Bearer ${ep.token}`, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } },
      (res) => {
        let text = ''
        res.on('data', (c) => (text += c))
        res.on('end', () => {
          try {
            resolve(JSON.parse(text))
          } catch {
            reject(new Error('Bad response from Semester'))
          }
        })
      }
    )
    req.on('timeout', () => req.destroy(new Error('Semester did not answer in time')))
    req.on('error', reject)
    if (data) req.write(data)
    req.end()
  })
}

async function alive(ep: Endpoint | null): Promise<boolean> {
  if (!ep || !ep.port) return false
  try {
    return (await http(ep, 'GET', '/ping')).ok === true
  } catch {
    return false
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const NOT_RUNNING = 'Semester is not running, so the calendar cannot be reached. Ask the user to open the Semester app and then try again.'

/** Finds the running app, starting it if we know how. */
async function connect(): Promise<Endpoint> {
  let ep = readEndpoint()
  if (await alive(ep)) return ep!
  const launch = ep?.launch
  if (!launch || !existsSync(launch.command)) throw new Error(NOT_RUNNING)
  try {
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE // the app itself must start as Electron, not as Node
    spawn(launch.command, launch.args, { detached: true, stdio: 'ignore', env }).unref()
  } catch {
    throw new Error(NOT_RUNNING)
  }
  for (let i = 0; i < 40; i++) {
    await sleep(500)
    ep = readEndpoint()
    if (await alive(ep)) return ep!
  }
  throw new Error('Semester was started but did not become ready. Ask the user to check the app window and try again.')
}

// ---- JSON-RPC over stdio ----------------------------------------------------

interface Rpc {
  jsonrpc: '2.0'
  id?: number | string | null
  method?: string
  params?: Record<string, unknown>
}

const send = (msg: unknown): void => void process.stdout.write(JSON.stringify(msg) + '\n')
const tools = TOOLS.filter((t) => t.name !== 'ask_user' || source.startsWith('chat'))

async function handle(msg: Rpc): Promise<void> {
  const { id, method } = msg
  if (id === undefined || id === null) return // notifications need no answer
  const ok = (result: unknown) => send({ jsonrpc: '2.0', id, result })
  switch (method) {
    case 'initialize':
      return ok({
        protocolVersion: typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'semester', version: '0.1.0' },
        instructions: 'Calendar tools for the Semester study calendar. Read with the list/get/find tools; change things only through propose_changes, which the user reviews in the app. Subscribed calendars are read-only.'
      })
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({ tools })
    case 'resources/list':
      return ok({ resources: [] })
    case 'prompts/list':
      return ok({ prompts: [] })
    case 'tools/call': {
      const name = String(msg.params?.name ?? '')
      const text = (t: string, isError = false) => ok({ content: [{ type: 'text', text: t }], isError })
      if (!tools.some((t) => t.name === name)) return text(`Unknown tool "${name}".`, true)
      try {
        const ep = await connect()
        const res = await http(ep, 'POST', '/call', { tool: name, args: msg.params?.arguments ?? {}, source })
        return res.ok ? text(JSON.stringify(res.result, null, 1)) : text(res.error ?? 'The tool failed.', true)
      } catch (err) {
        return text((err as Error).message, true)
      }
    }
    default:
      return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } })
  }
}

const rl = createInterface({ input: process.stdin })
let chain: Promise<void> = Promise.resolve()
rl.on('line', (line) => {
  if (!line.trim()) return
  let msg: Rpc
  try {
    msg = JSON.parse(line)
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
  }
  // One call at a time keeps answers in order and the app's state consistent.
  chain = chain.then(() => handle(msg)).catch(() => undefined)
})
rl.on('close', () => chain.finally(() => process.exit(0)))
