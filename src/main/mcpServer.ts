// Local endpoint the MCP bridge talks to. It listens on 127.0.0.1 only, on a
// random port, and requires a random token that is stored in the user's data
// folder. Only the calendar tools are reachable through it.

import { randomBytes } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import { ToolError } from '../core/tools'

export interface Endpoint {
  port: number
  token: string
  pid: number
  /** How to start the app if it is not running. */
  launch: { command: string; args: string[] }
}

export type ToolHandler = (tool: string, args: unknown, source: string) => unknown

export function startToolServer(userData: string, launch: Endpoint['launch'], handle: ToolHandler): Promise<{ server: Server; endpoint: Endpoint; close(): void }> {
  const token = randomBytes(24).toString('hex')
  const file = join(userData, 'mcp-endpoint.json')
  const server = createServer((req, res) => {
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (req.headers.authorization !== `Bearer ${token}`) return reply(401, { ok: false, error: 'Unauthorized' })
    if (req.method === 'GET' && req.url === '/ping') return reply(200, { ok: true })
    if (req.method !== 'POST' || req.url !== '/call') return reply(404, { ok: false, error: 'Not found' })
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
      if (body.length > 2_000_000) req.destroy()
    })
    req.on('end', () => {
      try {
        const { tool, args, source } = JSON.parse(body)
        const result = handle(String(tool), args, typeof source === 'string' ? source : 'mcp')
        reply(200, { ok: true, result })
      } catch (err) {
        // Tool errors are messages meant for the assistant; anything else is a bug.
        const message = err instanceof ToolError ? err.message : `Internal error: ${(err as Error).message}`
        reply(200, { ok: false, error: message })
      }
    })
  })
  return new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      const endpoint: Endpoint = { port, token, pid: process.pid, launch }
      writeFileSync(file, JSON.stringify(endpoint), { encoding: 'utf8', mode: 0o600 })
      resolve({
        server,
        endpoint,
        close() {
          server.close()
          // Leave the launch hint so the bridge can start the app again.
          try {
            writeFileSync(file, JSON.stringify({ port: 0, token: '', pid: 0, launch }), { encoding: 'utf8', mode: 0o600 })
          } catch {
            rmSync(file, { force: true })
          }
        }
      })
    })
  })
}
