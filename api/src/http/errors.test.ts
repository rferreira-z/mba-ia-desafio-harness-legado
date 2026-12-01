import { describe, expect, it } from 'vitest'
import type { Request, Response } from 'express'
import { errorHandler } from './errors'
import { DomainError, DomainErrorCode } from '../domain/errors'

function fakeResponse() {
  const res = { statusCode: 0, body: undefined as unknown }
  const api = {
    status(code: number) {
      res.statusCode = code
      return api
    },
    json(body: unknown) {
      res.body = body
      return api
    },
  }
  return { res, api: api as unknown as Response }
}

function handle(err: unknown) {
  const { res, api } = fakeResponse()
  errorHandler(err, {} as Request, api, () => undefined)
  return res
}

// Contrato da API: o status de cada código de erro não pode mudar.
const expected: Record<DomainErrorCode, number> = {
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

describe('errorHandler', () => {
  for (const [code, status] of Object.entries(expected)) {
    it(`responde ${status} para ${code}`, () => {
      const res = handle(new DomainError(code as DomainErrorCode, 'mensagem'))
      expect(res.statusCode).toBe(status)
      expect(res.body).toEqual({ error: code, message: 'mensagem' })
    })
  }

  it('responde 422 para erro do multer', () => {
    expect(handle(Object.assign(new Error('Unexpected field'), { name: 'MulterError' }))).toEqual({
      statusCode: 422,
      body: { error: 'validation_error', message: 'Unexpected field' },
    })
  })

  it('responde 400 para JSON inválido', () => {
    expect(handle(Object.assign(new Error('x'), { type: 'entity.parse.failed' })).statusCode).toBe(400)
  })
})
