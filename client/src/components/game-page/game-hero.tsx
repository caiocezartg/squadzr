import type { ReactNode } from 'react'
import { LayoutGrid, Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import { CornerMarks } from '@/components/ds/corner-marks'
import { gameSquadsHref } from '@/lib/game-links'
import { cn } from '@/lib/utils'
import type { PopularGame } from '@/types'
import { GameBreadcrumb } from './game-breadcrumb'
import { GameFacts } from './game-facts'
import { isLongGameName, type GameMessageValues, type GamePageCrumb } from './game-page-texts'

/** Where the create call opens the create dialog over the board. */
const CREATE_SQUAD_HREF = '/squads?create=1'

/**
 * The game's name takes the largest size its length allows: a short name fills the line, a long one
 * steps down so it reads in a few lines at any width. The longest still break anywhere.
 */
function nameSize(name: string): string {
  if (name.length <= 12) return 'text-[clamp(56px,11.5vw,128px)] leading-[0.88]'
  if (!isLongGameName(name)) return 'text-[clamp(44px,6.8vw,96px)] leading-[0.9]'
  return 'text-[clamp(32px,4.2vw,60px)] leading-[0.96]'
}

/**
 * The game's colour behind the hero: its cover, blurred and faded into the page ground, as the Squad
 * card wears it. Decorative, and the text never sits on the sharp image.
 */
function CoverGlow({ coverUrl }: { readonly coverUrl: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <img
        src={coverUrl}
        alt=""
        decoding="async"
        className="absolute inset-x-0 -top-1/4 h-[125%] w-full scale-110 object-cover opacity-35 blur-[72px] saturate-[1.6]"
      />
      <div className="from-bg/35 via-bg/80 to-bg absolute inset-0 bg-linear-to-b" />
    </div>
  )
}

/**
 * The game's cover, framed by the mint corner marks: a 3:4 poster beside the copy from 1024px, and a
 * wide band above it below. It is decorative, since the headline names the game.
 */
function GameCover({ coverUrl }: { readonly coverUrl: string }) {
  return (
    <div className="relative max-lg:order-first">
      <CornerMarks />
      <img
        src={coverUrl}
        alt=""
        width={528}
        height={704}
        fetchPriority="high"
        decoding="async"
        className="bg-raised-2 block aspect-[5/2] w-full object-cover object-[50%_30%] sm:aspect-[3/1] lg:aspect-3/4"
      />
    </div>
  )
}

interface GameHeroProps {
  readonly entry: PopularGame
  readonly values: GameMessageValues
  readonly crumbs: readonly GamePageCrumb[]
}

/**
 * The top of a Game Page: the trail, the headline ("Find a squad for" over the game's name), the
 * lead that states the game's facts, the two calls (above the facts board, so a phone shows them
 * without scrolling) and the facts board, over the game's colour. With no Open Squad, which is the
 * usual case, the call to create one comes first.
 */
export function GameHero({ entry, values, crumbs }: GameHeroProps) {
  const t = useTranslations('games')
  const { game, openSquadCount } = entry
  const createFirst = openSquadCount === 0

  const squadsCall = (
    <Button
      key="squads"
      href={gameSquadsHref(game.name)}
      variant={createFirst ? 'secondary' : 'primary'}
      size="lg"
      full
      icon={<LayoutGrid />}
      className="py-3 text-center whitespace-normal sm:w-auto"
    >
      {t('cta.squads', { name: game.name })}
    </Button>
  )
  const createCall = (
    <Button
      key="create"
      href={CREATE_SQUAD_HREF}
      variant={createFirst ? 'primary' : 'secondary'}
      size="lg"
      full
      icon={<Plus />}
      className="sm:w-auto"
    >
      {t('cta.create')}
    </Button>
  )
  const calls: readonly ReactNode[] = createFirst
    ? [createCall, squadsCall]
    : [squadsCall, createCall]

  return (
    <section className="relative px-4 sm:px-6">
      <CoverGlow coverUrl={game.coverUrl} />
      <div className="relative mx-auto flex max-w-310 flex-col gap-6 pt-6 pb-20 sm:gap-8 sm:pt-8 sm:pb-24 lg:pt-12">
        <GameBreadcrumb crumbs={crumbs} />
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-16 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-6 sm:gap-7">
            <h1 className="font-display text-balance uppercase">
              {t.rich('title', {
                name: game.name,
                line: (chunks) => (
                  <span className="text-text-2 block text-[clamp(20px,2.4vw,32px)] leading-none font-extrabold">
                    {chunks}
                  </span>
                ),
                game: (chunks) => (
                  <span
                    className={cn(
                      'text-text mt-2.5 block font-black wrap-anywhere sm:mt-3',
                      nameSize(game.name)
                    )}
                  >
                    {chunks}
                  </span>
                ),
              })}
            </h1>
            <p className="text-text-3 max-w-[62ch] text-base/[1.65] font-medium sm:text-[17px]/[1.65]">
              {t('lead', values)}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">{calls}</div>
            <GameFacts entry={entry} />
          </div>
          <GameCover coverUrl={game.coverUrl} />
        </div>
      </div>
    </section>
  )
}
