import { useCallback, useEffect, useState } from 'react'
import { useDialogOpen } from '@/components/ds/use-dialog-open'
import { useAfterVisible } from '@/hooks/use-after-visible'
import { useAppNavigation } from '@/lib/navigation'
import { nextStep } from './activation-problem'
import { openDiscordInstall } from './discord-install'
import { useNoticesStatus } from './notices-status'
import { isOfferAnswered, onOfferAnsweredElsewhere, rememberOfferAnswer } from './offer-answer'

/** How long a person is in the Lobby, with the tab visible, before the offer. */
const OFFER_DELAY_MS = 5_000

export interface NoticesOffer {
  /** There is something to offer and no answer yet. */
  readonly offered: boolean
  /** The chat or a dialog is open: the offer is never on screen with one, and comes back after it. */
  readonly covered: boolean
  /** Closes the offer for good on this browser. */
  readonly decline: () => void
  /** Leaves for Discord's page that adds the bot, or for Settings when the return could not be trusted. */
  readonly turnOn: () => void
}

/**
 * The offer of Discord Notices to a member of an Open Squad who has to add the bot first: one who never had
 * notices, or whose last message Discord refused. Whoever turned them off is not asked again. The status is
 * read once the time has come, and never after an answer.
 */
export function useNoticesOffer(viewerId: string, squadIsOpen: boolean): NoticesOffer {
  const navigate = useAppNavigation()
  const [phase, setPhase] = useState<'waiting' | 'due' | 'answered'>('waiting')
  useAfterVisible(
    OFFER_DELAY_MS,
    useCallback(() => setPhase(isOfferAnswered() ? 'answered' : 'due'), [])
  )

  useEffect(() => onOfferAnsweredElsewhere(() => setPhase('answered')), [])

  const due = phase === 'due' && squadIsOpen
  // Notices can turn on in another tab or on a phone, so coming back to this one asks again.
  const { data: status } = useNoticesStatus(viewerId, { enabled: due, refetchOnReturn: true })
  const offered = due && status?.available === true && nextStep(status, null) === 'install'
  const covered = useDialogOpen(offered)

  const decline = () => {
    rememberOfferAnswer()
    setPhase('answered')
  }
  const turnOn = () => {
    decline()
    if (!openDiscordInstall(status?.installUrl ?? null)) navigate('/settings')
  }

  return { offered, covered, decline, turnOn }
}
