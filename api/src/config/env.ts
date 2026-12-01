import { z } from 'zod'

// Única leitura de process.env da API (G5). Valores vazios contam como ausentes, como no código antigo
// (`process.env.X || padrão`). Os padrões de endereço ficam AQUI e só aqui (G11).
const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((v) => (v === '' ? undefined : v), schema)

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: optional(z.coerce.number().int().positive().default(4000)),
  WEB_ORIGIN: optional(z.string().default('http://localhost:5173')),
  JWT_SECRET: optional(z.string().default('dev-secret')),
  AI_MODE: optional(z.string().default('fake')),
  OPENAI_API_KEY: optional(z.string().optional()),
  UPLOAD_DIR: optional(z.string().default('/tmp/balcao/uploads')),
  TRIAGE_INTERVAL_MS: optional(z.coerce.number().default(2000)),
})

export const env = schema.parse(process.env)

export const apiPublicUrl = `http://localhost:${env.PORT}`
