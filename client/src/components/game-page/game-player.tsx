'use client'

import { useCallback, useState } from 'react'
import { Play } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { useGameMedia, type GameImage } from './game-media'

const FOCUS_CLASSES =
  'focus-visible:outline-mint focus-visible:outline-3 focus-visible:outline-offset-3'

interface GamePlayerProps {
  readonly name: string
  readonly trailerVideoId: string | null
}

/**
 * The game's player: the current image with its thumbnails and, when there is a trailer, the button that
 * puts YouTube's player in its place. Nothing is asked of YouTube before that click. While the trailer
 * plays, the thumbnails move below the frame, clear of YouTube's controls, and choosing one closes it. A
 * game without images shows its cover here instead.
 */
export function GamePlayer({ name, trailerVideoId }: GamePlayerProps) {
  const t = useTranslations('games.player')
  const { images, coverUrl, selected, select } = useGameMedia()
  const [playing, setPlaying] = useState(false)
  const image = images[selected]
  // One image needs no thumbnail, except as the way out of the trailer.
  const showThumbnails = images.length > 1 || (playing && images.length > 0)

  return (
    <div className="@container relative">
      <div className="relative aspect-video w-full overflow-hidden bg-black shadow-[0_30px_90px_rgba(0,0,0,0.55)] min-[901px]:max-h-[62svh]">
        {playing && trailerVideoId ? (
          <Trailer videoId={trailerVideoId} title={t('trailerTitle', { name })} />
        ) : (
          <>
            {image ? (
              <PlayerImage
                key={image.url}
                image={image}
                alt={t('imageAlt', { name, index: selected + 1, count: images.length })}
              />
            ) : (
              <PlayerCover coverUrl={coverUrl} alt={t('cover', { name })} />
            )}
            {/* Dark enough under the trailer button's label for white text on a white image. */}
            <div className="pointer-events-none absolute inset-x-0 top-[40%] bottom-0 bg-linear-to-b from-transparent to-black/72 to-75%" />
          </>
        )}
      </div>
      {trailerVideoId && !playing && (
        <TrailerButton label={t('watchTrailer')} onClick={() => setPlaying(true)} />
      )}
      {showThumbnails && (
        <div
          role="group"
          aria-label={t('images', { name })}
          className={cn(
            'flex justify-end gap-1 @3xl:gap-1.5',
            playing
              ? 'pt-4 max-[901px]:px-3'
              : 'absolute right-3 bottom-4 @3xl:right-5 @3xl:bottom-6'
          )}
        >
          {images.map((option, index) => (
            <Thumbnail
              key={option.url}
              image={option}
              label={t('image', { index: index + 1, count: images.length })}
              current={index === selected && !playing}
              onSelect={() => {
                setPlaying(false)
                select(index)
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** The large image, over its own thumbnail while it loads, so a change of image never shows an empty frame. */
function PlayerImage({ image, alt }: { readonly image: GameImage; readonly alt: string }) {
  return (
    <img
      src={image.url}
      alt={alt}
      fetchPriority="high"
      decoding="async"
      className="absolute inset-0 size-full bg-cover bg-center object-cover"
      style={{ backgroundImage: `url(${JSON.stringify(image.thumbUrl)})` }}
    />
  )
}

/** The cover, whole, on its own blurred copy: the player of a game without images. */
function PlayerCover({ coverUrl, alt }: { readonly coverUrl: string; readonly alt: string }) {
  return (
    <>
      <img
        src={coverUrl}
        alt=""
        className="absolute inset-0 size-full scale-125 object-cover opacity-60 blur-2xl saturate-[1.4]"
      />
      <img
        src={coverUrl}
        alt={alt}
        fetchPriority="high"
        className="absolute inset-0 z-1 m-auto h-[84%] w-auto shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
      />
    </>
  )
}

/** The mint play square and its label, which stays for screen readers where a phone has no room for it. */
function TrailerButton({
  label,
  onClick,
}: {
  readonly label: string
  readonly onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'press absolute bottom-3.5 left-3.5 z-2 flex items-center gap-3.5 text-[17px] font-bold text-white [text-shadow:0_1px_12px_rgba(0,0,0,0.6)] @3xl:bottom-6 @3xl:left-6',
        FOCUS_CLASSES
      )}
    >
      <span className="bg-mint text-mint-ink flex size-12 items-center justify-center @3xl:size-15.5">
        <Play aria-hidden="true" className="size-6 fill-current @3xl:size-7" />
      </span>
      <span className="@max-md:sr-only">{label}</span>
    </button>
  )
}

function Thumbnail({
  image,
  label,
  current,
  onSelect,
}: {
  readonly image: GameImage
  readonly label: string
  readonly current: boolean
  readonly onSelect: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={current}
      onClick={onSelect}
      className={cn(
        // The hit area reaches 44px while the thumbnail stays small on a phone.
        'relative h-8.5 w-11.5 @max-[340px]:w-10 transition-[opacity,translate] duration-200 ease-out after:absolute after:inset-x-0 after:-inset-y-1.5 @3xl:h-13 @3xl:w-23',
        current
          ? '-translate-y-1.5'
          : 'hover-fine:opacity-100 opacity-60 focus-visible:opacity-100',
        FOCUS_CLASSES
      )}
    >
      <img src={image.thumbUrl} alt="" className="size-full object-cover" />
    </button>
  )
}

/** YouTube's player, on its cookieless host. It takes the focus of the button it replaces. */
function Trailer({ videoId, title }: { readonly videoId: string; readonly title: string }) {
  const locale = useLocale()
  const focusOnMount = useCallback((frame: HTMLIFrameElement | null) => frame?.focus(), [])
  const query = new URLSearchParams({ autoplay: '1', rel: '0', hl: locale })

  return (
    <iframe
      ref={focusOnMount}
      src={`https://www.youtube-nocookie.com/embed/${videoId}?${query}`}
      title={title}
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      className="absolute inset-0 size-full border-0"
    />
  )
}
