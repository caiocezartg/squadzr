'use client'

import { useCallback, useEffect, useState, type FocusEvent } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useAutoplayAllowed } from '@/hooks/use-reduced-motion'
import { cn } from '@/lib/utils'
import { useGameMedia, type GameImage } from './game-media'
import { useCrossfade } from './use-crossfade'

const FOCUS_CLASSES =
  'focus-visible:outline-mint focus-visible:outline-3 focus-visible:outline-offset-3'

interface GamePlayerProps {
  readonly name: string
  readonly trailerVideoId: string | null
}

/**
 * The game's player: the current image with its thumbnails and, when there is a trailer, the button that
 * puts YouTube's player in its place. The images take turns by themselves while no trailer plays; the bar
 * on the current thumbnail shows when the next one comes, and pressing that thumbnail pauses them. Nothing is asked of YouTube before that click. While the trailer
 * plays, the thumbnails slide below the frame, clear of YouTube's controls, and choosing one closes it. A
 * game without images shows its cover here instead.
 */
export function GamePlayer({ name, trailerVideoId }: GamePlayerProps) {
  const t = useTranslations('games.player')
  const { images, coverUrl, selected, select } = useGameMedia()
  const [playing, setPlaying] = useState(false)
  const image = images[selected]
  // One image needs no thumbnail, except as the way out of the trailer.
  const showThumbnails = images.length > 1 || (playing && images.length > 0)
  const slideshow = useSlideshow({ images, selected, enabled: !playing })

  const chooseThumbnail = (index: number) => {
    if (slideshow.on && index === selected) return slideshow.togglePaused()
    setPlaying(false)
    select(index)
  }

  return (
    <div className="@container relative" {...slideshow.focusHandlers}>
      <div className="relative">
        <div className="relative aspect-video w-full overflow-hidden bg-black shadow-[0_30px_90px_rgba(0,0,0,0.55)] min-[901px]:max-h-[62svh]">
          {playing && trailerVideoId ? (
            <Trailer videoId={trailerVideoId} title={t('trailerTitle', { name })} />
          ) : (
            <>
              {image ? (
                <PlayerImage
                  image={image}
                  alt={t('imageAlt', { name, index: selected + 1, count: images.length })}
                />
              ) : (
                <PlayerCover coverUrl={coverUrl} alt={t('cover', { name })} />
              )}
              {/* Sets the controls apart from a bright image. */}
              <div className="pointer-events-none absolute inset-x-0 top-[40%] bottom-0 bg-linear-to-b from-transparent to-black/72 to-75%" />
            </>
          )}
        </div>
        {trailerVideoId && !playing && (
          <TrailerButton label={t('watchTrailer')} onClick={() => setPlaying(true)} />
        )}
      </div>
      {/* The row that opens below the frame for the thumbnails while the trailer plays. */}
      {images.length > 0 && (
        <div
          className={cn(
            'transition-[height] duration-300 ease-in-out',
            playing ? 'h-12.5 @3xl:h-17' : 'h-0'
          )}
        />
      )}
      {showThumbnails && (
        <div
          role="group"
          aria-label={t('images', { name })}
          className={cn(
            // Its place is the row below; without the trailer it moves up over the image.
            'absolute right-3 bottom-0 flex gap-1 transition-[translate] duration-300 ease-in-out min-[901px]:right-0 @3xl:gap-1.5',
            !playing && '-translate-y-4 min-[901px]:-translate-x-5 @3xl:-translate-y-6'
          )}
        >
          {images.map((option, index) => (
            <Thumbnail
              key={option.url}
              image={option}
              label={t(index === selected ? slideshow.currentLabel : 'image', {
                index: index + 1,
                count: images.length,
              })}
              current={index === selected && !playing}
              slide={slideshow.on && index === selected ? slideshow.slide : undefined}
              onSlideEnd={() => select((selected + 1) % images.length)}
              onSelect={() => chooseThumbnail(index)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** What the bar on the current thumbnail does. */
type Slide = 'running' | 'held' | 'paused'

/**
 * Whether the images take turns, and how the current one's turn goes. Its owner pauses it for good; the
 * keyboard's focus inside the player only holds it, so the thumbnails do not change under it.
 */
function useSlideshow({
  images,
  selected,
  enabled,
}: {
  readonly images: readonly GameImage[]
  readonly selected: number
  readonly enabled: boolean
}) {
  const [paused, setPaused] = useState(false)
  const [keyboardInside, setKeyboardInside] = useState(false)
  const allowed = useAutoplayAllowed()
  const on = allowed && enabled && images.length > 1
  const slide: Slide = paused ? 'paused' : keyboardInside ? 'held' : 'running'
  const nextUrl = on && !paused ? images[(selected + 1) % images.length]?.url : undefined

  // The next image is ready when its turn comes.
  useEffect(() => {
    if (nextUrl) new Image().src = nextUrl
  }, [nextUrl])

  return {
    on,
    slide,
    currentLabel: on ? (paused ? 'imageResume' : 'imagePause') : 'image',
    togglePaused: () => setPaused((current) => !current),
    focusHandlers: {
      onFocus: (event: FocusEvent) => setKeyboardInside(event.target.matches(':focus-visible')),
      onBlur: () => setKeyboardInside(false),
    },
  } as const
}

/**
 * The large image, over its own thumbnail while it loads, so a change of image never shows an empty
 * frame. It fades in on the image it replaces.
 */
function PlayerImage({ image, alt }: { readonly image: GameImage; readonly alt: string }) {
  const { previous } = useCrossfade(image.url)

  return (
    <>
      {previous && (
        <img src={previous} alt="" className="absolute inset-0 size-full object-cover" />
      )}
      <img
        key={image.url}
        src={image.url}
        alt={alt}
        fetchPriority="high"
        decoding="async"
        className={cn(
          'absolute inset-0 size-full bg-cover bg-center object-cover',
          previous && 'motion-safe:animate-glow-in'
        )}
        style={{ backgroundImage: `url(${JSON.stringify(image.thumbUrl)})` }}
      />
    </>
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

/**
 * One square-cornered block: the mint play mark and its label, which stays for screen readers where a
 * narrow player has no room for it beside the thumbnails.
 */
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
        'press bg-bg text-text hover-fine:bg-raised-2 absolute bottom-3.5 left-3.5 z-2 flex items-center text-base font-bold @3xl:bottom-6 @3xl:left-6',
        FOCUS_CLASSES
      )}
    >
      <span className="bg-mint text-mint-ink flex size-12 items-center justify-center @3xl:size-13">
        <PlayMark className="size-4.5 @3xl:size-5" />
      </span>
      <span className="px-5 @max-lg:sr-only">{label}</span>
    </button>
  )
}

/** A play triangle with sharp corners, like everything else in the interface. */
function PlayMark({ className }: { readonly className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className={className}>
      <path d="M3 1v14l12-7z" />
    </svg>
  )
}

function PauseMark({ className }: { readonly className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className={className}>
      <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />
    </svg>
  )
}

/** One image to choose. The current one also carries its turn in the slideshow, when there is one. */
function Thumbnail({
  image,
  label,
  current,
  slide,
  onSlideEnd,
  onSelect,
}: {
  readonly image: GameImage
  readonly label: string
  readonly current: boolean
  readonly slide: Slide | undefined
  readonly onSlideEnd: () => void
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
        'group relative h-8.5 w-11.5 @max-[340px]:w-10 transition-opacity duration-200 ease-out after:absolute after:inset-x-0 after:-inset-y-1.5 @3xl:h-13 @3xl:w-23',
        current ? 'opacity-100' : 'hover-fine:opacity-100 opacity-60 focus-visible:opacity-100',
        FOCUS_CLASSES
      )}
    >
      <img src={image.thumbUrl} alt="" className="size-full object-cover" />
      {slide && (
        <>
          <span
            className={cn(
              'absolute inset-0 flex items-center justify-center bg-black/55 text-white transition-opacity duration-150',
              slide !== 'paused' &&
                'group-hover-fine:opacity-100 opacity-0 group-focus-visible:opacity-100'
            )}
          >
            {slide === 'paused' ? (
              <PlayMark className="size-3.5 @3xl:size-4.5" />
            ) : (
              <PauseMark className="size-3.5 @3xl:size-4.5" />
            )}
          </span>
          <span className="absolute inset-x-0 bottom-0 h-1 bg-black/70">
            <span
              data-slide={slide}
              onAnimationEnd={onSlideEnd}
              className={cn(
                'bg-mint animate-slide-progress block size-full origin-left',
                slide !== 'running' && '[animation-play-state:paused]'
              )}
            />
          </span>
        </>
      )}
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
