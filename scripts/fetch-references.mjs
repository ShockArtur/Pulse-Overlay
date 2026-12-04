#!/usr/bin/env node
/**
 * Fetches the reference repositories into ./references.
 *
 * Preferred path: `git clone --depth 1`.
 * Fallback: GitHub codeload tarball for the same branch (equivalent to a
 * shallow checkout), because some Windows environments have a broken Git
 * schannel TLS backend. No history is downloaded in either case.
 *
 * Usage:
 *   node scripts/fetch-references.mjs          # clone, fall back to tarball
 *   node scripts/fetch-references.mjs --force  # refresh existing checkouts
 */
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const refsDir = join(root, 'references')
const tmpDir = join(root, '.tmp', 'ref-download')
const force = process.argv.includes('--force')

const repos = [
  {
    dir: 'ferdium',
    owner: 'ferdium',
    repo: 'ferdium-app',
    branch: 'develop',
    purpose: 'Electron-агрегатор мессенджеров: UI сервисов, уведомления, трей'
  },
  {
    dir: 'mautrix-telegram',
    owner: 'mautrix',
    repo: 'telegram',
    branch: 'main',
    purpose: 'Matrix-мост Telegram: схема событий и медиа'
  },
  {
    dir: 'mautrix-whatsapp',
    owner: 'mautrix',
    repo: 'whatsapp',
    branch: 'main',
    purpose: 'Matrix-мост WhatsApp: схема событий и мостов'
  },
  {
    dir: 'gramjs',
    owner: 'gram-js',
    repo: 'gramjs',
    branch: 'master',
    purpose: 'TypeScript-клиент Telegram MTProto'
  },
  {
    dir: 'electron-window-examples',
    owner: 'electron',
    repo: 'electron-api-demos',
    branch: 'master',
    purpose: 'Официальные примеры Electron: frameless/transparent окна, трей'
  }
]

async function downloadTarball(item) {
  const url = `https://codeload.github.com/${item.owner}/${item.repo}/tar.gz/refs/heads/${item.branch}`
  const archive = join(tmpDir, `${item.dir}.tar.gz`)
  console.log(`  ↓ ${url}`)
  const response = await fetch(url, {
    headers: { 'user-agent': 'my-overlay-widget-reference-fetcher' }
  })
  if (!response.ok || !response.body) {
    throw new Error(`HTTP ${response.status} for ${url}`)
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(archive))
  const target = join(refsDir, item.dir)
  await rm(target, { recursive: true, force: true })
  await mkdir(target, { recursive: true })
  execFileSync(
    'tar',
    ['-xzf', archive, '--strip-components=1', '-C', target],
    { stdio: 'inherit' }
  )
  await rm(archive, { force: true })
}

async function cloneWithGit(item) {
  const target = join(refsDir, item.dir)
  execFileSync(
    'git',
    ['clone', '--depth', '1', '--branch', item.branch, `https://github.com/${item.owner}/${item.repo}.git`, target],
    { stdio: 'inherit' }
  )
}

await mkdir(refsDir, { recursive: true })
await mkdir(tmpDir, { recursive: true })

for (const item of repos) {
  const target = join(refsDir, item.dir)
  if (existsSync(target) && !force) {
    console.log(`✓ ${item.dir} уже существует`)
    continue
  }
  console.log(`\n→ ${item.owner}/${item.repo} (${item.branch})`)
  console.log(`  ${item.purpose}`)
  if (force) await rm(target, { recursive: true, force: true })
  try {
    await cloneWithGit(item)
    console.log(`✓ ${item.dir}: git clone --depth 1`)
  } catch (error) {
    console.warn(`  git clone недоступен (${error instanceof Error ? error.message.split('\n')[0] : error})`)
    console.log('  переключаюсь на shallow tarball GitHub')
    await downloadTarball(item)
    console.log(`✓ ${item.dir}: snapshot ${item.branch} (без истории)`)
  }
}

console.log('\nГотово. Референсы лежат в ./references')
console.log('Они исключены из git через .gitignore.')
