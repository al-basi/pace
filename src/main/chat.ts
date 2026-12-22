// The chat providers that run a CLI the user already has (Claude Code or
// Codex): non-interactive, with the planning instruction and an MCP config that
// points back at this app, and nothing allowed but the calendar tools.
//
// The user's ChatGPT plan needs no CLI: see chatgpt/provider.ts.

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { TOOLS } from '../core/tools'

export interface BridgeCommand {
  command: string
  args: string[]
  env: Record<string, string>
}

export interface ChatImage {
  name: string
  /** e.g. image/png */
  mime: string
  base64: string
}

export interface ChatRequest {
  system: string
  prompt: string
  /** For a provider that runs as its own process and reaches the tools over MCP. */
  bridge: BridgeCommand
  /** Model name or alias. Empty = the CLI's default. */
  model?: string
  effort?: string
  images?: ChatImage[]
  /** For a provider inside this process: runs a calendar tool. Throws ToolError. */
  callTool(name: string, args: unknown): unknown
  onText(delta: string): void
  onTool(name: string): void
}

export interface ProviderStatus {
  id: string
  name: string
  installed: boolean
  version?: string
  experimental?: boolean
  /** What the user should know about this provider's sandboxing. */
  note: string
  models: ModelChoice[]
}

export interface ModelChoice {
  /** What is passed to the CLI. Empty = its default. */
  id: string
  label: string
}

export interface ChatProvider {
  id: string
  name: string
  /** Suggestions; the user can also type any model name the CLI accepts. */
  models: ModelChoice[]
  experimental?: boolean
  note: string
  detect(): Promise<{ installed: boolean; version?: string }>
  /** Resolves with the final answer. The returned `cancel` stops the run. */
  run(req: ChatRequest): { done: Promise<string>; cancel(): void }
}

const SERVER = 'chroniq'
const isWin = process.platform === 'win32'

function which(name: string): Promise<string[]> {
  return new Promise((resolve) => {
    execFile(isWin ? 'where' : 'which', [name], { timeout: 8000, windowsHide: true }, (err, stdout) => {
      resolve(err ? [] : stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
    })
  })
}

function version(command: string, args: string[], shell: boolean): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 15_000, windowsHide: true, shell }, (err, stdout) => resolve(err ? undefined : stdout.trim().split(/\r?\n/)[0]))
  })
}

function killTree(child: ChildProcess): void {
  if (child.exitCode !== null || !child.pid) return
  if (isWin) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => undefined)
  else child.kill('SIGTERM')
}

/** Reads a process's stdout as JSON lines. */
function jsonLines(child: ChildProcess, onEvent: (ev: Record<string, unknown>) => void): void {
  let buffer = ''
  child.stdout?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    buffer += chunk
    let nl: number
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (!line.startsWith('{')) continue
      try {
        onEvent(JSON.parse(line))
      } catch {
        /* not JSON: ignore */
      }
    }
  })
}

const toolLabel = (name: string) => name.replace(new RegExp(`^mcp__${SERVER}__`), '').replace(new RegExp(`^${SERVER}[./]`), '')

// ---- Claude Code --------------------------------------------------------------

/**
 * How Claude Code is locked down (see docs/ai-integration.md for the test that proves it):
 *   --tools ""             removes every built-in tool: no shell, no file access, no web
 *   --strict-mcp-config    only the MCP server we pass exists; the user's other servers are ignored
 *   --allowedTools         pre-approves exactly our calendar tools
 *   --permission-mode dontAsk  anything else is denied instead of prompting
 *   --restricted           ignores user/project settings files (hooks, plugins, extra permissions)
 *   --disable-slash-commands, --no-session-persistence, empty temp working directory
 */
export function claudeArgs(systemFile: string, mcpFile: string, opts: { model?: string; jsonInput?: boolean } = {}): string[] {
  return [
    '-p',
    ...(opts.model ? ['--model', opts.model] : []),
    // Pictures travel as content blocks, which needs the JSON input format.
    ...(opts.jsonInput ? ['--input-format', 'stream-json'] : []),
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--system-prompt-file', systemFile,
    '--mcp-config', mcpFile,
    '--strict-mcp-config',
    '--tools', '',
    '--allowedTools', TOOLS.map((t) => `mcp__${SERVER}__${t.name}`).join(','),
    '--permission-mode', 'dontAsk',
    '--restricted',
    '--disable-slash-commands',
    '--no-session-persistence'
  ]
}

/** Model names go on a command line, so only plain identifiers are passed through. */
const safeModel = (m: string | undefined) => (m && /^[\w.:\-\[\]\/]{1,80}$/.test(m.trim()) ? m.trim() : undefined)

