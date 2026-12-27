import { NUMBERED_GAMES } from './catalog-paging'

/** Six columns on a wide page, four on a medium one, three on a phone. */
export const CATALOG_GRID =
  'grid grid-cols-3 gap-x-3 gap-y-5.5 @xl:grid-cols-4 @xl:gap-x-3.5 @4xl:grid-cols-6'

/**
 * Five large covers, or a sideways scroll where they do not fit. The scroll clips what leaves the row,
 * so its padding leaves room for a lit card's glow and outline.
 */
export const NUMBERED_ROW =
  'mb-6.5 grid grid-cols-5 gap-3.5 scrollbar-thin @max-4xl:-mx-4 @max-4xl:snap-x @max-4xl:scroll-px-4 @max-4xl:grid-cols-[repeat(5,170px)] @max-4xl:overflow-x-auto @max-4xl:px-4 @max-4xl:pt-2 @max-4xl:pb-4 sm:@max-4xl:-mx-6 sm:@max-4xl:scroll-px-6 sm:@max-4xl:px-6 lg:@max-4xl:-mx-10 lg:@max-4xl:scroll-px-10 lg:@max-4xl:px-10'

/** The list's shape while its first page loads. */
export function GamesCatalogSkeleton({ numbered }: { readonly numbered: boolean }) {
  return (
    <div aria-hidden="true" data-testid="games-catalog-skeleton" className="animate-pulse">
      <div className="mt-6.5 mb-3.5 flex h-11 items-center">
        <div className="bg-card h-6 w-44" />
      </div>
      {numbered && (
        <div className={NUMBERED_ROW}>
          <SkeletonCards count={NUMBERED_GAMES} />
        </div>
      )}
      <div className={CATALOG_GRID}>
        <SkeletonCards count={18} />
      </div>
    </div>
  )
}

function SkeletonCards({ count }: { readonly count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <div key={index}>
      <div className="bg-card aspect-3/4" />
      <div className="bg-card mt-2.5 h-4 w-3/4" />
      <div className="bg-card mt-1.5 h-8 w-1/2" />
    </div>
  ))
}
