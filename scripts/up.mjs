// Sobe o Balcão inteiro (Postgres, migrations, seed, API, worker e front) para ESTA cópia.
// Idempotente: rodar de novo sem derrubar reinicia os processos desta cópia e mantém portas e dados.
// Uso: npm run up
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import {
  COMPOSE_PROJECT,
  DB_NAME,
  LOG_DIR,
  ROOT,
  SLUG,
  UPLOAD_DIR,
  compose,
  composeOutput,
  fail,
  isAlive,
  log,
  mergeEnvFile,
  pickPort,
  portsReservedBySiblings,
  readEnvFile,
  readState,
  run,
  sleep,
  stopGroup,
  writeState,
} from './lib/copia.mjs'

const API_DIR = path.join(ROOT, 'api')
const WEB_DIR = path.join(ROOT, 'web')
const API_ENV = path.join(API_DIR, '.env')
const WEB_ENV = path.join(WEB_DIR, '.env.local')

function checkPrereqs() {
  const major = Number(process.versions.node.split('.')[0])
  if (major < 22) fail(`Node.js 22 ou superior é necessário (atual: ${process.versions.node})`)
  const docker = spawnSync('docker', ['info', '--format', '{{.ServerVersion}}'], { encoding: 'utf8' })
  if (docker.status !== 0) fail('Docker não está respondendo. Abra o Docker e rode de novo.')
  const composeV = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' })
  if (composeV.status !== 0) fail('`docker compose` (v2) não encontrado.')
}

// npm ci só quando o package-lock.json mudou desde a última instalação (respeita o lockfile como está).
function installDeps(dir) {
  const lock = path.join(dir, 'package-lock.json')
  if (!existsSync(lock)) return
  const stamp = path.join(dir, 'node_modules', '.balcao-lock-hash')
  const hash = createHash('sha1').update(readFileSync(lock)).update(process.version).digest('hex')
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === hash) return
  log(`instalando dependências em ${path.relative(ROOT, dir) || '.'} (npm ci)...`)
  run('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir })
  writeFileSync(stamp, hash)
}

// Ambiente dos processos filhos: sem as variáveis que os .env desta cópia definem,
// para que um PORT/DATABASE_URL exportado no shell não "vaze" de uma cópia para outra.
function childEnv() {
  const env = { ...process.env }
  for (const key of [...Object.keys(readEnvFile(API_ENV)), ...Object.keys(readEnvFile(WEB_ENV))]) delete env[key]
  return env
}

function startDetached(name, cwd, args) {
  const out = openSync(path.join(LOG_DIR, `${name}.log`), 'w')
  const child = spawn('npm', args, { cwd, detached: true, stdio: ['ignore', out, out], env: childEnv() })
  child.unref()
  return child.pid
}

function tail(name, lines = 20) {
  try {
    return readFileSync(path.join(LOG_DIR, `${name}.log`), 'utf8').trim().split('\n').slice(-lines).join('\n')
  } catch {
    return '(sem log)'
  }
}

async function httpOk(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) })
    return res.ok
  } catch {
    return false
  }
}

async function waitFor(what, pid, logName, check, timeoutMs = 90000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await check()) return
    if (!isAlive(pid)) fail(`${what} morreu durante a subida. Últimas linhas de .balcao/logs/${logName}.log:\n${tail(logName)}`)
    await sleep(500)
  }
  fail(`${what} não respondeu em ${timeoutMs / 1000}s. Veja .balcao/logs/${logName}.log:\n${tail(logName)}`)
}

