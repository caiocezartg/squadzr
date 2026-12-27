import { describe, expect, it } from 'vitest'
import type { DiscordNotice } from '@domain/services/discord-notice-sender.interface'
import { discordNoticeCard } from './discord-notice-card'

const APP_URL = 'https://squadzr.app'
const GAME_ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6'
const COVER = 'https://images.igdb.com/valorant.jpg'
const INVITE = 'https://discord.gg/abc-123'
const MINT = 0x00ffa2
const GREY = 0x5a5f6a

const squad = { squadName: 'Ranked night', gameName: 'Valorant' }
const live = { ...squad, squadCode: 'ABC123' }
const closed = { ...squad, gameCoverUrl: COVER }
const preview = { gameId: GAME_ID, filled: 5, total: 5, language: 'pt-br' as const }

const READY = { type: 'room_ready', ...live, preview, discordLink: INVITE } as const
const TRANSFERRED = {
  type: 'host_transferred',
  ...live,
  preview: { ...preview, filled: 2 },
} as const
const CLOSED = { type: 'room_closed', ...closed } as const
const CLOSED_BY_ADMIN = {
  type: 'room_closed_by_admin',
  ...closed,
  reason: 'Offensive name',
} as const

const card = (notice: DiscordNotice, locale: 'en' | 'pt-BR' = 'pt-BR') =>
  discordNoticeCard(notice, locale, APP_URL)
const embedOf = (notice: DiscordNotice, locale?: 'en' | 'pt-BR') => card(notice, locale).embeds[0]
const row = (...buttons: [label: string, url: string][]) => [
  { type: 1, components: buttons.map(([label, url]) => ({ type: 2, style: 5, label, url })) },
]

describe('discordNoticeCard', () => {
  it('confirms that notices are on, with no sentence above', () => {
    expect(card({ type: 'notices_enabled' })).toEqual({
      embeds: [
        {
          color: MINT,
          title: 'Avisos ligados',
          description:
            'Eu te chamo aqui quando seu squad completar, for fechado ou passar a ser seu.',
        },
      ],
      components: row(['Gerenciar avisos', `${APP_URL}/settings`]),
    })
    expect(card({ type: 'notices_enabled' }, 'en')).toEqual({
      embeds: [
        {
          color: MINT,
          title: 'Notices are on',
          description:
            "I'll message you here when your squad completes, is closed or becomes yours.",
        },
      ],
      components: row(['Manage notices', `${APP_URL}/settings`]),
    })
  })

  it('shows a completed Squad full, with its call', () => {
    const embed = {
      color: MINT,
      title: 'Ranked night',
      url: `${APP_URL}/squads/ABC123`,
      image: { url: `${APP_URL}/og/squad/v2/${GAME_ID}/5-5/pt-br.jpg` },
    }
    expect(card(READY)).toEqual({
      content: '**Seu squad completou!** Hora de entrar na call.',
      embeds: [{ ...embed, description: 'Valorant · 5 de 5 jogadores' }],
      components: row(['Entrar na call', INVITE], ['Abrir o squad', `${APP_URL}/squads/ABC123`]),
    })
    // The image stays in the language of the Squad, whoever reads the card.
    expect(card(READY, 'en')).toEqual({
      content: '**Your squad is complete!** Time to join the call.',
      embeds: [{ ...embed, description: 'Valorant · 5 of 5 players' }],
      components: row(['Join the call', INVITE], ['Open the squad', `${APP_URL}/squads/ABC123`]),
    })
  })

  it('shows an inherited Squad with the slots it has now', () => {
    const embed = {
      color: MINT,
      title: 'Ranked night',
      url: `${APP_URL}/squads/ABC123`,
      image: { url: `${APP_URL}/og/squad/v2/${GAME_ID}/2-5/pt-br.jpg` },
    }
    expect(card(TRANSFERRED)).toEqual({
      content: '**Você é o novo dono do squad.**',
      embeds: [
        {
          ...embed,
          description:
            'O dono anterior saiu porque outro squad dele completou. Agora o squad é seu.',
        },
      ],
      components: row(['Abrir o squad', `${APP_URL}/squads/ABC123`]),
    })
    expect(card(TRANSFERRED, 'en')).toEqual({
      content: '**You are the new owner of the squad.**',
      embeds: [
        {
          ...embed,
          description:
            'The previous owner left because another squad of theirs filled. The squad is yours now.',
        },
      ],
      components: row(['Open the squad', `${APP_URL}/squads/ABC123`]),
    })
  })

  it.each([
    [
      CLOSED,
      'pt-BR' as const,
      '**Seu squad foi fechado.**',
      'Valorant\nO dono saiu e ninguém que ficou podia assumir.',
      'Ver outros squads',
    ],
    [
      CLOSED,
      'en' as const,
      '**Your squad was closed.**',
      'Valorant\nThe owner left and nobody who stayed could take over.',
      'See other squads',
    ],
    [
      CLOSED_BY_ADMIN,
      'pt-BR' as const,
      '**Seu squad foi fechado pela moderação.**',
      'Valorant\n**Motivo:** Offensive name',
      'Ver outros squads',
    ],
    [
      CLOSED_BY_ADMIN,
      'en' as const,
      '**Your squad was closed by moderation.**',
      'Valorant\n**Reason:** Offensive name',
      'See other squads',
    ],
  ])(
    'shows a closed Squad with its game and no link to it: $type',
    (notice, locale, content, description, button) => {
      expect(card(notice, locale)).toEqual({
        content,
        embeds: [{ color: GREY, title: 'Ranked night', description, thumbnail: { url: COVER } }],
        components: row([button, `${APP_URL}/squads`]),
      })
    }
  )
})

