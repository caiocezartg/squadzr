import { describe, expect, it } from 'vitest'
import type { DiscordNotice } from '@domain/services/discord-notice-sender.interface'
import { discordNoticeText } from './discord-notice-text'

const APP_URL = 'https://squadzr.app'
const squad = { squadName: 'Ranked night', gameName: 'VALORANT' }
const ready: DiscordNotice = {
  type: 'room_ready',
  ...squad,
  discordLink: 'https://discord.gg/abc-123',
}

const text = (notice: DiscordNotice, locale: 'en' | 'pt-BR' = 'en') =>
  discordNoticeText(notice, locale, APP_URL)
const closedBecause = (reason: string) => text({ type: 'room_closed_by_admin', ...squad, reason })
const closedNamed = (squadName: string) => text({ type: 'room_closed', ...squad, squadName })

describe('discordNoticeText', () => {
  it.each<[DiscordNotice, string, string]>([
    [
      { type: 'notices_enabled' },
      'Squadzr notices are on. You will get a message here when your squad completes, when it is closed, or when you become its owner.',
      'Os avisos do Squadzr estão ligados. Você vai receber uma mensagem aqui quando seu squad completar, quando ele for fechado ou quando você virar o dono dele.',
    ],
    [
      ready,
      'Your squad **Ranked night** (VALORANT) is complete! Join the call: https://discord.gg/abc-123',
      'Seu squad **Ranked night** (VALORANT) completou! Entre na call: https://discord.gg/abc-123',
    ],
    [
      { type: 'host_transferred', ...squad, squadCode: 'ABC123' },
      'You are the new owner of the squad **Ranked night** (VALORANT): https://squadzr.app/squads/ABC123',
      'Você é o novo dono do squad **Ranked night** (VALORANT): https://squadzr.app/squads/ABC123',
    ],
    [
      { type: 'room_closed', ...squad },
      'Your squad **Ranked night** (VALORANT) was closed: the owner left and nobody who stayed could take over.',
      'Seu squad **Ranked night** (VALORANT) foi fechado: o dono saiu e ninguém que ficou podia assumir.',
    ],
    [
      { type: 'room_closed_by_admin', ...squad, reason: 'Offensive name' },
      'Your squad **Ranked night** (VALORANT) was closed by Squadzr moderation. Reason: Offensive name',
      'Seu squad **Ranked night** (VALORANT) foi fechado pela moderação do Squadzr. Motivo: Offensive name',
    ],
  ])('writes $type in both languages', (notice, en, ptBR) => {
    expect(text(notice, 'en')).toBe(en)
    expect(text(notice, 'pt-BR')).toBe(ptBR)
  })

  it('escapes every character Discord formats, in the Squad name and in the reason', () => {
    const typed = '\\ * _ ~ ` | > # - [ ] ( ) < : @'
    const escaped = '\\\\ \\* \\_ \\~ \\` \\| \\> \\# \\- \\[ \\] \\( \\) \\< \\: \\@'

    expect(closedNamed(typed)).toContain(`**${escaped}**`)
    expect(closedBecause(typed)).toContain(`Reason: ${escaped}`)
  })

  it('turns line breaks into spaces', () => {
    expect(closedNamed('a\r\nb\u2028c')).toContain('**a b c**')
    expect(closedBecause('first\n\n# second')).toContain('Reason: first \\# second')
  })

  it('leaves out a Squad name that contains a link, in both languages', () => {
    const notice: DiscordNotice = { ...ready, squadName: 'join evil.gg/free now' }

    expect(text(notice)).toBe(
      'Your VALORANT squad is complete! Join the call: https://discord.gg/abc-123'
    )
    expect(text(notice, 'pt-BR')).toBe(
      'Seu squad de VALORANT completou! Entre na call: https://discord.gg/abc-123'
    )
  })

  it('sends the reason with its link, as the admin wrote it', () => {
    expect(closedBecause('see squadzr.app/terms')).toContain('Reason: see squadzr.app/terms')
  })

  it('rebuilds the invite from its code, without what was typed after it', () => {
    const discordLink = 'https://discord.com/invite/abc-123?x= @everyone https://evil.example'

    expect(text({ ...ready, discordLink })).toMatch(
      /Join the call: https:\/\/discord\.gg\/abc-123$/
    )
  })

  it('says only that the Squad is complete when it has no invite', () => {
    expect(text({ ...ready, discordLink: null })).toBe(
      'Your squad **Ranked night** (VALORANT) is complete!'
    )
  })
})
