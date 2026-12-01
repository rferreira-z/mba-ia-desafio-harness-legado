import { Router } from 'express'
import multer from 'multer'
import { asyncHandler } from '../errors'
import { Auth, currentUser } from '../middlewares/auth'
import { toReplyJson, toTicketJson } from '../presenters'
import { AttachmentService } from '../../services/attachment-service'
import { SuggestionService } from '../../services/suggestion-service'
import { TicketService } from '../../services/ticket-service'

type Deps = {
  tickets: TicketService
  attachments: AttachmentService
  suggestions: SuggestionService
}

// Valor de query string como texto (repetido vira "a,b", como acontecia antes com o objeto cru).
function queryText(value: unknown) {
  return value === undefined ? undefined : String(value)
}

export function ticketRoutes({ tickets, attachments, suggestions }: Deps, auth: Auth) {
  const router = Router()
  const upload = multer({ storage: multer.memoryStorage() })

  router.use(auth.requireAuth)

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const result = await tickets.list(currentUser(req), { status: queryText(req.query.status), page: queryText(req.query.page) })
      res.json({ ...result, items: result.items.map(toTicketJson) })
    }),
  )

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const ticket = await tickets.create(currentUser(req), req.body)
      res.status(201).json(toTicketJson(ticket))
    }),
  )

  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const ticket = await tickets.getDetails(currentUser(req), req.params.id)
      res.json({
        ...toTicketJson(ticket),
        replies: ticket.replies.map(toReplyJson),
        attachments: ticket.attachments,
      })
    }),
  )

  router.post(
    '/:id/assign',
    asyncHandler(async (req, res) => {
      res.json(toTicketJson(await tickets.assign(currentUser(req), req.params.id)))
    }),
  )

  router.post(
    '/:id/resolve',
    asyncHandler(async (req, res) => {
      res.json(toTicketJson(await tickets.resolve(currentUser(req), req.params.id)))
    }),
  )

  router.post(
    '/:id/replies',
    asyncHandler(async (req, res) => {
      const reply = await tickets.addReply(currentUser(req), req.params.id, req.body)
      res.status(201).json(toReplyJson(reply))
    }),
  )

  router.post(
    '/:id/attachments',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const file = req.file && {
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size,
        buffer: req.file.buffer,
      }
      const attachment = await attachments.upload(currentUser(req), req.params.id, file)
      res.status(201).json(attachment)
    }),
  )

  router.post(
    '/:id/suggest-reply',
    asyncHandler(async (req, res) => {
      res.json(await suggestions.suggestReply(currentUser(req), req.params.id))
    }),
  )

  return router
}
