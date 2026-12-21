/**
 * The About page (#212): `/about` and `/pt-br/about`, one page that states plainly what Squadzr is, in
 * the language of its URL and in the server HTML. Every fact it states is pinned here in both
 * languages, against the API contract where the client can read it and against the server's limits
 * otherwise, so an AI assistant or a search result quoting the page quotes the truth.
 */

import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoomInputSchema, roomCodeParamSchema } from '@squadzr/schemas'
import AboutRoute, { generateMetadata as aboutMetadata } from '@/app/(legal)/about/page'
import PortugueseAboutRoute, {
  generateMetadata as portugueseAboutMetadata,
} from '@/app/(legal)/pt-br/about/page'
import LegalLayout from '@/app/(legal)/layout'
import { ABOUT_RULES } from '@/components/about/about'
import { LEGAL_CONTACT_EMAIL } from '@/components/legal/legal'
import { PLAYER_LIMITS } from '@/features/squad-creation/create-squad-form'
import type { Locale } from '@/i18n/locales'
import en from '@/locales/en.json'
import ptBR from '@/locales/pt-BR.json'
import { ClockProvider } from '@/hooks/use-clock'
import { SessionProvider } from '@/hooks/use-session'

const MESSAGES = { en, 'pt-BR': ptBR } as const

// The request's language, which `getLocale` and `getTranslations` read on the server.
let requestLocale: Locale = 'en'

vi.mock('next-intl/server', () => ({
  getLocale: () => Promise.resolve(requestLocale),
  getTranslations: (namespace?: string) =>
    Promise.resolve(
      createTranslator({
        locale: requestLocale,
        messages: MESSAGES[requestLocale],
        namespace: namespace as never,
      })
    ),
}))

function renderIn(locale: Locale, element: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
      <ClockProvider>
        <SessionProvider initialSession={null}>{element}</SessionProvider>
      </ClockProvider>
    </NextIntlClientProvider>
  )
}

/** The server HTML of the page in `locale`, parsed, so the test reads it as a crawler does. */
function aboutDocument(locale: Locale): HTMLElement {
  const container = document.createElement('div')
  container.innerHTML = renderIn(locale, <AboutRoute />)
  return container
}

