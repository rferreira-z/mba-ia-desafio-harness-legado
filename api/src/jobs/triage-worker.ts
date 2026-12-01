import { env } from '../config/env'
import { services } from '../container'

const interval = env.TRIAGE_INTERVAL_MS

async function loop() {
  try {
    await services.triage.runOnce()
  } catch (err) {
    console.log('erro no worker', err)
  }
  setTimeout(loop, interval)
}

console.log(`worker de triagem rodando a cada ${interval}ms`)
loop()
