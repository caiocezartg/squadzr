import type { ReactNode } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import type { GameDetailsDto, GameGenreDto, Platform } from '@squadzr/schemas'
import { Tag } from '@/components/ds/tag'
import { defaultPlayers } from '@/lib/squad-size'
import type { Game } from '@/types'

/** The game modes and perspectives IGDB has today, which the messages name by slug. */
const GAME_MODES = [
  'single-player',
  'multiplayer',
  'co-operative',
  'split-screen',
  'massively-multiplayer-online-mmo',
  'battle-royale',
] as const
const PERSPECTIVES = [
  'first-person',
  'third-person',
  'bird-view-slash-isometric',
  'side-view',
  'text',
  'auditory',
  'virtual-reality',
] as const

/** Names each entry in the page's language, or as IGDB does when the messages do not know its slug. */
function translate<Slug extends string>(
  entries: readonly GameGenreDto[],
  known: readonly Slug[],
  label: (slug: Slug) => string
): readonly string[] {
  return entries.map(({ slug, name }) => {
    const knownSlug = known.find((candidate) => candidate === slug)
    return knownSlug ? label(knownSlug) : name
  })
}

/** One fact. Without a value it has no row. */
interface Fact {
  readonly id: string
  readonly label: string
  readonly value: ReactNode
}

/**
 * The game's facts, one row each: what an import read from IGDB, and the platforms, the genres and the
 * size a new Squad starts from, which the catalog always has. A fact with no data has no row. Genres keep
 * IGDB's English names in both languages, as everywhere else.
 */
export function GameFacts({
  game,
  details,
}: {
  readonly game: Game
  readonly details: GameDetailsDto | undefined
}) {
  const t = useTranslations('games')
  const listFact = (
    id: 'studios' | 'genres' | 'perspectives' | 'gameModes',
    names: readonly string[] = []
  ): Fact => ({ id, label: t(`facts.${id}`, { count: names.length }), value: names.join(', ') })

  const facts: readonly Fact[] = [
    {
      id: 'releaseDate',
      label: t('facts.releaseDate'),
      value: details?.releaseDate && <ReleaseDate date={details.releaseDate} />,
    },
    listFact('studios', details?.developers),
    listFact(
      'genres',
      game.genres.map((genre) => genre.name)
    ),
    listFact(
      'perspectives',
      translate(details?.perspectives ?? [], PERSPECTIVES, (slug) => t(`perspectives.${slug}`))
    ),
    listFact(
      'gameModes',
      translate(details?.gameModes ?? [], GAME_MODES, (slug) => t(`gameModes.${slug}`))
    ),
    {
      id: 'platforms',
      label: t('facts.platforms', { count: game.platforms.length }),
      value: game.platforms.length > 0 && <GamePlatforms platforms={game.platforms} />,
    },
    {
      id: 'squadSize',
      label: t('facts.squadSize'),
      value: t('playersExact', { count: defaultPlayers(game) }),
    },
    {
      id: 'links',
      label: t('facts.links'),
      value: (details?.links.officialSite || details?.links.steam) && (
        <GameLinks links={details.links} />
      ),
    },
  ]

  return (
    <dl className="min-w-0 self-start text-[15px]">
      {facts
        .filter((fact) => Boolean(fact.value))
        .map((fact) => (
          <div key={fact.id} className="grid grid-cols-[108px_minmax(0,1fr)] gap-x-2 py-1.75">
            <dt className="text-text-2 wrap-break-word">{fact.label}</dt>
            <dd className="font-bold wrap-break-word">{fact.value}</dd>
          </div>
        ))}
    </dl>
  )
}

/** A calendar date in UTC, written in the page's language. */
function ReleaseDate({ date }: { readonly date: string }) {
  const format = useFormatter()

  return (
    <time dateTime={date}>
      {format.dateTime(new Date(`${date}T00:00:00Z`), { dateStyle: 'long', timeZone: 'UTC' })}
    </time>
  )
}

/** The platforms as the chips a Squad card wears: each one's mark and short name. */
function GamePlatforms({ platforms }: { readonly platforms: readonly Platform[] }) {
  const t = useTranslations('platforms')

  return (
    <ul className="flex flex-wrap gap-1.5">
      {platforms.map((platform) => (
        <li key={platform} className="flex">
          <Tag variant="platform-glass" platform={platform} label={t(platform)} />
        </li>
      ))}
    </ul>
  )
}

/** The game's pages elsewhere, each in a new tab. */
function GameLinks({ links }: { readonly links: GameDetailsDto['links'] }) {
  const t = useTranslations('games.facts')
  const targets = [
    { label: t('officialSite'), href: links.officialSite },
    { label: t('steam'), href: links.steam },
  ]

  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1">
      {targets.map(
        ({ label, href }) =>
          href && (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noreferrer"
              className="hover-fine:text-mint focus-visible:outline-mint relative underline decoration-white/40 underline-offset-4 transition-colors duration-150 after:absolute after:-inset-x-1 after:-inset-y-3 focus-visible:outline-2 focus-visible:outline-offset-4"
            >
              {label}
            </a>
          )
      )}
    </span>
  )
}
