// Builds the app, then runs the type check, the unit tests and the parts of the self-test side by side.
//   node .claude/skills/verify-pace/check.cjs            everything
//   node .claude/skills/verify-pace/check.cjs home notes only these parts, with the type check and the unit tests
const { spawn, spawnSync } = require('child_process')
const { mkdirSync, mkdtempSync, writeFileSync } = require('fs')
const { availableParallelism, tmpdir } = require('os')
const { join, resolve } = require('path')

const REPO = resolve(__dirname, '../../..')
const PARTS = ['home', 'views', 'classes', 'canvas', 'chat', 'shell', 'notes', 'data', 'quickadd', 'calendar']
// Look over every page in several sizes, as a new student and in the demo week. Only in the full run.
const LOOKS = { 'all-day': '--now=2027-01-13T09:00', fits: '', 'fits-demo': '--demo', 'fits-windows': '--demo', 'small-widgets': '--now=2026-10-14T13:00', 'todo-or-event': '', 'undo-in-fields': '' }
// More windows than this at once make each other late.
const AT_ONCE = availableParallelism() >= 12 ? 3 : 2
const LONGEST = 170_000

const chosen = process.argv.slice(2)
const unknown = chosen.filter((p) => !PARTS.includes(p))
if (unknown.length) {
  console.log(`No such part: ${unknown.join(', ')}. The parts are ${PARTS.join(', ')}.`)
  process.exit(2)
}
mkdirSync(join(tmpdir(), 'pace-verify'), { recursive: true })
const logs = mkdtempSync(join(tmpdir(), 'pace-verify', 'logs-'))

const run = (name, command) =>
  new Promise((done) => {
    const started = Date.now()
    let out = ''
    const child = spawn(command, { cwd: REPO, shell: true, detached: process.platform !== 'win32' })
    // With everything it started, and nothing else.
    const stop = setTimeout(() => {
      out += `\nError: ${name} took longer than ${LONGEST / 1000} s and was stopped`
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'])
      else process.kill(-child.pid, 'SIGKILL')
    }, LONGEST)
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('close', (code) => {
      clearTimeout(stop)
      writeFileSync(join(logs, `${name}.txt`), out)
      const good = code === 0
      const count = (out.match(/^PASS/gm) ?? []).length
      console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${count ? `, ${count} checks` : ''}, ${Math.round((Date.now() - started) / 1000)} s`)
      if (!good) console.log((out.match(/^(FAIL|CRASH|.*(error|Error:|×)).*$/gm) ?? out.split('\n').slice(-8)).slice(0, 12).join('\n'))
      done(good)
    })
  })

async function main() {
  // A failed build leaves the old one in place, and everything after it would test that.
  if (!(await run('build', 'npx electron-vite build'))) return false
  const queue = chosen.length ? chosen : [...PARTS, ...Object.keys(LOOKS)]
  const lane = async () => {
    let good = true
    for (let part = queue.shift(); part; part = queue.shift()) good = (await run(part, part in LOOKS ? `npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/${part}.cjs ${LOOKS[part]}` : `npx electron . --selftest --part=${part}`)) && good
    return good
  }
  const all = await Promise.all([run('types', 'npx tsc --noEmit -p tsconfig.json'), run('unit', 'npx vitest run --exclude **/*-speed.test.ts'), ...Array.from({ length: AT_ONCE }, lane)])
  // Timings say something about the app only once everything above is out of the way.
  all.push(await run('speed', 'npx vitest run speed'))
  return all.every(Boolean)
}
main().then((good) => {
  console.log(`${good ? 'ALL PASSED' : 'SOMETHING FAILED'}. Logs: ${logs}`)
  process.exit(good ? 0 : 1)
})
