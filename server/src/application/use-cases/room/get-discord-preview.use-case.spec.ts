import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GetDiscordPreviewUseCase } from './get-discord-preview.use-case'
import type {
  DiscordInvitePreviewOutcome,
  DiscordInvitePreviewProvider,
  DiscordServerPreview,
} from '@domain/services/discord-invite-preview-provider.interface'
import {
  createMockClock,
  createMockRoom,
  createMockRoomMember,
  createMockRoomMemberRepository,
  createMockRoomRepository,
} from '@test/mocks'

const NOW = new Date('2026-01-01T00:00:00.000Z')

const PREVIEW: DiscordServerPreview = {
  name: 'VALORANT',
  iconUrl: 'https://cdn.discordapp.com/icons/1/abc.png?size=128',
  backdropUrl: null,
  memberCount: 2_946_792,
  onlineCount: 362_025,
  expiresAt: null,
  channel: { id: '1234', name: 'Squad call', kind: 'voice' },
}

describe('GetDiscordPreviewUseCase', () => {
  let rooms: ReturnType<typeof createMockRoomRepository>
  let members: ReturnType<typeof createMockRoomMemberRepository>
  let provider: { fetch: ReturnType<typeof vi.fn<DiscordInvitePreviewProvider['fetch']>> }
  let useCase: GetDiscordPreviewUseCase

  const readyRoom = (overrides = {}) =>
    createMockRoom({
      code: 'ABC123',
      discordLink: 'https://discord.gg/valorant',
      readyAt: NOW,
      lastActivityAt: NOW,
      createdAt: NOW,
      ...overrides,
    })

  const answers = (outcome: DiscordInvitePreviewOutcome) =>
    provider.fetch.mockResolvedValue(outcome)

  beforeEach(() => {
    rooms = createMockRoomRepository()
    members = createMockRoomMemberRepository()
    provider = { fetch: vi.fn<DiscordInvitePreviewProvider['fetch']>() }
    useCase = new GetDiscordPreviewUseCase(rooms, members, createMockClock(NOW), provider)

    rooms.findByCode.mockResolvedValue(readyRoom())
    members.findByRoomAndUser.mockResolvedValue(createMockRoomMember({ userId: 'member-1' }))
  })

  it('asks Discord about the code only, not the query string or trailing path of the link', async () => {
    rooms.findByCode.mockResolvedValue(
      readyRoom({ discordLink: 'https://discord.com/invite/valorant/?event=1' })
    )
    answers({ kind: 'found', preview: PREVIEW })

    await useCase.execute({ code: 'ABC123', viewerId: 'member-1' })

    expect(provider.fetch).toHaveBeenCalledWith('valorant')
  })

  it.each([null, 'https://discord.gg/', 'https://discord.gg/../x', 'https://example.com/abc'])(
    'returns no preview, without asking Discord, for the link %j',
    async (discordLink) => {
      rooms.findByCode.mockResolvedValue(readyRoom({ discordLink }))

      await expect(useCase.execute({ code: 'ABC123', viewerId: 'member-1' })).resolves.toEqual({
        preview: null,
      })
      expect(provider.fetch).not.toHaveBeenCalled()
    }
  )
})
