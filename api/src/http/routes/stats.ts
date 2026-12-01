import { Router } from 'express'
import { asyncHandler } from '../errors'
import { Auth } from '../middlewares/auth'
import { StatsService } from '../../services/stats-service'

export function statsRoutes(statsService: StatsService, auth: Auth) {
  const router = Router()

  router.get(
    '/',
    auth.requireAuth,
    auth.requireRole('admin'),
    asyncHandler(async (_req, res) => {
      res.json(await statsService.getStats())
    }),
  )

  return router
}