/** An element's text as a reader gets it, with the markup's line breaks and runs of spaces folded. */
function textOf(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/** Each section's title, with the text of its first paragraph: the fact the section opens with. */
function sectionOpenings(page: HTMLElement): readonly { title: string; opening: string }[] {
  return [...page.querySelectorAll('main section')].flatMap((section) => {
    const title = section.querySelector('h2')
    if (!title) return []
    return [{ title: textOf(title), opening: textOf(section.querySelector('p')) }]
  })
}

/** The rules sheet as `term: fact` lines, in order. */
function rules(page: HTMLElement): readonly string[] {
  return [...page.querySelectorAll('dl > div')].map(
    (row) => `${textOf(row.querySelector('dt'))}: ${textOf(row.querySelector('dd'))}`
  )
}

function parsePageJsonLd(html: string): {
  '@context': string
  '@graph': Array<Record<string, unknown>>
} {
  const matches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  expect(matches).toHaveLength(1)
  return JSON.parse(matches[0]![1]!) as {
    '@context': string
    '@graph': Array<Record<string, unknown>>
  }
}

const POPULAR_GAMES = [
  'League of Legends',
  'Counter-Strike 2',
  'Valorant',
  'Dota 2',
  'Fortnite',
  'Minecraft',
] as const

// Game titles like Counter-Strike 2 carry digits, so the test rejects a fixed catalog count instead.
const FIXED_GAME_COUNT =
  /\b\d+\+?\s+(?:popular\s+)?(?:multiplayer\s+)?(?:games|jogos|titles|títulos)\b/i

beforeEach(() => {
  requestLocale = 'en'
})

describe('About page content', () => {
  it('has one H1 and opens with what Squadzr is, in English', () => {
    const page = aboutDocument('en')

    expect(page.querySelectorAll('h1')).toHaveLength(1)
    expect(textOf(page.querySelector('h1'))).toBe('About Squadzr')
    expect(textOf(page.querySelector('main > section p'))).toBe(
      "Squadzr is a free web app for filling a team in multiplayer games. Players open squads, others join in real time, and when the last slot fills, the squad's Discord link opens to every member."
    )
  })

  it('has one H1 and opens with what Squadzr is, in Portuguese', () => {
    const page = aboutDocument('pt-BR')

    expect(page.querySelectorAll('h1')).toHaveLength(1)
    expect(textOf(page.querySelector('h1'))).toBe('Sobre o Squadzr')
    expect(textOf(page.querySelector('main > section p'))).toBe(
      'O Squadzr é um app web gratuito para fechar o time em jogos multiplayer. Jogadores abrem squads, outros entram em tempo real e, quando a última vaga é preenchida, o link do Discord do squad é liberado para todos os membros.'
    )
  })

  it('opens every section with its fact, in order, in English', () => {
    expect(sectionOpenings(aboutDocument('en'))).toEqual([
      {
        title: 'Who it is for',
        opening:
          'Squadzr is for players missing the rest of a team, from a duo partner to a 40-player raid. The catalog includes League of Legends, Counter-Strike 2, Valorant, Dota 2, Fortnite, Minecraft and many other multiplayer games. It comes from IGDB and keeps growing.',
      },
      {
        title: 'How it works',
        opening:
          "You sign in with Discord, find or create a squad, and get the squad's Discord link once it fills.",
      },
      // The rules open with the sheet itself; its facts are pinned below.
      { title: 'The rules', opening: '' },
      {
        title: 'Discord and IGDB',
        opening: 'Squadzr is not affiliated with, endorsed by, or sponsored by Discord Inc.',
      },
      {
        title: 'Contact',
        opening: 'Email support@squadzr.app with questions, feedback or privacy requests.',
      },
    ])
  })

  it('opens every section with its fact, in order, in Portuguese', () => {
    expect(sectionOpenings(aboutDocument('pt-BR'))).toEqual([
      {
        title: 'Para quem é',
        opening:
          'O Squadzr é para quem precisa completar o time, de uma dupla a um grupo de 40 jogadores. O catálogo tem League of Legends, Counter-Strike 2, Valorant, Dota 2, Fortnite, Minecraft e muitos outros jogos multiplayer. Ele vem do IGDB e continua crescendo.',
      },
      {
        title: 'Como funciona',
        opening:
          'Você entra com o Discord, acha ou cria um squad e recebe o link do Discord do squad quando ele completa.',
      },
      { title: 'As regras', opening: '' },
      {
        title: 'Discord e IGDB',
        opening: 'O Squadzr não é afiliado, endossado nem patrocinado pela Discord Inc.',
      },
      {
        title: 'Contato',
        opening:
          'Mande um e-mail para support@squadzr.app com dúvidas, sugestões ou pedidos de privacidade.',
      },
    ])
  })

  it('names the popular games and the IGDB catalog without promising a fixed game count', () => {
    for (const locale of ['en', 'pt-BR'] as const) {
      const audience = sectionOpenings(aboutDocument(locale))[0]?.opening ?? ''

      for (const game of POPULAR_GAMES) expect(audience).toContain(game)
      expect(audience).toContain('IGDB')
      expect(audience).not.toMatch(FIXED_GAME_COUNT)
    }
  })

  it('walks through the three steps, from Discord sign-in to the link of a full squad', () => {
    const steps = (locale: Locale) =>
      [...aboutDocument(locale).querySelectorAll('ol > li')].map((step) => ({
        title: textOf(step.querySelector('h3')),
        description: textOf(step.querySelector('p')),
      }))

    expect(steps('en')).toEqual([
      {
        title: 'Sign in with Discord',
        description: 'One click with your Discord account, with no form and no password.',
      },
      {
        title: 'Find or create a squad',
        description:
          'Search open squads by game, language or tag and join one in real time, or create your own with the invite link to your Discord voice call.',
      },
      {
        title: 'Fill the team and play',
        description:
          "When the last slot fills, the squad's Discord link opens to every member. Join the call and start the match.",
      },
    ])
    expect(steps('pt-BR')).toEqual([
      {
        title: 'Entre com o Discord',
        description: 'Um clique com a sua conta do Discord, sem formulário e sem senha.',
      },
      {
        title: 'Ache ou crie um squad',
        description:
          'Busque squads abertos por jogo, idioma ou tag e entre em um em tempo real, ou crie o seu com o link de convite da sua call no Discord.',
      },
      {
        title: 'Feche o time e jogue',
        description:
          'Quando a última vaga é preenchida, o link do Discord do squad é liberado para todos os membros. É só entrar na call e começar a partida.',
      },
    ])
  })

  it('states the rules as a term and a sentence each, in English', () => {
    expect(rules(aboutDocument('en'))).toEqual([
      'Price: Free for every player, with no paid plans.',
      'Sign-in: Discord is the only way in, with no form and no password.',
      'Squad size: 2 to 40 players per squad, chosen by whoever creates it.',
      'Squads you host: 1 open squad at a time.',
      'Open squads per player: 3 at a time, the one you host included.',
      'Squad code: 6 characters long, easy to share or type in.',
    ])
  })

  it('states the rules as a term and a sentence each, in Portuguese', () => {
    expect(rules(aboutDocument('pt-BR'))).toEqual([
      'Preço: Grátis para todo mundo, sem planos pagos.',
      'Login: Discord é o único jeito de entrar, sem formulário e sem senha.',
      'Tamanho do squad: 2 a 40 jogadores por squad, à escolha de quem cria.',
      'Squads como host: 1 squad aberto por vez.',
      'Squads abertos por jogador: 3 ao mesmo tempo, contando aquele em que você é o host.',
      'Código do squad: 6 caracteres fáceis de compartilhar ou digitar.',
    ])
  })

  it('keeps its rules in step with the API contract and the server limits', () => {
    expect(ABOUT_RULES).toHaveLength(6)

    // Squad size: what POST /api/rooms accepts, and what the create form offers.
    const maxPlayers = createRoomInputSchema.shape.maxPlayers
    expect(maxPlayers.safeParse(2).success).toBe(true)
    expect(maxPlayers.safeParse(40).success).toBe(true)
    expect(maxPlayers.safeParse(1).success).toBe(false)
    expect(maxPlayers.safeParse(41).success).toBe(false)
    expect(PLAYER_LIMITS).toEqual({ min: 2, max: 40 })

    // Squad code: what GET /api/rooms/:code accepts.
    expect(roomCodeParamSchema.safeParse({ code: 'ABC123' }).success).toBe(true)
    expect(roomCodeParamSchema.safeParse({ code: 'ABC12' }).success).toBe(false)
    expect(roomCodeParamSchema.safeParse({ code: 'ABC1234' }).success).toBe(false)

    // Squads per player: `ROOM.CREATE_LIMIT` (1) and `ROOM.JOIN_LIMIT` (3, the hosted one included) in
    // server/src/config/constants.ts, which the client cannot import; the copy above must change with them.
    const values = (messages: typeof en) =>
      ABOUT_RULES.map((rule) => /<value>(.*?)<\/value>/.exec(messages.about.rules[rule].fact)?.[1])
    expect(values(en)).toEqual(['Free', 'Discord', '2 to 40', '1', '3', '6'])
    expect(values(ptBR)).toEqual(['Grátis', 'Discord', '2 a 40', '1', '3', '6'])
  })

  it('credits IGDB with a link and gives a working contact address, in both languages', () => {
    for (const locale of ['en', 'pt-BR'] as const) {
      const page = aboutDocument(locale)
      const igdb = page.querySelector('main a[href="https://www.igdb.com"]')
      const mail = page.querySelector(`main a[href="mailto:${LEGAL_CONTACT_EMAIL}"]`)

      expect(textOf(igdb)).toBe('IGDB')
      expect(igdb).toHaveAttribute('target', '_blank')
      expect(igdb).toHaveAttribute('rel', 'noreferrer')
      expect(textOf(mail)).toBe('support@squadzr.app')
    }

    expect(textOf(aboutDocument('en').querySelector('main section:nth-of-type(5)'))).toContain(
      'Game names, covers and details come from IGDB. The games and their trademarks belong to their owners.'
    )
    expect(textOf(aboutDocument('pt-BR').querySelector('main section:nth-of-type(5)'))).toContain(
      'Nomes, capas e dados dos jogos vêm do IGDB. Os jogos e suas marcas pertencem aos respectivos donos.'
    )
  })

  it('leads to the board and back home, with its header in the language of the page', () => {
    const english = aboutDocument('en')
    const portuguese = aboutDocument('pt-BR')

    expect(english.querySelector('main a[href="/squads"]')).not.toBeNull()
    expect(textOf(english.querySelector('main a[href="/squads"]'))).toBe('Explore squads')
    expect(textOf(portuguese.querySelector('main a[href="/squads"]'))).toBe('Explorar squads')
    expect(english.querySelector('header a[aria-label="Squadzr home"]')).toHaveAttribute(
      'href',
      '/'
    )
    expect(portuguese.querySelector('header a[aria-label="Início do Squadzr"]')).toHaveAttribute(
      'href',
      '/pt-br'
    )
    expect(portuguese.querySelector('a[href="/"]')).toBeNull()
  })
})

describe('About page metadata', () => {
  it('has its own title, which names the app once, and its description in the request language', async () => {
    expect(await aboutMetadata()).toMatchObject({
      title: { absolute: 'About Squadzr' },
      description:
        'Squadzr is a free web app for filling a team in multiplayer games. Sign in with Discord, find or create a squad and get its Discord link when it fills.',
    })

    requestLocale = 'pt-BR'
    expect(await aboutMetadata()).toMatchObject({
      title: { absolute: 'Sobre o Squadzr' },
      description:
        'O Squadzr é um app web gratuito para fechar o time em jogos multiplayer. Entre com o Discord, ache ou crie um squad e receba o link do Discord quando ele completar.',
    })
  })

  it('declares a self canonical, the alternates of both languages and a preview in its language', async () => {
    const languages = {
      en: 'https://squadzr.app/about',
      'pt-BR': 'https://squadzr.app/pt-br/about',
      'x-default': 'https://squadzr.app/about',
    }
    const english = await aboutMetadata()
    expect(english.alternates).toEqual({ canonical: 'https://squadzr.app/about', languages })
    expect(english.openGraph).toMatchObject({
      title: 'About Squadzr',
      url: 'https://squadzr.app/about',
      locale: 'en_US',
    })

    requestLocale = 'pt-BR'
    const portuguese = await aboutMetadata()
    expect(portuguese.alternates).toEqual({
      canonical: 'https://squadzr.app/pt-br/about',
      languages,
    })
    expect(portuguese.openGraph).toMatchObject({
      title: 'Sobre o Squadzr',
      url: 'https://squadzr.app/pt-br/about',
      locale: 'pt_BR',
    })
    expect(portuguese.twitter).toMatchObject({ title: 'Sobre o Squadzr' })
  })

  it('serves /pt-br/about with the same page and metadata, not a copy', () => {
    expect(PortugueseAboutRoute).toBe(AboutRoute)
    expect(portugueseAboutMetadata).toBe(aboutMetadata)
  })
})

describe('About page structured data', () => {
  it('renders one JSON-LD script with the same Organization, pointing at the About page of its language', () => {
    const english = parsePageJsonLd(renderIn('en', <AboutRoute />))
    const portuguese = parsePageJsonLd(renderIn('pt-BR', <AboutRoute />))

    expect(english['@graph'].map((node) => node['@type'])).toEqual(['WebSite', 'Organization'])
    expect(english['@graph'][1]).toEqual({
      '@type': 'Organization',
      '@id': 'https://squadzr.app/#organization',
      name: 'Squadzr',
      url: 'https://squadzr.app',
      logo: 'https://squadzr.app/squadzr-logo.svg',
      sameAs: [],
      mainEntityOfPage: 'https://squadzr.app/about',
    })
    expect(portuguese['@graph'][0]).toMatchObject({ '@type': 'WebSite', inLanguage: 'pt-BR' })
    expect(portuguese['@graph'][1]).toMatchObject({
      '@id': 'https://squadzr.app/#organization',
      mainEntityOfPage: 'https://squadzr.app/pt-br/about',
    })
  })
})

/**
 * The legal layout, which the About page shares, in the server HTML of a request in `locale`. The
 * layout is an async server component (it reads the request's language for LocaleSync), so it is
 * awaited first, with the request in the same language as the render.
 */
async function renderLegalLayoutIn(locale: Locale, children: ReactNode): Promise<string> {
  requestLocale = locale
  return renderIn(locale, await LegalLayout({ children }))
}

describe('About link in the footer', () => {
  it('links the About page in the language of the page, under the legal and About pages too', async () => {
    const english = await renderLegalLayoutIn('en', 'page')
    const portuguese = await renderLegalLayoutIn('pt-BR', 'página')

    expect(english).toMatch(/<a[^>]*href="\/about"[^>]*>About Squadzr<\/a>/)
    expect(portuguese).toMatch(/<a[^>]*href="\/pt-br\/about"[^>]*>Sobre o Squadzr<\/a>/)
    expect(portuguese).not.toContain('href="/about"')
  })

  it('keeps the outlined wordmark, whose glyphs rise over the last row of links, from taking their clicks', async () => {
    const footer = document.createElement('div')
    footer.innerHTML = await renderLegalLayoutIn('en', 'page')
    const wordmark = [...footer.querySelectorAll('footer [aria-hidden="true"]')].find(
      (element) => element.textContent === 'Squadzr'
    )

    expect(wordmark).toHaveClass('pointer-events-none')
  })
})
