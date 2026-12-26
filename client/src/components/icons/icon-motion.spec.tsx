import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Button } from '@/components/ds/button'
import { IconMotion } from './icon-motion'
import { ArrowRightIcon } from './sign-icons'
import { BellIcon, CopyIcon } from './squad-icons'

const PLAY = 'data-icon-play'
const PRESSED = 'data-icon-pressed'

/** jsdom's pointer events carry no `pointerType`, so the event is built with one. */
function hover(target: Element, pointerType: string, relatedTarget: Element | null = null) {
  const event = new MouseEvent('pointerover', { bubbles: true, relatedTarget })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  act(() => void target.dispatchEvent(event))
}

describe('IconMotion', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('plays the icon to its end when a mouse enters anywhere on the control', () => {
    render(
      <>
        <IconMotion />
        <Button icon={<BellIcon />}>Alerts</Button>
      </>
    )
    const button = screen.getByRole('button', { name: 'Alerts' })

    hover(screen.getByText('Alerts'), 'mouse')
    expect(button).toHaveAttribute(PLAY)

    act(() => vi.advanceTimersByTime(700))
    expect(button).not.toHaveAttribute(PLAY)

    // Moving between the control's own parts is not a new entrance.
    hover(screen.getByText('Alerts'), 'mouse', button)
    expect(button).not.toHaveAttribute(PLAY)
  })

  it('does not play for a touch, a disabled control or a control without a Squad icon', () => {
    render(
      <>
        <IconMotion />
        <Button icon={<BellIcon />}>Alerts</Button>
        <Button href="/squads" disabled icon={<BellIcon />}>
          Muted
        </Button>
        <Button icon={<ArrowRightIcon />}>Next</Button>
      </>
    )

    hover(screen.getByRole('button', { name: 'Alerts' }), 'touch')
    hover(screen.getByRole('link', { name: 'Muted' }), 'mouse')
    hover(screen.getByRole('button', { name: 'Next' }), 'mouse')

    expect(document.querySelector(`[${PLAY}]`)).toBeNull()
  })

  it('holds the completed action after a click, without holding the click', () => {
    const onClick = vi.fn()
    render(
      <>
        <IconMotion />
        <Button icon={<BellIcon />} onClick={onClick}>
          Alerts
        </Button>
      </>
    )
    const button = screen.getByRole('button', { name: 'Alerts' })

    fireEvent.click(button, { detail: 1 })
    expect(onClick).toHaveBeenCalledOnce()
    expect(button).toHaveAttribute(PRESSED)

    // A second click starts over instead of ending with the first one's timer.
    act(() => vi.advanceTimersByTime(800))
    fireEvent.click(button, { detail: 1 })
    act(() => vi.advanceTimersByTime(800))
    expect(button).toHaveAttribute(PRESSED)

    act(() => vi.advanceTimersByTime(300))
    expect(button).not.toHaveAttribute(PRESSED)
  })

  it('leaves a click from the keyboard without movement', () => {
    render(
      <>
        <IconMotion />
        <Button icon={<BellIcon />}>Alerts</Button>
      </>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Alerts' }), { detail: 0 })

    expect(document.querySelector(`[${PRESSED}]`)).toBeNull()
  })
})

describe('CopyIcon', () => {
  it('shows the check only once the copy worked', () => {
    const { container, rerender } = render(<CopyIcon />)
    expect(container.querySelector('[data-mark="check"]')).toBeNull()

    rerender(<CopyIcon copied />)
    expect(container.querySelector('[data-mark="check"]')).not.toBeNull()
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})
