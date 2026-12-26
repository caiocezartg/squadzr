'use client'

import { useEffect } from 'react'

/** The controls that start the movement of the Squad icon inside them. */
const HOST = 'a, button, [data-icon-host]'
const DISABLED = ':disabled, [aria-disabled="true"]'

/** As long as the longest movement that plays once (`src/styles/icons.css`). */
const PLAY_MS = 700
/** How long a click keeps the icon on its completed action. */
const PRESSED_MS = 1100

function hostOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null
  const host = target.closest<HTMLElement>(HOST)
  if (!host || host.matches(DISABLED) || !host.querySelector('[data-squad-icon]')) return null
  return host
}

/**
 * Starts the Squad icons' movements for the whole page, so a `Button` needs no client code of its own.
 *
 * The stylesheet moves the parts that hold a position while the pointer stays. Two marks cover the
 * rest: `data-icon-play` runs a movement that plays once, to its end even when the pointer leaves
 * early, so the icon never jumps back; `data-icon-pressed` holds the completed action after a click.
 * It only marks the control: the click itself goes on at once. A click from the keyboard has no
 * movement.
 */
export function IconMotion() {
  useEffect(() => {
    const timers = new Map<string, Map<HTMLElement, number>>()

    const clear = (host: HTMLElement, mark: string) => {
      window.clearTimeout(timers.get(mark)?.get(host))
      timers.get(mark)?.delete(host)
      host.removeAttribute(mark)
    }
    const hold = (host: HTMLElement, mark: string, duration: number) => {
      const marked = timers.get(mark) ?? new Map<HTMLElement, number>()
      timers.set(mark, marked)
      host.setAttribute(mark, '')
      marked.set(
        host,
        window.setTimeout(() => clear(host, mark), duration)
      )
    }

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const host = hostOf(event.target)
      if (!host || host.hasAttribute('data-icon-play')) return
      // The pointer moved between two children of the same control.
      if (event.relatedTarget instanceof Node && host.contains(event.relatedTarget)) return
      hold(host, 'data-icon-play', PLAY_MS)
    }
    const onClick = (event: MouseEvent) => {
      if (event.detail === 0) return
      const host = hostOf(event.target)
      if (!host) return
      if (host.hasAttribute('data-icon-pressed')) {
        clear(host, 'data-icon-pressed')
        // Reading the layout applies the removal, so the outline starts again.
        host.getBoundingClientRect()
      }
      hold(host, 'data-icon-pressed', PRESSED_MS)
    }

    document.addEventListener('pointerover', onPointerOver)
    // Capture, so a control that stops the click still completes its icon.
    document.addEventListener('click', onClick, true)
    return () => {
      document.removeEventListener('pointerover', onPointerOver)
      document.removeEventListener('click', onClick, true)
      for (const [mark, marked] of timers) for (const host of marked.keys()) clear(host, mark)
    }
  }, [])

  return null
}
