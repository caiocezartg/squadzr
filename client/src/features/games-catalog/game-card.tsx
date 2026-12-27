import { useState, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { CatalogGameDto } from '@squadzr/schemas'
import { AppLink } from '@/components/layout/app-link'
import { SquadsIcon } from '@/components/icons/squad-icons'
import { gamePagePath, isGamePageSlug, localizedPath } from '@/i18n/public-paths'
import { isCatalogGenre } from './catalog-genres'

interface GameCardProps {
  readonly entry: CatalogGameDto
  /** Shown beside the name when another game of the list has the same one. */
  readonly releaseYear: number | undefined
  /** The place in the numbered row. */
  readonly rank?: number
}

/**
 * A game of the catalog: cover, name, first genre, largest Squad size and Open Squads. It links to the
 * Game Page when its slug leads there; a game whose slug belongs to another one is only shown.
 */
export function GameCard({ entry, releaseYear, rank }: GameCardProps) {
  const t = useTranslations('gamesCatalog')
  const { game, openSquadCount } = entry

  return (
    <CardFrame entry={entry}>
      <span className="relative block aspect-3/4">
        <span
          aria-hidden="true"
          className="card-lit:opacity-55 pointer-events-none absolute inset-[6%_4%_-4%] bg-cover opacity-0 blur-[22px] saturate-[1.4] transition-opacity duration-240"
          style={{ backgroundImage: `url(${JSON.stringify(game.coverUrl)})` }}
        />
        <Cover src={game.coverUrl} loading={rank === undefined ? 'lazy' : 'eager'} />
        {rank !== undefined && (
          <span
            aria-hidden="true"
            className="font-hero absolute -bottom-2.25 left-2 text-[82px] leading-none text-white [text-shadow:0_2px_18px_rgba(0,0,0,0.65)]"
          >
            {rank}
          </span>
        )}
      </span>
      <span className="mt-2.5 flex items-baseline gap-1.5 text-[13.5px] leading-[1.3] font-bold">
        <span className="truncate">{game.name}</span>
        {releaseYear !== undefined && (
          <span className="text-text-3 shrink-0 text-xs font-semibold">{releaseYear}</span>
        )}
      </span>
      <span className="flex min-h-5 items-center gap-2">
        <GenreName entry={entry} />
        {openSquadCount > 0 && <OpenSquads count={openSquadCount} />}
      </span>
      <span className="text-text-3 block truncate text-xs">
        {t('squadLimit', { count: game.maxPlayers })}
      </span>
    </CardFrame>
  )
}

/** The cover on its ground, which stays alone when the image fails. */
function Cover({ src, loading }: { readonly src: string; readonly loading: 'lazy' | 'eager' }) {
  const [failed, setFailed] = useState(false)

  return (
    <span className="bg-raised-2 relative block size-full">
      {!failed && (
        <img
          src={src}
          alt=""
          loading={loading}
          decoding="async"
          onError={() => setFailed(true)}
          className="block size-full object-cover"
        />
      )}
    </span>
  )
}

function CardFrame({
  entry: { game, isCanonicalForSlug },
  children,
}: {
  readonly entry: CatalogGameDto
  readonly children: ReactNode
}) {
  const locale = useLocale()
  if (!isCanonicalForSlug || !isGamePageSlug(game.slug)) return <div>{children}</div>

  return (
    <AppLink
      href={localizedPath(gamePagePath(game.slug), locale)}
      data-lit-card=""
      className="card-lit:z-10 focus-visible:outline-mint motion-safe:card-lit:scale-[1.02] motion-safe:hover-fine:active:scale-[0.985] relative block focus-visible:outline-2 focus-visible:outline-offset-3 motion-safe:transition-[scale] motion-safe:duration-240 motion-safe:ease-out"
    >
      {children}
    </AppLink>
  )
}

function GenreName({ entry: { game } }: { readonly entry: CatalogGameDto }) {
  const t = useTranslations('genres')
  const [genre] = game.genres

  return (
    <span className="text-text-3 min-w-0 flex-1 truncate text-xs">
      {/* A genre IGDB adds later has no translation yet, so it keeps the name the catalog sends. */}
      {genre && (isCatalogGenre(genre.slug) ? t(genre.slug) : genre.name)}
    </span>
  )
}

function OpenSquads({ count }: { readonly count: number }) {
  const t = useTranslations('ds.board')

  return (
    <span className="font-mono text-mint flex shrink-0 items-center gap-1.25 text-xs font-bold [--icon-cut:var(--color-bg)]">
      <SquadsIcon aria-hidden className="size-3.75" />
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{t('openCount', { count })}</span>
    </span>
  )
}