describe('a card with a piece missing', () => {
  it('has no image and no player count without the image data', () => {
    const embed = embedOf({ ...READY, preview: null })

    expect(embed).not.toHaveProperty('image')
    expect(embed.description).toBe('Valorant')
    expect(embedOf({ ...TRANSFERRED, preview: null })).not.toHaveProperty('image')
  })

  it.each([
    ['more slots than an image can show', { ...preview, filled: 41, total: 41 }],
    ['no slot filled', { ...preview, filled: 0 }],
    ['more filled slots than it has', { ...preview, filled: 6 }],
    ['a game id that is no UUID', { ...preview, gameId: '../x' }],
  ])('has no image for %s', (_label, unfit) => {
    expect(embedOf({ ...READY, preview: unfit })).not.toHaveProperty('image')
  })

  it.each([
    ['none', null],
    ['a relative address', '/covers/valorant.webp'],
    ['another scheme', 'data:image/png;base64,AAAA'],
    ['an oversized address', `https://images.igdb.com/${'a'.repeat(2_048)}`],
  ])('has no thumbnail when the cover is %s', (_label, gameCoverUrl) => {
    expect(embedOf({ ...CLOSED, gameCoverUrl })).not.toHaveProperty('thumbnail')
  })

  it.each([null, 'https://example.com/abc'])('has no call button for the invite %j', (link) => {
    expect(card({ ...READY, discordLink: link }).components).toEqual(
      row(['Abrir o squad', `${APP_URL}/squads/ABC123`])
    )
  })
})

describe('text of other people in a card', () => {
  it('is escaped in the title, the game and the reason', () => {
    expect(embedOf({ ...READY, squadName: '**Ranked** @here' }).title).toBe(
      '\\*\\*Ranked\\*\\* \\@here'
    )
    expect(embedOf({ ...READY, gameName: 'Hunt: Showdown' }).description).toMatch(
      /^Hunt\\: Showdown ·/
    )
    expect(
      embedOf({ ...CLOSED_BY_ADMIN, gameName: '_x_', reason: 'one\n# [two](https://evil.example)' })
        .description
    ).toBe('\\_x\\_\n**Motivo:** one \\# \\[two\\]\\(https\\://evil.example\\)')
  })

  it.each(['join evil.gg/free now', '\u200b'])(
    'gives the title to the game for %j',
    (squadName) => {
      expect(embedOf({ ...READY, squadName }).title).toBe('Squad de Valorant')
      expect(embedOf({ ...CLOSED, squadName }, 'en').title).toBe('Valorant squad')
    }
  )

  it('never reaches the sentence', () => {
    const contents = [READY, TRANSFERRED, CLOSED, CLOSED_BY_ADMIN].map(
      (notice) => card({ ...notice, squadName: 'MARK', gameName: 'MARK' }).content
    )
    expect(contents.join()).not.toContain('MARK')
  })

  it('leaves out what was typed after the code of the invite', () => {
    const discordLink = 'https://discord.com/invite/abc-123?x= @everyone https://evil.example'

    expect(card({ ...READY, discordLink }).components[0].components[0]?.url).toBe(INVITE)
  })

  it.each(['en', 'pt-BR'] as const)('stays inside the limits of Discord in %s', (locale) => {
    // The longest the database and the contracts allow, every character doubled by its escape.
    const longest = { squadName: '*'.repeat(100), gameName: '*'.repeat(255) }
    const notices: DiscordNotice[] = [
      { ...READY, ...longest },
      { ...READY, ...longest, squadName: 'evil.gg/free' },
      { ...TRANSFERRED, ...longest },
      { ...CLOSED, ...longest },
      { ...CLOSED_BY_ADMIN, ...longest, reason: '*'.repeat(280) },
    ]

    for (const notice of notices) {
      const { title, description } = embedOf(notice, locale)
      expect(title.length).toBeLessThanOrEqual(256)
      expect(description.length).toBeLessThanOrEqual(4_096)
      expect(title.length + description.length).toBeLessThanOrEqual(6_000)
    }
    expect(embedOf(notices[4]!, locale).description).toContain('\\*'.repeat(280))
  })
})
