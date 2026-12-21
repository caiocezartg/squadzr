import { useTranslations } from 'next-intl'
import { AppLink } from '@/components/layout/app-link'
import type { GamePageCrumb } from './game-page-texts'

/**
 * The link's hit area reaches 44px while the label stays 11px tall (reference, Spacing and layout),
 * without changing the layout.
 */
const LINK_CLASSES =
  'hover-fine:text-text-2 focus-visible:outline-mint relative transition-colors duration-150 ' +
  'after:absolute after:-inset-x-1 after:-inset-y-4 after:content-[""] focus-visible:outline-2 focus-visible:outline-offset-4'

/**
 * The visible trail of a Game Page, the same steps its `BreadcrumbList` names. The landing is a link
 * of the app; its games section is a plain anchor, like the footer's, so the landing opens at it.
 */
export function GameBreadcrumb({ crumbs }: { readonly crumbs: readonly GamePageCrumb[] }) {
  const t = useTranslations('games.breadcrumb')
  const [home, games, page] = crumbs

  return (
    <nav aria-label={t('label')}>
      <ol className="type-label text-muted flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        {home && (
          <li>
            <AppLink href={home.href} className={LINK_CLASSES}>
              {home.name}
            </AppLink>
          </li>
        )}
        {games && (
          <li className="flex items-center gap-2.5">
            <Separator />
            <a href={games.href} className={LINK_CLASSES}>
              {games.name}
            </a>
          </li>
        )}
        {page && (
          <li className="flex max-w-full min-w-0 items-center gap-2.5">
            <Separator />
            <span aria-current="page" className="text-text-2 min-w-0 truncate">
              {page.name}
            </span>
          </li>
        )}
      </ol>
    </nav>
  )
}

function Separator() {
  return (
    <span aria-hidden="true" className="text-faint">
      /
    </span>
  )
}
