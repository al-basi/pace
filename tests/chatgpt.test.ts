// The ChatGPT connection, end to end against a stand-in for OpenAI that signs
// real tokens and is reached over the real loopback address.

import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseModels, selectModel, type ChatGptView } from '../src/core/chatgpt'
import { TOOLS, ToolError } from '../src/core/tools'
import { ChatProblem, openAccount, type ChatGptAccount, type Vault } from '../src/main/chatgpt/account'
import { fakeOpenAi } from '../src/main/chatgpt/fake'
import { chatGptProvider } from '../src/main/chatgpt/provider'
import { listModels } from '../src/main/chatgpt/responses'

const HOUR = 3_600_000
let dir: string
let clock: number
let openAi: ReturnType<typeof fakeOpenAi>
let views: ChatGptView[]
let switches: number

const file = () => join(dir, 'chatgpt.json')
const sleep = async () => undefined
const open = (vault: Vault = { seal: async (s) => 'sealed:' + Buffer.from(s).toString('base64'), open: async (s) => Buffer.from(s.slice(7), 'base64').toString() }): Promise<ChatGptAccount> =>
  openAccount({ file: file(), fetch: openAi.fetch, vault, openBrowser: openAi.openBrowser, listModels: (access) => listModels({ fetch: openAi.fetch, sleep, access }), now: () => clock, onChange: (v) => void views.push(v), onSwitch: () => void switches++ })
