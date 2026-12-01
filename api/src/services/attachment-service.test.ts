import { describe, expect, it } from 'vitest'
import { AttachmentService, FileStorage } from './attachment-service'
import { DomainError } from '../domain/errors'
import { Attachment, CurrentUser, Ticket, UploadedFile } from '../domain/ticket'
import { AttachmentRepository } from '../repositories/attachment-repository'

const ticket = { id: 't1', customerId: 'c1' } as Ticket

const fakeTickets = {
  getById: async (user: CurrentUser, id: string) => {
    if (id !== ticket.id || (user.role === 'customer' && user.id !== ticket.customerId)) {
      throw new DomainError('not_found', 'Chamado não encontrado')
    }
    return ticket
  },
}

const fakeAttachments: AttachmentRepository = {
  create: async (data) => ({ id: 'att1', createdAt: new Date(), ...data }),
  findById: async (): Promise<Attachment | null> => null,
}

const saved: string[] = []
const fakeStorage: FileStorage = {
  save: async (name) => {
    saved.push(name)
  },
  pathOf: (name) => `/uploads/${name}`,
}

const customer: CurrentUser = { id: 'c1', role: 'customer' }

function file(overrides: Partial<UploadedFile>): UploadedFile {
  return { originalName: 'a.txt', mimeType: 'text/plain', size: 10, buffer: new Uint8Array(), ...overrides }
}

describe('AttachmentService', () => {
  const service = new AttachmentService(fakeAttachments, fakeTickets, fakeStorage)

  it('exige arquivo', async () => {
    await expect(service.upload(customer, 't1', undefined)).rejects.toMatchObject({ code: 'validation_error' })
  })

  it('recusa arquivo maior que 5 MB', async () => {
    await expect(service.upload(customer, 't1', file({ size: 5 * 1024 * 1024 + 1 }))).rejects.toMatchObject({
      code: 'file_too_large',
    })
  })

  it('recusa tipo não suportado', async () => {
    await expect(service.upload(customer, 't1', file({ mimeType: 'image/gif', originalName: 'a.gif' }))).rejects.toMatchObject({
      code: 'unsupported_type',
    })
  })

  it('não deixa outro cliente enviar', async () => {
    await expect(service.upload({ id: 'c2', role: 'customer' }, 't1', file({}))).rejects.toMatchObject({ code: 'not_found' })
  })

  it('guarda o arquivo e registra o anexo', async () => {
    const attachment = await service.upload(customer, 't1', file({ originalName: 'nota.txt' }))
    expect(attachment).toMatchObject({ ticketId: 't1', uploaderId: 'c1', originalName: 'nota.txt', mimeType: 'text/plain', sizeBytes: 10 })
    expect(attachment.storedName).toMatch(/\.txt$/)
    expect(saved).toContain(attachment.storedName)
  })
})
