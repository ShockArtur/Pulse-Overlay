#!/usr/bin/env node
/**
 * Automated patch/minor/major release script:
 * 1. Verifies clean git working tree on `main`
 * 2. Bumps `package.json` version and `RELEASE_NOTES.version` in `src/shared/defaults.ts`
 * 3. Runs `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`
 * 4. Commits `chore(release): vX.Y.Z`, creates tag `vX.Y.Z`, and pushes `main` + tag to `origin`
 *
 * Usage:
 *   npm run release              # bumps patch (0.2.35 -> 0.2.36)
 *   npm run release -- minor     # bumps minor (0.2.35 -> 0.3.0)
 *   npm run release -- 0.3.0     # sets explicit version
 *   npm run release -- --dry-run # runs checks without committing/pushing
 */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const bumpArg = args.find((arg) => !arg.startsWith('-')) ?? 'patch'

function run(command, options = {}) {
  console.log(`\n> ${command}`)
  return execSync(command, { stdio: 'inherit', ...options })
}

function capture(command) {
  return execSync(command, { encoding: 'utf8' }).trim()
}

function bumpVersion(current, modeOrExact) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(current.trim())
  if (!match) {
    throw new Error(`Некорректная текущая версия в package.json: "${current}"`)
  }
  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])

  if (modeOrExact === 'patch') return `${major}.${minor}.${patch + 1}`
  if (modeOrExact === 'minor') return `${major}.${minor + 1}.0`
  if (modeOrExact === 'major') return `${major + 1}.0.0`
  if (/^\d+\.\d+\.\d+$/.test(modeOrExact)) return modeOrExact
  throw new Error(`Неизвестный аргумент версии: "${modeOrExact}". Ожидается patch | minor | major | X.Y.Z`)
}

const branch = capture('git rev-parse --abbrev-ref HEAD')
if (branch !== 'main') {
  console.error(`Ошибка: релиз можно запускать только из ветки main (текущая: ${branch}).`)
  process.exit(1)
}

const status = capture('git status --porcelain')
if (status) {
  console.error('Ошибка: в рабочем дереве есть незакоммиченные изменения:\n' + status)
  process.exit(1)
}

const pkgPath = resolve('package.json')
const defaultsPath = resolve('src/shared/defaults.ts')
const origPkg = readFileSync(pkgPath, 'utf8')
const origDefaults = readFileSync(defaultsPath, 'utf8')

const pkg = JSON.parse(origPkg)
const nextVersion = bumpVersion(pkg.version, bumpArg)
const tag = `v${nextVersion}`

const existingTag = capture(`git tag -l "${tag}"`)
if (existingTag === tag) {
  console.error(`Ошибка: тег ${tag} уже существует.`)
  process.exit(1)
}

console.log(`Подготовка релиза ${tag} (текущая версия: v${pkg.version})...`)

const nextPkg = origPkg.replace(
  /("version"\s*:\s*")[^"]+(")/,
  `$1${nextVersion}$2`
)
const nextDefaults = origDefaults.replace(
  /(export const RELEASE_NOTES\s*=\s*\{\s*version:\s*')[^']+(')/,
  `$1${nextVersion}$2`
)

if (nextPkg === origPkg || nextDefaults === origDefaults) {
  console.error('Ошибка: не удалось обновить версию в package.json или src/shared/defaults.ts.')
  process.exit(1)
}

try {
  writeFileSync(pkgPath, nextPkg, 'utf8')
  writeFileSync(defaultsPath, nextDefaults, 'utf8')

  run('npm run lint')
  run('npm run typecheck')
  run('npm test')
  run('npm run build')

  if (dryRun) {
    console.log(`\n[dry-run] Проверки пройдены. Откатываю временную правку версии ${tag}.`)
    writeFileSync(pkgPath, origPkg, 'utf8')
    writeFileSync(defaultsPath, origDefaults, 'utf8')
    process.exit(0)
  }

  run('git add package.json src/shared/defaults.ts')
  run(`git commit -m "chore(release): ${tag}"`)
  run(`git tag ${tag}`)
  run('git push origin main')
  run(`git push origin ${tag}`)

  console.log(`\nРелиз ${tag} отправлен на GitHub!`)
  console.log('Сборка и публикация: https://github.com/ShockArtur/Pulse-Overlay/actions')
} catch (error) {
  console.error('\nРелиз прерван с ошибкой:', error instanceof Error ? error.message : error)
  try {
    writeFileSync(pkgPath, origPkg, 'utf8')
    writeFileSync(defaultsPath, origDefaults, 'utf8')
  } catch {
    // Ignore restore failure.
  }
  process.exit(1)
}
