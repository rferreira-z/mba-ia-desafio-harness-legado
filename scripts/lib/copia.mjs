// Identidade e estado de UMA cópia do Balcão (clone ou worktree).
// Tudo que a subida cria fica em <raiz>/.balcao/ (ignorado pelo Git).
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const ROOT = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'))
export const STATE_DIR = path.join(ROOT, '.balcao')
export const LOG_DIR = path.join(STATE_DIR, 'logs')
export const UPLOAD_DIR = path.join(STATE_DIR, 'uploads')
const STATE_FILE = path.join(STATE_DIR, 'estado.json')

// Nome estável e único por pasta: <nome-da-pasta>-<hash do caminho>.
export const SLUG = (() => {
  const base = path.basename(ROOT).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'balcao'
  const hash = createHash('sha1').update(ROOT).digest('hex').slice(0, 6)
  return `${base.slice(0, 30)}-${hash}`
})()
export const COMPOSE_PROJECT = `balcao-${SLUG}`
export const DB_NAME = `balcao_${SLUG.replace(/-/g, '_')}`

export function readState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, 'utf8'))
  } catch {
    return {}
  }
}

export function writeState(state) {
  mkdirSync(STATE_DIR, { recursive: true })
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\n')
}

export function log(msg) {
  console.log(`[balcao] ${msg}`)
}

export function fail(msg) {
  console.error(`[balcao] ERRO: ${msg}`)
  process.exit(1)
}

export function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts })
  if (res.status !== 0) {
    fail(`comando falhou (${res.status ?? res.signal}): ${cmd} ${args.join(' ')}${opts.cwd ? ` em ${path.relative(ROOT, opts.cwd) || '.'}` : ''}`)
  }
  return res
}

export function compose(args, opts = {}) {
  return run('docker', ['compose', '-p', COMPOSE_PROJECT, '-f', path.join(ROOT, 'docker-compose.yml'), ...args], opts)
}

export function composeOutput(args, env = {}) {
  const res = spawnSync('docker', ['compose', '-p', COMPOSE_PROJECT, '-f', path.join(ROOT, 'docker-compose.yml'), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  })
  return res.status === 0 ? res.stdout.trim() : ''
}

// ---------- processos ----------

export function isAlive(pid) {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

function groupAlive(pgid) {
  try {
    process.kill(-pgid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

// Encerra o grupo de processos (npm -> node -> filhos do tsx/vite) iniciado pela subida.
export async function stopGroup(pgid) {
  if (!pgid || !groupAlive(pgid)) return false
  try {
    process.kill(-pgid, 'SIGTERM')
  } catch {
    return false
  }
  for (let i = 0; i < 50; i++) {
    if (!groupAlive(pgid)) return true
    await sleep(100)
  }
  try {
    process.kill(-pgid, 'SIGKILL')
  } catch {
    // já saiu
  }
  return true
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

// ---------- portas ----------

function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port })
    const done = (ok) => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(300, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

function canListen(host, port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', (err) => resolve(err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT'))
    server.listen({ host, port, exclusive: true }, () => server.close(() => resolve(true)))
  })
}

export async function isPortFree(port) {
  if (await canConnect('127.0.0.1', port)) return false
  if (await canConnect('::1', port)) return false
  return (await canListen('0.0.0.0', port)) && (await canListen('::', port))
}

// Portas já anotadas por outras cópias (worktrees do mesmo repositório), mesmo que estejam paradas.
export function portsReservedBySiblings() {
  const reserved = new Set()
  let out = ''
  try {
    out = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return reserved
  }
  for (const line of out.split('\n')) {
    if (!line.startsWith('worktree ')) continue
    const dir = line.slice('worktree '.length)
    let real
    try {
      real = realpathSync(dir)
    } catch {
      continue
    }
    if (real === ROOT) continue
    const file = path.join(real, '.balcao', 'estado.json')
    if (!existsSync(file)) continue
    try {
      const s = JSON.parse(readFileSync(file, 'utf8'))
      for (const p of [s.apiPort, s.webPort, s.dbPort]) if (p) reserved.add(p)
    } catch {
      // estado ilegível: ignora
    }
  }
  return reserved
}

export async function pickPort(preferred, base, taken) {
  if (preferred && !taken.has(preferred) && (await isPortFree(preferred))) return preferred
  for (let port = base; port < base + 500; port++) {
    if (taken.has(port)) continue
    if (await isPortFree(port)) return port
  }
  fail(`nenhuma porta livre a partir de ${base}`)
}

// ---------- arquivos .env ----------

export function mergeEnvFile(file, values, templateFile) {
  let lines = []
  if (existsSync(file)) lines = readFileSync(file, 'utf8').split('\n')
  else if (templateFile && existsSync(templateFile)) lines = readFileSync(templateFile, 'utf8').split('\n')
  const pending = new Map(Object.entries(values))
  lines = lines.map((line) => {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=/)
    if (m && pending.has(m[1])) {
      const v = pending.get(m[1])
      pending.delete(m[1])
      return `${m[1]}=${v}`
    }
    return line
  })
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  for (const [k, v] of pending) lines.push(`${k}=${v}`)
  writeFileSync(file, lines.join('\n') + '\n')
}

export function readEnvFile(file) {
  const out = {}
  if (!existsSync(file)) return out
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (m) out[m[1]] = m[2]
  }
  return out
}

// ---------- dependências ----------

// npm ci só quando o package-lock.json mudou desde a última instalação (respeita o lockfile como está;
// npm install reescreveria metadados do lock).
function installDeps(dir, quiet) {
  const lock = path.join(dir, 'package-lock.json')
  if (!existsSync(lock)) return
  const stamp = path.join(dir, 'node_modules', '.balcao-lock-hash')
  const hash = createHash('sha1').update(readFileSync(lock)).update(process.version).digest('hex')
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === hash) return
  ;(quiet ? console.error : console.log)(`[balcao] instalando dependências em ${path.relative(ROOT, dir) || '.'} (npm ci)...`)
  run('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir, stdio: ['ignore', quiet ? 'ignore' : 'inherit', 'inherit'] })
  writeFileSync(stamp, hash)
}

// Raiz (ferramentas dos gates), api/ e web/; gera o Prisma Client se ainda não existe.
export async function ensureDeps({ quiet = false } = {}) {
  for (const dir of [ROOT, path.join(ROOT, 'api'), path.join(ROOT, 'web')]) installDeps(dir, quiet)
  const generated = path.join(ROOT, 'api', 'node_modules', '.prisma', 'client', 'index.d.ts')
  if (!existsSync(generated)) {
    run('npx', ['prisma', 'generate'], {
      cwd: path.join(ROOT, 'api'),
      env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
      stdio: ['ignore', 'ignore', 'inherit'],
    })
  }
}
