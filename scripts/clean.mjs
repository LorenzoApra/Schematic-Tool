import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// Only disposable build outputs; installed dependencies and the Mac package stay available.
const targets = [
  '.vite',
  'dist',
  'dist-desktop',
  'dist-ssr',
  'test-results',
  'playwright-report',
  '.DS_Store',
  'release/.DS_Store',
]
const pidFile = resolve(root, '.dev-server.pid')
let running = false
if (existsSync(pidFile)) {
  try {
    const info = JSON.parse(readFileSync(pidFile, 'utf8'))
    if (Number.isInteger(info.pid) && info.pid > 0) {
      try {
        process.kill(info.pid, 0)
        running = true
      } catch (error) {
        running = error.code === 'EPERM'
      }
    }
  } catch {
    /* An unreadable PID file is not proof that the server has stopped. */ running = true
  }
}
if (!running) targets.push('.dev-server.pid', '.dev-server.log')
for (const target of targets) {
  const path = resolve(root, target)
  if (!existsSync(path)) continue
  rmSync(path, { recursive: true, force: true })
  console.log(`Rimosso ${target}`)
}
