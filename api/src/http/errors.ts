import { NextFunction, Request, Response } from 'express'
import { DomainError, DomainErrorCode } from '../domain/errors'

// Tradução de erro de domínio → status HTTP. É o único lugar que conhece os status.
const STATUS_BY_CODE: Record<DomainErrorCode, number> = {
  validation_error: 422,
  forbidden: 403,
  not_found: 404,
  invalid_transition: 409,
  file_too_large: 413,
  unsupported_type: 415,
  email_taken: 409,
  invalid_credentials: 401,
  unauthorized: 401,
}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next)
  }
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: 'not_found', message: 'Rota não encontrada' })
}

function hasProp<K extends string>(err: unknown, key: K): err is Record<K, unknown> {
  return typeof err === 'object' && err !== null && key in err
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof DomainError) {
    return res.status(STATUS_BY_CODE[err.code]).json({ error: err.code, message: err.message })
  }
  if (hasProp(err, 'name') && err.name === 'MulterError') {
    return res.status(422).json({ error: 'validation_error', message: hasProp(err, 'message') ? err.message : '' })
  }
  if (hasProp(err, 'type') && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'bad_request', message: 'JSON inválido' })
  }
  console.log('erro inesperado', err)
  res.status(500).json({ error: 'internal_error', message: 'Erro interno' })
}