async function main() {
  checkPrereqs()
  mkdirSync(LOG_DIR, { recursive: true })
  mkdirSync(UPLOAD_DIR, { recursive: true })
  const state = readState()

  // 1. Re-subida: encerra os processos que a subida anterior DESTA cópia deixou.
  for (const name of ['web', 'worker', 'api']) {
    if (state.pids?.[name] && (await stopGroup(state.pids[name]))) log(`processo anterior encerrado: ${name}`)
  }
  state.pids = {}

  // 2. Portas: reaproveita as desta cópia se ainda livres; evita as de outras worktrees.
  const taken = portsReservedBySiblings()
  const runningDb = composeOutput(['port', 'db', '5432'], { BALCAO_DB_PORT: String(state.dbPort || 5432), BALCAO_DB_NAME: DB_NAME })
  const runningDbPort = Number(runningDb.split(':').pop()) || 0
  state.dbPort = runningDbPort || (await pickPort(state.dbPort, 55432, taken))
  taken.add(state.dbPort)
  state.apiPort = await pickPort(state.apiPort, 4000, taken)
  taken.add(state.apiPort)
  state.webPort = await pickPort(state.webPort, 5173, taken)
  state.slug = SLUG
  writeState(state)

  const apiUrl = `http://localhost:${state.apiPort}`
  const webUrl = `http://localhost:${state.webPort}`
  const databaseUrl = `postgresql://balcao:balcao@127.0.0.1:${state.dbPort}/${DB_NAME}`

  // 3. Configuração desta cópia (arquivos ignorados pelo Git).
  mergeEnvFile(
    API_ENV,
    {
      DATABASE_URL: databaseUrl,
      DATABASE_URL_TEST: `postgresql://balcao:balcao@127.0.0.1:${state.dbPort}/${DB_NAME}_test`,
      PORT: state.apiPort,
      WEB_ORIGIN: webUrl,
      UPLOAD_DIR,
    },
    path.join(API_DIR, '.env.example'),
  )
  mergeEnvFile(WEB_ENV, { WEB_PORT: state.webPort, VITE_API_URL: apiUrl })

  // 4. Dependências.
  installDeps(ROOT)
  installDeps(API_DIR)
  installDeps(WEB_DIR)

  // 5. Banco desta cópia: um container Postgres próprio (projeto compose balcao-<copia>).
  log(`subindo Postgres (${COMPOSE_PROJECT}) na porta ${state.dbPort}...`)
  compose(['up', '-d', '--wait'], { env: { ...process.env, BALCAO_DB_PORT: String(state.dbPort), BALCAO_DB_NAME: DB_NAME } })

  // 6. Prisma: client, migrations e seed (idempotente).
  const apiEnv = { ...childEnv(), DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' }
  run('npx', ['prisma', 'generate'], { cwd: API_DIR, env: apiEnv, stdio: ['ignore', 'ignore', 'inherit'] })
  run('npx', ['prisma', 'migrate', 'deploy'], { cwd: API_DIR, env: apiEnv, stdio: ['ignore', 'ignore', 'inherit'] })
  run('npm', ['run', '--silent', 'seed'], { cwd: API_DIR, env: childEnv() })

  // 7. Hook do Git (pre-commit roda os gates). Vale para todas as worktrees do repositório.
  if (existsSync(path.join(ROOT, '.githooks')) && existsSync(path.join(ROOT, '.git'))) {
    spawnSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: ROOT })
  }

  // 8. Processos: cada um no seu grupo, para que `npm run down` encerre a árvore inteira.
  state.pids.api = startDetached('api', API_DIR, ['run', 'dev'])
  state.pids.worker = startDetached('worker', API_DIR, ['run', 'worker'])
  state.pids.web = startDetached('web', WEB_DIR, ['run', 'dev'])
  writeState(state)

  await waitFor('A API', state.pids.api, 'api', () => httpOk(`http://127.0.0.1:${state.apiPort}/api/health`))
  await waitFor('O front', state.pids.web, 'web', () => httpOk(webUrl))
  await waitFor('O worker', state.pids.worker, 'worker', async () => tail('worker', 50).includes('worker de triagem rodando'), 60000)

  console.log(`
Balcão no ar — cópia ${SLUG}
  Front:    ${webUrl}
  API:      ${apiUrl}   (saúde: ${apiUrl}/api/health)
  Banco:    ${databaseUrl}   (container do projeto ${COMPOSE_PROJECT})
  Anexos:   ${UPLOAD_DIR}
  Worker:   pid ${state.pids.worker}, triagem em modo ${readEnvFile(API_ENV).AI_MODE || 'fake'}
  Logs:     ${LOG_DIR}
  Derrubar: npm run down
`)
}

main().catch((err) => fail(err.stack || String(err)))