const signedIn = async () => {
  const account = await open()
  await account.run({ type: 'signIn', choice: { kind: 'continue' } })
  await account.models()
  return account
}
const code = async (p: Promise<unknown>) => {
  const err = await p.then(() => null, (e: unknown) => e)
  return err instanceof ChatProblem ? err.problem.code : err
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pace-chatgpt-'))
  clock = Date.parse('2026-11-13T12:00:00Z')
  openAi = fakeOpenAi(() => clock)
  views = []
  switches = 0
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('signing in', () => {
  it('registers once, then comes back as the same client', async () => {
    const account = await signedIn()
    expect(account.view().session).toMatchObject({ state: 'ready', account: { label: 'student@example.com' }, showWelcome: true })
    const [first] = openAi.authorize
    expect(first.get('client_id')).toBe('dynamic_agent_client')
    expect(first.get('agent_name_hint')).toBe('Pace')
    expect(first.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/)
    expect(first.get('code_challenge_method')).toBe('S256')
    expect(first.get('scope')).toContain('chatgpt.tokens.use.direct')
    expect(openAi.token[0].get('client_id')).toMatch(/^oaiapp_/)

    await account.run({ type: 'signIn', choice: { kind: 'continue' } })
    const second = openAi.authorize[1]
    expect(second.get('client_id')).toBe(openAi.token[0].get('client_id'))
    expect(second.has('agent_name_hint')).toBe(false)
    expect(second.get('login_hint')).toBe('student@example.com')
    expect(second.get('ext_agent_host_id')).toBe(first.get('ext_agent_host_id'))
    expect(account.view().saved).toHaveLength(1)
  })

  it('is still signed in after a restart, and the welcome shows only once', async () => {
    const account = await signedIn()
    await account.run({ type: 'welcomeSeen' })
    const again = await open()
    await again.models()
    expect(again.view().session).toMatchObject({ state: 'ready', showWelcome: false, catalog: { state: 'loaded' } })
  })

  it.each([
    ['deny', 'declined'],
    ['badNonce', 'signInFailed'],
    ['badAudience', 'signInFailed'],
    ['badSignature', 'signInFailed']
  ] as const)('connects nothing when the browser answers with %s', async (outcome, expected) => {
    openAi.set.signIn = outcome
    const account = await open()
    await account.run({ type: 'signIn', choice: { kind: 'continue' } })
    expect(account.view()).toMatchObject({ session: { state: 'signedOut' }, busy: null, saved: [], notice: { code: expected } })
    expect(await code(account.access())).toBe('notSignedIn')
  })

  it('keeps the current account when another one answers for it', async () => {
    const account = await signedIn()
    const before = await account.access()
    openAi.set.signIn = 'otherAccount'
    await account.run({ type: 'signIn', choice: { kind: 'continue' } })
    expect(account.view()).toMatchObject({ session: { state: 'ready', account: { label: 'student@example.com' } }, notice: { code: 'wrongAccount' } })
    expect((await account.access()).clientId).toBe(before.clientId)
  })

  it('switches account only when asked, and ends the old one', async () => {
    const account = await signedIn()
    openAi.set.signIn = 'otherAccount'
    await account.run({ type: 'signIn', choice: { kind: 'new' } })
    expect(account.view().session).toMatchObject({ account: { label: 'other@example.com' } })
    expect(account.view().saved).toHaveLength(2)
    await expect.poll(() => openAi.revoked.length).toBe(1)
  })

  it('signs in without the plan permission, and asks for it again on request', async () => {
    openAi.set.signIn = 'withoutPlan'
    const account = await open()
    await account.run({ type: 'signIn', choice: { kind: 'continue' } })
    expect(account.view().session.state).toBe('planOff')
    expect(await code(account.access())).toBe('planOff')
    openAi.set.signIn = 'grant'
    await account.run({ type: 'signIn', choice: { kind: 'enablePlan' } })
    expect(openAi.authorize[1].get('prompt')).toBe('consent')
    expect(account.view().session.state).toBe('ready')
  })

  it('finishes a registration whose last step failed instead of making another', async () => {
    openAi.set.exchange = 'fails'
    const account = await open()
    await account.run({ type: 'signIn', choice: { kind: 'continue' } })
    expect(account.view().notice?.code).toBe('signInFailed')
    openAi.set.exchange = 'ok'
    await account.run({ type: 'signIn', choice: { kind: 'continue' } })
    expect(openAi.authorize[1].get('client_id')).toBe(openAi.token[0].get('client_id'))
    expect(account.view().session.state).toBe('ready')
  })

  it('can be cancelled while the browser is open', async () => {
    openAi.set.signIn = 'never'
    const account = await open()
    const run = account.run({ type: 'signIn', choice: { kind: 'continue' } })
    await expect.poll(() => openAi.authorize.length).toBe(1)
    expect(account.view().busy).toBe('signingIn')
    await account.run({ type: 'cancelSignIn' })
    await run
    expect(account.view()).toMatchObject({ busy: null, session: { state: 'signedOut' }, notice: undefined })
  })
})

describe('staying signed in', () => {
  it('refreshes once for many callers, and saves the new pair before using it', async () => {
    const account = await signedIn()
    const before = await account.access()
    clock += HOUR
    const grants = await Promise.all(Array.from({ length: 10 }, () => account.access()))
    expect(new Set(grants.map((g) => g.token)).size).toBe(1)
    expect(grants[0].token).not.toBe(before.token)
    const refreshes = openAi.token.filter((t) => t.get('grant_type') === 'refresh_token')
    expect(refreshes).toHaveLength(1)
    expect(refreshes[0].has('scope')).toBe(false)
    expect((await (await open()).access()).token).toBe(grants[0].token)
  })

  it('ends the session when the refresh token is dead, and keeps it when the network is', async () => {
    const account = await signedIn()
    clock += HOUR
    openAi.set.refresh = 'offline'
    expect(await code(account.access())).toBe('offline')
    expect(account.view().session.state).toBe('ready')
    openAi.set.refresh = 'dead'
    expect(await code(account.access())).toBe('expired')
    expect(account.view().session).toMatchObject({ state: 'expired', account: { label: 'student@example.com' } })
  })

  it('signs out: revokes, forgets the tokens, remembers the account', async () => {
    const account = await signedIn()
    await account.run({ type: 'signOut' })
    expect(openAi.revoked).toHaveLength(1)
    expect(switches).toBe(2)
    expect(account.view()).toMatchObject({ session: { state: 'signedOut' }, saved: [{ label: 'student@example.com' }], notice: undefined })
    expect((await open()).view().session.state).toBe('signedOut')
    await account.run({ type: 'signIn', choice: { kind: 'continue' } })
    expect(openAi.authorize[1].has('id_token_hint')).toBe(false)
  })

  it('says so when OpenAI could not confirm the sign-out', async () => {
    const account = await signedIn()
    openAi.set.revoke = 'offline'
    await account.run({ type: 'signOut' })
    expect(account.view()).toMatchObject({ session: { state: 'signedOut' }, notice: { code: 'revokeUnconfirmed' } })
  })

  it('a sign-out during a refresh stays signed out', async () => {
    const account = await signedIn()
    clock += HOUR
    const pending = account.access().catch(() => null)
    await account.run({ type: 'signOut' })
    await pending
    expect(account.view().session.state).toBe('signedOut')
    expect((await open()).view().session.state).toBe('signedOut')
  })

  it('a sign-out while the login is still being encrypted leaves no login on disk', async () => {
    const slow: Vault = { seal: async (s) => (await new Promise((r) => setTimeout(r, 40)), 'sealed:' + Buffer.from(s).toString('base64')), open: async (s) => Buffer.from(s.slice(7), 'base64').toString() }
    const account = await open(slow)
    await account.run({ type: 'signIn', choice: { kind: 'continue' } })
    clock += HOUR
    const pending = account.access().catch(() => null)
    await vi.waitFor(() => expect(openAi.token.at(-1)!.get('grant_type')).toBe('refresh_token'))
    await account.run({ type: 'signOut' })
    await pending
    expect(JSON.parse(readFileSync(file(), 'utf8')).session).toBeNull()
    expect((await open()).view().session.state).toBe('signedOut')
  })

  it('says so when the login could not be encrypted, and stays signed in for now', async () => {
    const account = await open({ seal: async () => Promise.reject(new Error('no key store')), open: async () => null })
    await account.run({ type: 'signIn', choice: { kind: 'continue' } })
    expect(account.view()).toMatchObject({ session: { state: 'ready' }, notice: { code: 'notSaved' } })
  })

  it('shows no token to the window and leaves none readable on disk', async () => {
    const account = await signedIn()
    clock += HOUR
    await account.access()
    const seen = JSON.stringify(views) + JSON.stringify(account.view()) + readFileSync(file(), 'utf8')
    expect(openAi.secrets.size).toBeGreaterThan(4)
    for (const s of openAi.secrets) expect(seen).not.toContain(s)
  })

  it('starts signed out with its accounts when the file came from another computer', async () => {
    await signedIn()
    const moved = await open({ seal: async (s) => s, open: async () => null })
    expect(moved.view()).toMatchObject({ session: { state: 'signedOut' }, saved: [{ label: 'student@example.com' }] })
  })
})

describe('models and intensity', () => {
  it('lists what OpenAI shows, in its order, with the levels each model has', () => {
    expect(parseModels({ models: openAi.models })).toEqual([
      { slug: 'gpt-large', name: 'GPT Large', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' },
      { slug: 'gpt-small', name: 'GPT Small', efforts: ['low', 'medium', 'high'], defaultEffort: undefined }
    ])
    expect(parseModels(null)).toEqual([])
  })

  it('falls back to the first model and to automatic when a saved choice no longer fits', () => {
    const models = parseModels({ models: openAi.models })
    expect(selectModel(models, 'gone', 'high')).toMatchObject({ model: { slug: 'gpt-large' }, effort: 'high' })
    expect(selectModel(models, 'gpt-small', 'xhigh')).toMatchObject({ model: { slug: 'gpt-small' }, effort: undefined })
    expect(selectModel([], 'gpt-small', 'low')).toBeNull()
  })
})

describe('a message', () => {
  const ask = async (over: { model?: string; effort?: string; callTool?: (name: string, args: unknown) => unknown } = {}) => {
    const account = await signedIn()
    const calls: [string, unknown][] = []
    let streamed = ''
    const run = chatGptProvider(account, { fetch: openAi.fetch, sleep }).run({
      system: 'Be a planner.',
      prompt: 'Plan my week',
      bridge: { command: '', args: [], env: {} },
      callTool: (name, args) => {
        calls.push([name, args])
        return over.callTool?.(name, args) ?? { ok: true }
      },
      onText: (d) => void (streamed += d),
      onTool: () => undefined,
      ...over,
      ...(over.callTool ? { callTool: (name: string, args: unknown) => (calls.push([name, args]), over.callTool!(name, args)) } : {})
    })
    return { run, calls, text: () => streamed, account }
  }

  it('sends only what the plan route accepts, with exactly the calendar tools', async () => {
    const { run } = await ask({ model: 'gpt-large', effort: 'high' })
    expect(await run.done).toBe('Done.')
    const { body } = openAi.requests[0]
    expect(Object.keys(body).sort()).toEqual(['input', 'instructions', 'model', 'reasoning', 'store', 'stream', 'tools'])
    expect(body).toMatchObject({ model: 'gpt-large', instructions: 'Be a planner.', reasoning: { effort: 'high' }, store: false, stream: true })
    expect(body.tools.map((t) => t.type)).toEqual(['namespace'])
    expect(body.tools[0].tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name))
  })

  it('leaves intensity out when it is automatic', async () => {
    await (await ask()).run.done
    expect(openAi.requests[0].body).not.toHaveProperty('reasoning')
  })

  it.each([1, 7, 4096])('runs the tools and hands back the results, read %i bytes at a time', async (chunk) => {
    openAi.set.chunk = chunk
    openAi.replies.push({ say: 'Jeg ser på øvingen. ', call: [{ name: 'list_events', args: { from: '2026-11-16' } }, { name: 'calendar.find_free_time', args: {} }] }, { say: 'Here is a plan.' })
    const { run, calls, text } = await ask()
    expect(await run.done).toBe('Jeg ser på øvingen. \n\nHere is a plan.')
    expect(text()).toBe('Jeg ser på øvingen. \n\nHere is a plan.')
    expect(calls).toEqual([['list_events', { from: '2026-11-16' }], ['find_free_time', {}]])
    const sent = openAi.requests[1].body.input as Record<string, unknown>[]
    expect(sent.map((i) => i.type ?? i.role)).toEqual(['user', 'reasoning', 'function_call', 'function_call', 'function_call_output', 'function_call_output'])
    expect(sent[1].encrypted_content).toMatch(/^sealed-/)
    expect(sent[4].call_id).toBe(sent[2].call_id)
  })

  it('tells the model about a wrong tool call so it can correct itself', async () => {
    openAi.replies.push({ call: [{ name: 'propose_changes', args: {} }] }, { say: 'Fixed.' })
    const { run } = await ask({
      callTool: () => {
        throw new ToolError('changes is required')
      }
    })
    expect(await run.done).toBe('Fixed.')
    expect(openAi.requests[1].body.input[3]).toMatchObject({ output: '{"error":"changes is required"}' })
  })

  it('stops after a question to the student', async () => {
    openAi.replies.push({ call: [{ name: 'ask_user', args: { question: 'Which exam?' } }] })
    await (await ask()).run.done
    expect(openAi.requests).toHaveLength(1)
  })

  it('never runs a tool from an answer that broke off', async () => {
    openAi.replies.push({ cut: 'Let me ', call: [{ name: 'propose_changes', args: {} }] })
    const { run, calls } = await ask()
    expect(await code(run.done)).toBe('interrupted')
    expect(calls).toEqual([])
  })

  it('stops between two tool calls when the user stops it', async () => {
    openAi.replies.push({ call: [{ name: 'list_events', args: {} }, { name: 'propose_changes', args: {} }] })
    const box: { cancel?: () => void } = {}
    const { run, calls } = await ask({ callTool: () => (box.cancel!(), {}) })
    box.cancel = run.cancel
    await expect(run.done).rejects.toBeTruthy()
    expect(calls.map((c) => c[0])).toEqual(['list_events'])
  })

  it('gives up after twelve rounds', async () => {
    for (let i = 0; i < 20; i++) openAi.replies.push({ call: [{ name: 'list_events', args: {} }] })
    expect(await code((await ask()).run.done)).toBe('tooManySteps')
    expect(openAi.requests).toHaveLength(12)
  })

  it('renews a token OpenAI turned down and asks again, once', async () => {
    const { account } = await ask()
    openAi.invalidate()
    openAi.replies.length = 0
    const run = chatGptProvider(account, { fetch: openAi.fetch, sleep }).run({ system: '', prompt: 'x', bridge: { command: '', args: [], env: {} }, callTool: () => null, onText: () => undefined, onTool: () => undefined })
    expect(await run.done).toBe('Done.')
  })

  it('waits out a short outage before the answer starts', async () => {
    openAi.replies.push({ status: 503 }, { status: 503 }, { say: 'Back.' })
    expect(await (await ask()).run.done).toBe('Back.')
  })

  it.each([
    [{ status: 429, code: 'subscription_sharing_usage_limit_exceeded' }, 'usageLimit', 'manageUsage'],
    [{ failedCode: 'subscription_sharing_usage_limit_exceeded', say: 'I will ' }, 'usageLimit', 'manageUsage'],
    [{ status: 403, code: 'subscription_sharing_user_not_eligible' }, 'notEligible', 'newAccount'],
    [{ status: 400, code: 'subscription_sharing_unsupported_capability', param: 'reasoning.effort' }, 'effortRejected', undefined],
    [{ status: 400, code: 'model_not_found', param: 'model' }, 'modelRejected', undefined],
    [{ status: 403, code: 'chatpass_v2_invalid' }, 'refused', undefined],
    [{ status: 500 }, 'unavailable', undefined]
  ] as const)('explains %j', async (reply, expected, action) => {
    openAi.replies.push(reply)
    const err = await (await ask()).run.done.catch((e: unknown) => e)
    expect((err as ChatProblem).problem).toMatchObject({ code: expected })
    expect((err as ChatProblem).problem.action).toBe(action)
  })
})
