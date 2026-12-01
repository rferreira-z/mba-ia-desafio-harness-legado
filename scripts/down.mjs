// Derruba tudo que `npm run up` iniciou NESTA cópia: API, worker, front e o container Postgres dela.
// Outras cópias (worktrees) não são tocadas.
// Uso: npm run down              (mantém banco e anexos para a próxima subida)
//      npm run down -- --limpar  (apaga também o volume do banco e a pasta de anexos)
import { rmSync } from 'node:fs'
import { COMPOSE_PROJECT, DB_NAME, SLUG, UPLOAD_DIR, compose, fail, log, readState, stopGroup, writeState } from './lib/copia.mjs'

async function main() {
  const purge = process.argv.includes('--limpar')
  const state = readState()

  for (const name of ['web', 'worker', 'api']) {
    const pid = state.pids?.[name]
    if (pid && (await stopGroup(pid))) log(`${name} encerrado (grupo ${pid})`)
  }
  state.pids = {}
  writeState(state)

  const args = ['down', '--remove-orphans']
  if (purge) args.push('--volumes')
  compose(args, {
    env: { ...process.env, BALCAO_DB_PORT: String(state.dbPort || 5432), BALCAO_DB_NAME: DB_NAME },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  log(`Postgres desta cópia parado (${COMPOSE_PROJECT})${purge ? ', volume apagado' : ''}`)

  if (purge) {
    rmSync(UPLOAD_DIR, { recursive: true, force: true })
    log(`anexos apagados (${UPLOAD_DIR})`)
  }
  log(`cópia ${SLUG} derrubada.`)
}

main().catch((err) => fail(err.stack || String(err)))