const claude: ChatProvider = {
  id: 'claude',
  name: 'Claude Code',
  models: [
    { id: '', label: 'Default' },
    { id: 'haiku', label: 'Haiku (fast, cheapest)' },
    { id: 'sonnet', label: 'Sonnet (balanced)' },
    { id: 'opus', label: 'Opus (most capable)' }
  ],
  note: 'Runs your installed Claude Code with every built-in tool switched off. It can only use the calendar tools, and only propose changes.',
  async detect() {
    const [path] = await which('claude')
    if (!path) return { installed: false }
    return { installed: true, version: await version('claude', ['--version'], false) }
  },
  run(req) {
    const dir = mkdtempSync(join(tmpdir(), 'chroniq-chat-'))
    const systemFile = join(dir, 'system.md')
    const mcpFile = join(dir, 'mcp.json')
    writeFileSync(systemFile, req.system, 'utf8')
    writeFileSync(mcpFile, JSON.stringify({ mcpServers: { [SERVER]: { command: req.bridge.command, args: req.bridge.args, env: { ...req.bridge.env, CHRONIQ_SOURCE: 'chat:claude' } } } }), 'utf8')
    const work = join(dir, 'empty')
    mkdirSync(work)
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    const images = req.images ?? []
    const child = spawn('claude', claudeArgs(systemFile, mcpFile, { model: safeModel(req.model), jsonInput: images.length > 0 }), { cwd: work, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let answer = ''
    let result: string | undefined
    let failure: string | undefined
    let stderr = ''
    child.stderr?.on('data', (c) => (stderr += c))
    jsonLines(child, (ev) => {
      if (ev.type === 'stream_event') {
        const e = ev.event as { type?: string; delta?: { type?: string; text?: string }; content_block?: { type?: string; name?: string } }
        if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' && e.delta.text) {
          answer += e.delta.text
          req.onText(e.delta.text)
        } else if (e?.type === 'content_block_start' && e.content_block?.type === 'tool_use' && e.content_block.name) {
          req.onTool(toolLabel(e.content_block.name))
        } else if (e?.type === 'message_start' && answer && !answer.endsWith('\n')) {
          // A new turn after tool use: keep paragraphs apart.
          answer += '\n\n'
          req.onText('\n\n')
        }
      } else if (ev.type === 'result') {
        if (ev.is_error) failure = typeof ev.result === 'string' && ev.result ? ev.result : `Claude Code stopped (${String(ev.subtype ?? 'error')}).`
        else if (typeof ev.result === 'string') result = ev.result
      }
    })
    if (images.length) {
      const content = [...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mime, data: i.base64 } })), { type: 'text', text: req.prompt }]
      child.stdin?.end(JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n')
    } else child.stdin?.end(req.prompt)
    const done = new Promise<string>((resolve, reject) => {
      child.on('error', (err) => reject(new Error(`Could not start Claude Code: ${err.message}`)))
      child.on('close', (code) => {
        rmSync(dir, { recursive: true, force: true })
        if (failure) return reject(new Error(failure))
        const text = answer.trim() || result?.trim()
        if (text) return resolve(text)
        if (code !== 0) return reject(new Error(friendlyCliError('Claude Code', stderr, 'claude')))
        resolve('')
      })
    })
    return { done, cancel: () => killTree(child) }
  }
}

// ---- Codex ----------------------------------------------------------------------

const tomlString = (s: string) => `'${s.replace(/'/g, '')}'`

