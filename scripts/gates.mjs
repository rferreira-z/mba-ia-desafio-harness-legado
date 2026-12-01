// Gates do Balcão: roda TODAS as verificações (em paralelo, sem parar na primeira falha)
// e termina com uma linha por violação: "<ID> <arquivo>[:linha] <detalhe>".
// Uso: npm run gates            (todas)
//      npm run gates -- G1 G2   (só essas regras; o hook de pre-commit usa todas)
// Detalhe de cada regra: docs/gates.md
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ROOT, ensureDeps } from './lib/copia.mjs'

const RULES = {
  G1: 'tipos (tsc) em api/ e web/',
  G2: 'lint (ESLint) sem erro nem aviso em api/ e web/',
  G3: 'testes unitários da API (vitest)',
  G4: 'api/src/http/ não importa @prisma/client nem api/src/repositories/',
  G5: 'process.env só em api/src/config/; import.meta.env só em web/src/config/',
  G6: 'api/src/services/ não importa express, multer nem api/src/http/ (nem tipo)',
  G7: 'openai só em api/src/integrations/',
  G8: 'web/ não importa nada de api/ (nem tipo)',
  G9: 'sem import circular em api/src/ e web/src/',
  G10: 'sem arquivo, export ou dependência sem uso (knip)',
  G11: 'sem endereço fixo (host, URL, /tmp) fora de config/',
  G12: '@prisma/client só em api/src/repositories/',
  G13: 'no front, HTTP só em web/src/api/client.ts',
}

const ESLINT_RULE_GATE = {
  'balcao/env-so-no-config': 'G5',
  'balcao/sem-endereco-fixo': 'G11',
  'balcao/http-so-no-cliente': 'G13',
}

const selected = new Set(process.argv.slice(2).filter((a) => /^G\d+$/.test(a)))
const wants = (...ids) => selected.size === 0 || ids.some((id) => selected.has(id))

const bin = (dir, name) => path.join(ROOT, dir, 'node_modules', '.bin', name)
const rel = (p) => path.relative(ROOT, path.resolve(ROOT, p)).split(path.sep).join('/')
const tmp = mkdtempSync(path.join(tmpdir(), 'balcao-gates-'))

function exec(cmd, args, cwd = ROOT) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', (err) => resolve({ code: 127, stdout, stderr: stderr + String(err) }))
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }))
  })
}

function firstLine(text) {
  return (text || '').trim().split('\n').find(Boolean)?.slice(0, 200) || 'sem saída'
}

// Se a ferramenta falhou sem produzir violação legível, isso também reprova (nunca "passa calado").
function toolFailure(id, what, res) {
  return [{ id, file: what, detail: `a ferramenta falhou (código ${res.code}): ${firstLine(res.stderr || res.stdout)}` }]
}

// ---------- G1: tsc ----------
async function typecheck(dir, project) {
  const res = await exec(bin(dir, 'tsc'), ['--noEmit', '-p', project, '--pretty', 'false'], path.join(ROOT, dir))
  const out = []
  for (const line of (res.stdout + res.stderr).split('\n')) {
    const m = line.match(/^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/)
    if (m) out.push({ id: 'G1', file: `${rel(path.join(dir, m[1]))}:${m[2]}`, detail: `${m[4]} ${m[5]}` })
    else if (/error TS\d+/.test(line)) out.push({ id: 'G1', file: `${dir}/${project}`, detail: line.trim() })
  }
  if (res.code !== 0 && out.length === 0) return toolFailure('G1', `${dir}/${project}`, res)
  return out
}

// ---------- G2, G5, G11, G13: ESLint ----------
async function lint() {
  const res = await exec(bin('.', 'eslint'), ['api', 'web', '--format', 'json', '--max-warnings', '0'])
  let results
  try {
    results = JSON.parse(res.stdout)
  } catch {
    return toolFailure('G2', 'eslint', res)
  }
  const out = []
  for (const r of results) {
    for (const m of r.messages) {
      const id = ESLINT_RULE_GATE[m.ruleId] || 'G2'
      const level = m.severity === 1 ? 'aviso' : 'erro'
      out.push({ id, file: `${rel(r.filePath)}:${m.line ?? 0}`, detail: `${m.ruleId || 'parse'} (${level}): ${m.message.replace(/^G\d+: /, '')}` })
    }
  }
  if (res.code !== 0 && out.length === 0) return toolFailure('G2', 'eslint', res)
  return out
}

// ---------- G3: vitest ----------
async function unitTests() {
  const report = path.join(tmp, 'vitest.json')
  const res = await exec(bin('api', 'vitest'), ['run', '--reporter=json', `--outputFile=${report}`], path.join(ROOT, 'api'))
  if (!existsSync(report)) return toolFailure('G3', 'api (vitest)', res)
  const data = JSON.parse(readFileSync(report, 'utf8'))
  const out = []
  for (const file of data.testResults || []) {
    const failed = (file.assertionResults || []).filter((a) => a.status === 'failed')
    if (file.status === 'failed' || failed.length > 0) {
      const names = failed.map((a) => a.title).join('; ')
      out.push({ id: 'G3', file: rel(file.name), detail: names ? `falhou: ${names}` : `não rodou: ${firstLine(file.message)}` })
    }
  }
  if (data.numTotalTests === 0 && out.length === 0) out.push({ id: 'G3', file: 'api/src', detail: 'nenhum teste unitário encontrado' })
  if (res.code !== 0 && out.length === 0) return toolFailure('G3', 'api (vitest)', res)
  return out
}

