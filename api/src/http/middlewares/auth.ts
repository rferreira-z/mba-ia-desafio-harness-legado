import { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { CurrentUser, Role } from '../../domain/ticket'

const userKey = Symbol('currentUser')
type WithUser = Request & { [userKey]?: CurrentUser }

// Usuário autenticado por requireAuth. Chamar numa rota sem requireAuth é erro de programação.
export function currentUser(req: Request): CurrentUser {
  const user = (req as WithUser)[userKey]
  if (!user) throw new Error('currentUser() usado em rota sem requireAuth')
  return user
}

export function createAuth(secret: string) {
  function signToken(user: { id: string; role: string }) {
    return jwt.sign({ sub: user.id, role: user.role }, secret, { expiresIn: '8h' })
  }

  function requireAuth(req: Request, res: Response, next: NextFunction) {
    const header = req.headers.authorization
    if (!header || !header.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'unauthorized', message: 'Token ausente' })
    }
    try {
      const payload = jwt.verify(header.slice(7), secret) as jwt.JwtPayload
      ;(req as WithUser)[userKey] = { id: String(payload.sub), role: payload.role as Role }
      next()
    } catch {
      return res.status(401).json({ error: 'unauthorized', message: 'Token inválido' })
    }
  }

  function requireRole(...roles: string[]) {
    return (req: Request, res: Response, next: NextFunction) => {
      const user = (req as WithUser)[userKey]
      if (!user || !roles.includes(user.role)) {
        return res.status(403).json({ error: 'forbidden', message: 'Sem permissão' })
      }
      next()
    }
  }

  return { signToken, requireAuth, requireRole }
}

export type Auth = ReturnType<typeof createAuth>