/** The npm shim is a .cmd file; running its JS entry directly avoids going through cmd.exe. */
async function codexCommand(): Promise<{ command: string; prefix: string[]; shell: boolean; env: Record<string, string> } | null> {
  const paths = await which('codex')
  if (!paths.length) return null
  for (const p of paths) {
    const js = join(dirname(p), 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
    if (existsSync(js)) return { command: process.execPath, prefix: [js], shell: false, env: { ELECTRON_RUN_AS_NODE: '1' } }
  }
  const exe = paths.find((p) => /\.exe$/i.test(p)) ?? (isWin ? undefined : paths[0])
  if (exe) return { command: exe, prefix: [], shell: false, env: {} }
  return { command: 'codex', prefix: [], shell: true, env: {} }
}

const codex: ChatProvider = {
  id: 'codex',
  name: 'Codex',
  models: [{ id: '', label: 'Default' }],
  experimental: true,
  note: 'Experimental. Codex cannot switch off its built-in shell, so Chroniq runs it in its strictest sandbox instead: read-only, no network, no approval prompts, in an empty temporary folder. Inside that sandbox it could still read files on this computer.',
  async detect() {
    const cmd = await codexCommand()
    if (!cmd) return { installed: false }
    return { installed: true, version: await version('codex', ['--version'], isWin) }
  },
  run(req) {
    const dir = mkdtempSync(join(tmpdir(), 'chroniq-codex-'))
    let child: ChildProcess | undefined
    let cancelled = false
    const done = (async () => {
      const cmd = await codexCommand()
      if (!cmd) throw new Error('Codex is not installed.')
      const benv = { ...req.bridge.env, CHRONIQ_SOURCE: 'chat:codex' }
      const model = safeModel(req.model)
      const imageFiles = (req.images ?? []).map((img, i) => {
        const file = join(dir, `image-${i}.${img.mime.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png'}`)
        writeFileSync(file, Buffer.from(img.base64, 'base64'))
        return file
      })
      const args = [
        ...cmd.prefix,
        'exec',
        ...(model ? ['-m', model] : []),
        ...imageFiles.map((f) => `--image=${f}`),
        '--sandbox', 'read-only',
        '--skip-git-repo-check',
        '--ephemeral',
        '--ignore-user-config',
        '--ignore-rules',
        '--json',
        '--color', 'never',
        '-C', dir,
        '-c', `approval_policy='never'`,
        '-c', `sandbox_workspace_write.network_access=false`,
        '-c', `mcp_servers.${SERVER}.command=${tomlString(req.bridge.command)}`,
        '-c', `mcp_servers.${SERVER}.args=[${req.bridge.args.map(tomlString).join(',')}]`,
        '-c', `mcp_servers.${SERVER}.env={${Object.entries(benv).map(([k, v]) => `${k}=${tomlString(v)}`).join(',')}}`,
        // With approvals off, MCP calls are refused unless the server's tools are pre-approved.
        '-c', `mcp_servers.${SERVER}.default_tools_approval_mode='approve'`,
        '-c', `mcp_servers.${SERVER}.enabled_tools=[${TOOLS.map((t) => tomlString(t.name)).join(',')}]`,
        '-'
      ]
      const env: NodeJS.ProcessEnv = { ...process.env, ...cmd.env }
      if (!cmd.env.ELECTRON_RUN_AS_NODE) delete env.ELECTRON_RUN_AS_NODE
      const finalArgs = cmd.shell ? args.map((a) => (/[\s"&|<>^=,;{}[\]']/.test(a) ? `"${a}"` : a)) : args
      child = spawn(cmd.command, finalArgs, { cwd: dir, env, windowsHide: true, shell: cmd.shell, stdio: ['pipe', 'pipe', 'pipe'] })
      if (cancelled) killTree(child)
      let answer = ''
      let failure: string | undefined
      let stderr = ''
      child.stderr?.on('data', (c) => (stderr += c))
      jsonLines(child, (ev) => {
        const item = (ev.item ?? ev.msg) as { type?: string; text?: string; message?: string; tool?: string; server?: string } | undefined
        if (ev.type === 'item.started' && item?.type === 'mcp_tool_call' && item.tool) req.onTool(toolLabel(item.tool))
        if (ev.type === 'item.completed' && item?.type === 'agent_message' && item.text) {
          const piece = (answer ? '\n\n' : '') + item.text
          answer += piece
          req.onText(piece)
        }
        if (ev.type === 'error' && typeof ev.message === 'string') failure = ev.message
        if (ev.type === 'turn.failed') failure = (ev.error as { message?: string } | undefined)?.message ?? 'Codex could not finish the request.'
      })
      // Codex has no separate system prompt option for exec, so the instruction leads the prompt.
      child.stdin?.end(`${req.system}\n\n---\n\n${req.prompt}`)
      return await new Promise<string>((resolve, reject) => {
        child!.on('error', (err) => reject(new Error(`Could not start Codex: ${err.message}`)))
        child!.on('close', (code) => {
          rmSync(dir, { recursive: true, force: true })
          if (answer.trim()) return resolve(answer.trim())
          if (failure) return reject(new Error(failure))
          if (code !== 0) return reject(new Error(friendlyCliError('Codex', stderr, 'codex')))
          resolve('')
        })
      })
    })()
    return {
      done,
      cancel: () => {
        cancelled = true
        if (child) killTree(child)
      }
    }
  }
}

function friendlyCliError(name: string, stderr: string, command: string): string {
  const tail = stderr.trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 400)
  if (/log ?in|auth|credential|401|API key/i.test(stderr)) return `${name} is not signed in. Open a terminal, run "${command}" once and sign in, then try again.`
  return `${name} stopped without an answer.${tail ? ` It said: ${tail}` : ''}`
}

export const PROVIDERS: ChatProvider[] = [claude, codex]

export async function detectProviders(): Promise<ProviderStatus[]> {
  return Promise.all(
    PROVIDERS.map(async (p) => {
      const d = await p.detect().catch(() => ({ installed: false, version: undefined }))
      return { id: p.id, name: p.name, installed: d.installed, version: d.version, experimental: p.experimental, note: p.note, models: p.models }
    })
  )
}
