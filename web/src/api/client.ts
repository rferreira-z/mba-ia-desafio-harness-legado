import { API_URL } from '../config/env'

class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

function getToken() {
  return localStorage.getItem('token')
}

// Requisição crua: prefixa a URL da API + /api e manda o token. Devolve a Response sem tratar o status.
// O header vai sempre como `Bearer ${token}` (mesmo sem token), como faziam o upload e o download de anexo.
export function apiRequest(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API_URL}/api${path}`, {
    ...init,
    headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${getToken()}` },
  })
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers as Record<string, string>) }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (options.body && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json'

  const res = await fetch(`${API_URL}/api${path}`, { ...options, headers })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null

  if (!res.ok) {
    if (res.status === 401 && token) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
    }
    throw new ApiError(res.status, data?.error || 'error', data?.message || 'Erro inesperado')
  }
  return data as T
}
