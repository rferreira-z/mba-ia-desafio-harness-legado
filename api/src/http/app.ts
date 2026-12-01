import express from 'express'
import cors from 'cors'
import type { Services } from '../container'
import { createAuth } from './middlewares/auth'
import { healthRoutes } from './routes/health'
import { authRoutes } from './routes/auth'
import { ticketRoutes } from './routes/tickets'
import { attachmentRoutes } from './routes/attachments'
import { statsRoutes } from './routes/stats'
import { errorHandler, notFoundHandler } from './errors'

type AppOptions = {
  webOrigin: string
  jwtSecret: string
}

export function createApp(services: Services, options: AppOptions) {
  const app = express()
  const auth = createAuth(options.jwtSecret)

  app.use(cors({ origin: options.webOrigin }))
  app.use(express.json())

  app.use('/api/health', healthRoutes(services.health))
  app.use('/api/auth', authRoutes(services.auth, auth))
  app.use('/api/tickets', ticketRoutes(services, auth))
  app.use('/api/attachments', attachmentRoutes(services.attachments, auth))
  app.use('/api/stats', statsRoutes(services.stats, auth))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