// ---------- G4, G6, G7, G8, G9, G12: dependency-cruiser ----------
async function dependencies() {
  const res = await exec(bin('.', 'depcruise'), ['api', 'web', '--config', '.dependency-cruiser.cjs', '--output-type', 'json'])
  let data
  try {
    data = JSON.parse(res.stdout)
  } catch {
    return toolFailure('G4', 'dependency-cruiser', res)
  }
  const out = []
  for (const v of data.summary?.violations || []) {
    const id = v.rule?.name || 'G?'
    if (v.cycle?.length) {
      const chain = [v.from, ...v.cycle.map((c) => (typeof c === 'string' ? c : c.name))]
      out.push({ id, file: v.from, detail: `ciclo: ${chain.join(' -> ')}` })
    } else {
      out.push({ id, file: v.from, detail: `importa ${v.to}` })
    }
  }
  if (res.code !== 0 && out.length === 0 && !data.summary) return toolFailure('G4', 'dependency-cruiser', res)
  return out
}

// ---------- G10: knip ----------
const KNIP_KINDS = {
  files: 'arquivo sem uso',
  exports: 'export sem uso',
  types: 'export de tipo sem uso',
  nsExports: 'export sem uso (namespace)',
  nsTypes: 'export de tipo sem uso (namespace)',
  enumMembers: 'membro de enum sem uso',
  duplicates: 'export duplicado',
  dependencies: 'dependência sem uso',
  devDependencies: 'dependência de desenvolvimento sem uso',
  optionalPeerDependencies: 'peer dependency sem uso',
  unlisted: 'dependência usada mas não declarada',
  unresolved: 'import não resolvido',
  binaries: 'binário não declarado',
}

async function unused(dir) {
  const res = await exec(bin('.', 'knip'), ['--directory', dir, '--reporter', 'json', '--no-progress'])
  let data
  try {
    data = JSON.parse(res.stdout)
  } catch {
    return toolFailure('G10', `${dir} (knip)`, res)
  }
  const out = []
  for (const issue of data.issues || []) {
    const file = `${dir}/${issue.file}`
    for (const [kind, label] of Object.entries(KNIP_KINDS)) {
      for (const item of issue[kind] || []) {
        if (kind === 'files') {
          out.push({ id: 'G10', file, detail: label })
          continue
        }
        const name = Array.isArray(item) ? item.map((i) => i.name).join(', ') : item.name
        const where = item.line ? `${file}:${item.line}` : file
        out.push({ id: 'G10', file: where, detail: `${label}: ${name}` })
      }
    }
  }
  if (res.code !== 0 && out.length === 0) return toolFailure('G10', `${dir} (knip)`, res)
  return out
}

// ---------- orquestração ----------
async function main() {
  const t0 = Date.now()
  await ensureDeps({ quiet: true })

  const checks = []
  const add = (ids, label, fn) => wants(...ids) && checks.push({ ids, label, run: fn })
  add(['G1'], 'tsc api', () => typecheck('api', 'tsconfig.json'))
  add(['G1'], 'tsc web', () => typecheck('web', 'tsconfig.json'))
  add(['G1'], 'tsc web (vite.config)', () => typecheck('web', 'tsconfig.node.json'))
  add(['G2', 'G5', 'G11', 'G13'], 'eslint', lint)
  add(['G3'], 'vitest api', unitTests)
  add(['G4', 'G6', 'G7', 'G8', 'G9', 'G12'], 'dependency-cruiser', dependencies)
  add(['G10'], 'knip api', () => unused('api'))
  add(['G10'], 'knip web', () => unused('web'))

  const results = await Promise.all(
    checks.map(async (c) => {
      const start = Date.now()
      const violations = await c.run().catch((err) => [{ id: c.ids[0], file: c.label, detail: `erro ao rodar: ${err.message}` }])
      return { ...c, violations, ms: Date.now() - start }
    }),
  )
  rmSync(tmp, { recursive: true, force: true })

  let all = results.flatMap((r) => r.violations)
  if (selected.size) all = all.filter((v) => selected.has(v.id) || !RULES[v.id])

  console.log('Gates do Balcão')
  for (const r of results) console.log(`  ${r.label.padEnd(24)} ${(r.ms / 1000).toFixed(1).padStart(5)}s`)
  console.log('')
  const ids = Object.keys(RULES).filter((id) => selected.size === 0 || selected.has(id))
  for (const id of ids) {
    const n = all.filter((v) => v.id === id).length
    console.log(`  ${n === 0 ? 'ok  ' : 'FALHA'} ${id.padEnd(4)} ${RULES[id]}${n ? ` (${n})` : ''}`)
  }
  console.log('')

  if (all.length === 0) {
    console.log(`Gates passaram (${((Date.now() - t0) / 1000).toFixed(1)}s).`)
    return
  }
  const order = (id) => Number(id.slice(1)) || 99
  all.sort((a, b) => order(a.id) - order(b.id) || a.file.localeCompare(b.file))
  console.log(`Violações (${all.length}) — como corrigir cada regra: docs/gates.md`)
  for (const v of all) console.log(`${v.id} ${v.file} ${v.detail}`.replace(/\s+/g, ' ').trim())
  process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
