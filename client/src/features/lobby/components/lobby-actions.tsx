'use client'

import { CopyIcon, LeaveIcon, LockIcon } from '@/components/icons/squad-icons'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import { CopySwap } from '@/components/ds/copy-swap'
import { lobbyHref } from '@/lib/squad-links'
import type { RealtimeStatus } from '@/lib/ws-client'
import { useCopiedFlag } from '../use-copied-flag'
import { ConnectionStatus } from './connection-status'
import { ExploreSquadsButton } from './explore-squads-button'

interface LobbyActionsProps {
  squadCode: string
  connectionStatus: RealtimeStatus
  isHost: boolean
  isReady: boolean
  onLeave: () => Promise<void>
}

const ICON_ON_NARROW = '@max-[41rem]:size-11 @max-[41rem]:px-0'

/** Host ends and member leaves through the same flow; nobody leaves a Ready Squad. */
export function LobbyActions({
  squadCode,
  connectionStatus,
  isHost,
  isReady,
  onLeave,
}: LobbyActionsProps) {
  const t = useTranslations('ds.lobby')
  const tLobby = useTranslations('lobby')
  const [linkCopied, markLinkCopied] = useCopiedFlag()

  const copyLink = async () => {
    await navigator.clipboard.writeText(new URL(lobbyHref(squadCode), window.location.origin).href)
    markLinkCopied()
  }
  const leaveLabel = isHost ? t('endSquad') : t('leaveSquad')

  return (
    <div className="@container">
      <div className="flex items-center justify-between gap-2">
        <ExploreSquadsButton />
        <div className="flex items-center gap-2">
          <ConnectionStatus status={connectionStatus} />
          <Button
            variant="secondary"
            aria-label={linkCopied ? t('linkCopied') : t('copyLink')}
            className={ICON_ON_NARROW}
            onClick={() => void copyLink()}
          >
            <CopySwap
              copied={linkCopied}
              idle={
                <>
                  <CopyIcon className="size-5.5" />
                  <span className="@max-[41rem]:hidden">{t('copyLink')}</span>
                </>
              }
              done={
                <>
                  <CopyIcon copied className="size-5.5" />
                  <span className="@max-[41rem]:hidden">{t('linkCopied')}</span>
                </>
              }
            />
          </Button>
          {isReady ? (
            <Button
              variant="secondary"
              disabled
              title={tLobby('cannotLeave')}
              aria-label={t('teamClosed')}
              className={ICON_ON_NARROW}
              icon={<LockIcon />}
            >
              <span className="@max-[41rem]:hidden">{t('teamClosed')}</span>
            </Button>
          ) : (
            <Button
              variant="danger"
              aria-label={leaveLabel}
              className={ICON_ON_NARROW}
              icon={<LeaveIcon />}
              onClick={() => void onLeave()}
            >
              <span className="@max-[41rem]:hidden">{leaveLabel}</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
