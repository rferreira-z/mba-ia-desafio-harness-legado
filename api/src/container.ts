// Raiz de composição: liga configuração, repositórios e integrações aos serviços.
// Usada pelas duas entradas (main.ts e jobs/triage-worker.ts); as rotas recebem só os serviços.
import { env } from './config/env'
import { createAiClient } from './integrations/ai-client'
import { createDiskStorage } from './integrations/disk-storage'
import { attachmentRepository } from './repositories/attachment-repository'
import { healthRepository } from './repositories/health-repository'
import { replyRepository } from './repositories/reply-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { userRepository } from './repositories/user-repository'
import { AttachmentService } from './services/attachment-service'
import { AuthService } from './services/auth-service'
import { HealthService } from './services/health-service'
import { StatsService } from './services/stats-service'
import { SuggestionService } from './services/suggestion-service'
import { TicketService } from './services/ticket-service'
import { TriageService } from './services/triage-service'

const ai = createAiClient({ mode: env.AI_MODE, apiKey: env.OPENAI_API_KEY })
const ticketService = new TicketService(ticketRepository, replyRepository)

export const services = {
  auth: new AuthService(userRepository),
  tickets: ticketService,
  attachments: new AttachmentService(attachmentRepository, ticketService, createDiskStorage(env.UPLOAD_DIR)),
  suggestions: new SuggestionService(ticketService, userRepository, ai),
  stats: new StatsService(ticketRepository),
  health: new HealthService(healthRepository),
  triage: new TriageService(ticketRepository, ai),
}

export type Services = typeof services
