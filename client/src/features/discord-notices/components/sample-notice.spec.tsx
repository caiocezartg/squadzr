/** The sample notice says what the bot really sends: its words are held to the server's. */

import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it } from 'vitest'
import en from '@/locales/en.json'
import ptBR from '@/locales/pt-BR.json'
import { DISCORD_NOTICE_WORDS } from '../../../../../server/src/infrastructure/discord/discord-notice-words'
import { SampleNotice } from './sample-notice'

const LANGUAGES = [
  ['en', en],
  ['pt-BR', ptBR],
] as const

function renderSample([locale, messages]: (typeof LANGUAGES)[number]) {
  render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <SampleNotice />
    </NextIntlClientProvider>
  )
  return screen.getByRole('img')
}

describe('SampleNotice', () => {
  it.each(LANGUAGES)('uses the words of the real notice in %s', (locale, messages) => {
    const sample = renderSample([locale, messages])
    const words = DISCORD_NOTICE_WORDS[locale]
    const sentence = words.roomReady.sentence.replaceAll('**', '')

    expect(sample).toHaveTextContent(sentence)
    expect(sample).toHaveTextContent(`Valorant · ${words.players(5, 5)}`)
    expect(sample).toHaveTextContent(words.buttons.joinCall)
    expect(sample).toHaveTextContent(words.buttons.openSquad)
    expect(sample).toHaveAccessibleName(expect.stringContaining(sentence))
    expect(sample).toHaveAccessibleName(expect.stringContaining(words.players(5, 5)))
  })

  it('is a picture with nothing to press', () => {
    renderSample(LANGUAGES[0])

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('is read as one text, not again word by word', () => {
    const sample = renderSample(LANGUAGES[0])

    for (const part of sample.children) expect(part).toHaveAttribute('aria-hidden', 'true')
  })

  it('leaves the preview out when it does not load', () => {
    const preview = () =>
      renderedSample.querySelector('img[src="/notices/squad-complete-pt-BR.webp"]')
    const renderedSample = renderSample(LANGUAGES[1])
    expect(preview()).toHaveAttribute('height', '336')

    fireEvent.error(preview()!)

    expect(preview()).not.toBeInTheDocument()
  })
})
