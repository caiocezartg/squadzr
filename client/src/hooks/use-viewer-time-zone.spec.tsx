/** The server renders in UTC, and the browser moves on to the viewer's zone after hydration. */

import { render } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { useViewerTimeZone } from './use-viewer-time-zone'

function Zone() {
  return <p>{useViewerTimeZone()}</p>
}

afterEach(() => {
  vi.restoreAllMocks()
})

it("replaces the server's zone with the viewer's after hydration", () => {
  const options = Intl.DateTimeFormat().resolvedOptions()
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...options,
    timeZone: 'America/Sao_Paulo',
  })
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = renderToString(<Zone />)
  expect(container).toHaveTextContent('UTC')

  render(<Zone />, { container, hydrate: true })

  expect(container).toHaveTextContent('America/Sao_Paulo')
})
