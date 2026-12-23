/**
 * The Game Page's player (#231): the images it switches, the glow that follows them, and the trailer,
 * which asks nothing of YouTube before the visitor plays it.
 */

import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameGlow } from './game-glow'
import { GameMediaProvider, type GameImage } from './game-media'
import { GamePlayer } from './game-player'

const COVER = 'https://images.squadzr.test/cover.jpg'
const IMAGES: readonly GameImage[] = [1, 2, 3].map((index) => ({
  url: `https://images.squadzr.test/large/${index}.jpg`,
  thumbUrl: `https://images.squadzr.test/small/${index}.jpg`,
}))

function renderPlayer({
  images = IMAGES,
  trailerVideoId = 'abcdefghijk',
}: { readonly images?: readonly GameImage[]; readonly trailerVideoId?: string | null } = {}) {
  const view = render(
    <GameMediaProvider images={images} coverUrl={COVER}>
      <div data-testid="glow">
        <GameGlow />
      </div>
      <GamePlayer name="Halo" trailerVideoId={trailerVideoId} />
    </GameMediaProvider>
  )
  return { ...view, user: userEvent.setup({ delay: null }) }
}

/** Every address the markup makes a browser load or connect to. */
function requestedUrls(container: HTMLElement): string {
  const elements = [...container.querySelectorAll('[src], [href], [srcset], [style]')]
  return elements
    .flatMap((element) =>
      ['src', 'href', 'srcset', 'style'].map((name) => element.getAttribute(name) ?? '')
    )
    .join('\n')
}

/** The bar that fills while the current image is on. */
function slideBar(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slide]')
}

/** The image that lights the page: the last of the glow, over the one it fades in on. */
function glowImage(): string | null {
  return [...screen.getByTestId('glow').querySelectorAll('img')].at(-1)!.getAttribute('src')
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('GamePlayer', () => {
  it('switches the image and the glow with a thumbnail', async () => {
    const { user } = renderPlayer()
    expect(glowImage()).toBe(IMAGES[0]!.thumbUrl)

    await user.click(screen.getByRole('button', { name: 'Image 2 of 3' }))

    expect(screen.getByRole('img', { name: 'Halo, image 2 of 3' })).toHaveAttribute(
      'src',
      IMAGES[1]!.url
    )
    expect(screen.getByRole('button', { name: /^Image 2 of 3/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: 'Image 1 of 3' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    expect(glowImage()).toBe(IMAGES[1]!.thumbUrl)
  })

  it('asks nothing of YouTube before the visitor plays the trailer', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const { container, user } = renderPlayer()

    await user.hover(screen.getByRole('button', { name: 'Watch trailer' }))
    await user.click(screen.getByRole('button', { name: 'Image 3 of 3' }))

    expect(container.querySelector('iframe')).toBeNull()
    expect(requestedUrls(container)).not.toMatch(/youtube|ytimg|googlevideo/i)
    // Nothing in the head either: no preconnect, no preload, no script.
    expect(document.head.innerHTML).not.toMatch(/youtube|ytimg/i)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('puts YouTube’s cookieless player in the image’s place on the click', async () => {
    const { user } = renderPlayer()

    await user.click(screen.getByRole('button', { name: 'Watch trailer' }))

    const trailer = screen.getByTitle<HTMLIFrameElement>('Halo trailer')
    const url = new URL(trailer.src)
    expect(url.origin + url.pathname).toBe('https://www.youtube-nocookie.com/embed/abcdefghijk')
    expect(url.searchParams.get('autoplay')).toBe('1')
    expect(trailer).toHaveFocus()
    expect(screen.queryByRole('img', { name: /^Halo, image/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Watch trailer' })).not.toBeInTheDocument()
  })

  it.each([1, 2])('closes the trailer when thumbnail %i is chosen', async (index) => {
    const { user } = renderPlayer()
    await user.click(screen.getByRole('button', { name: 'Watch trailer' }))

    // The current image's thumbnail closes it as any other does.
    await user.click(screen.getByRole('button', { name: `Image ${index} of 3` }))

    expect(screen.queryByTitle('Halo trailer')).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: `Halo, image ${index} of 3` })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Watch trailer' })).toBeInTheDocument()
  })

  it('offers one image’s thumbnail only while the trailer plays, as the way back', async () => {
    const { user } = renderPlayer({ images: IMAGES.slice(0, 1) })
    expect(screen.queryByRole('group')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Watch trailer' }))
    await user.click(
      within(screen.getByRole('group', { name: 'Images of Halo' })).getByRole('button')
    )

    expect(screen.getByRole('img', { name: 'Halo, image 1 of 1' })).toBeInTheDocument()
  })

  it('brings the next image, and its glow, when the bar fills, and starts over after the last', () => {
    renderPlayer()
    expect(slideBar()).toHaveAttribute('data-slide', 'running')

    fireEvent.animationEnd(slideBar()!)
    expect(screen.getByRole('img', { name: 'Halo, image 2 of 3' })).toBeInTheDocument()
    expect(glowImage()).toBe(IMAGES[1]!.thumbUrl)
    expect(screen.getByRole('button', { pressed: true })).toContainElement(slideBar())

    fireEvent.animationEnd(slideBar()!)
    fireEvent.animationEnd(slideBar()!)
    expect(screen.getByRole('img', { name: 'Halo, image 1 of 3' })).toBeInTheDocument()
  })

  it('pauses and resumes with the current thumbnail, and stays paused on another image', async () => {
    const { user } = renderPlayer()

    await user.click(screen.getByRole('button', { name: 'Image 1 of 3, pause the slideshow' }))
    expect(slideBar()).toHaveAttribute('data-slide', 'paused')

    await user.click(screen.getByRole('button', { name: 'Image 2 of 3' }))
    expect(slideBar()).toHaveAttribute('data-slide', 'paused')

    await user.click(screen.getByRole('button', { name: 'Image 2 of 3, resume the slideshow' }))
    // jsdom gives a clicked button the keyboard's focus ring, so the bar is held rather than running.
    expect(slideBar()).not.toHaveAttribute('data-slide', 'paused')
    expect(screen.getByRole('img', { name: 'Halo, image 2 of 3' })).toBeInTheDocument()
  })

  it('holds the image while the keyboard is inside the player', async () => {
    const { user } = renderPlayer()

    await user.tab()
    expect(slideBar()).toHaveAttribute('data-slide', 'held')

    await user.tab({ shift: true })
    expect(slideBar()).toHaveAttribute('data-slide', 'running')
  })

  it('takes no turns while the trailer plays', async () => {
    const { user } = renderPlayer()
    await user.click(screen.getByRole('button', { name: 'Watch trailer' }))

    expect(slideBar()).toBeNull()
  })

  it('takes no turns for one image or under reduced motion', () => {
    const { unmount } = renderPlayer({ images: IMAGES.slice(0, 1) })
    expect(slideBar()).toBeNull()
    unmount()

    const noPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    vi.spyOn(window, 'matchMedia').mockReturnValue({ ...noPreference, matches: true })
    renderPlayer()
    expect(slideBar()).toBeNull()
    expect(screen.getByRole('button', { name: 'Image 1 of 3' })).toBeInTheDocument()
  })

  it('has no trailer button without a trailer', () => {
    renderPlayer({ trailerVideoId: null })

    expect(screen.queryByRole('button', { name: 'Watch trailer' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(3)
  })

  it('shows the cover, and lights the page with it, without images', () => {
    renderPlayer({ images: [], trailerVideoId: null })

    expect(screen.getByRole('img', { name: 'Halo cover' })).toHaveAttribute('src', COVER)
    expect(glowImage()).toBe(COVER)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
