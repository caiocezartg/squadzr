import { useLocale, useTranslations } from 'next-intl'
import type { SimilarGameDto } from '@squadzr/schemas'
import { AppLink } from '@/components/layout/app-link'
import { gamePagePath, localizedPath } from '@/i18n/public-paths'

/** The covers of the games IGDB calls similar, each a link to its Game Page in the page's language. */
export function SimilarGames({ games }: { readonly games: readonly SimilarGameDto[] }) {
  const t = useTranslations('games')
  const locale = useLocale()

  return (
    <section aria-labelledby="similar-games" className="@container mt-12">
      <h2 id="similar-games" className="text-[19px] font-extrabold">
        {t('similar')}
      </h2>
      <ul className="mt-4 grid grid-cols-3 gap-2 @lg:grid-cols-5">
        {games.map((game) => (
          <li key={game.slug}>
            <AppLink
              href={localizedPath(gamePagePath(game.slug), locale)}
              className="press hover-fine:brightness-115 focus-visible:outline-mint block focus-visible:outline-3 focus-visible:outline-offset-3"
            >
              <img
                src={game.coverUrl}
                alt={game.name}
                decoding="async"
                className="bg-raised-2 aspect-3/4 w-full object-cover"
              />
            </AppLink>
          </li>
        ))}
      </ul>
    </section>
  )
}
