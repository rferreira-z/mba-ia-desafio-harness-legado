// Erros de regra de negócio. Os serviços lançam DomainError; quem decide o status HTTP é api/src/http/errors.ts.
export type DomainErrorCode =
  | 'validation_error'
  | 'forbidden'
  | 'not_found'
  | 'invalid_transition'
  | 'file_too_large'
  | 'unsupported_type'
  | 'email_taken'
  | 'invalid_credentials'
  | 'unauthorized'

export class DomainError extends Error {
  constructor(
    public code: DomainErrorCode,
    message: string,
  ) {
    super(message)
  }
}
