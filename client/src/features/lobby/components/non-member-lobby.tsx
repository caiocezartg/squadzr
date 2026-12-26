'use client'

import { EnterIcon } from '@/components/icons/squad-icons'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import type { Player, PublicSquad } from '@/types'
import { ExploreSquadsButton } from './explore-squads-button'
import { LobbyColumns } from './lobby-columns'
import { LobbyCover } from './lobby-cover'
import { LockedInvite } from './discord-invite'
import { MembersPanel } from './members-panel'

interface NonMemberLobbyProps {
  /** The Squad's public projection: everything a viewer outside it may know. */
  squad: PublicSquad
  viewerId: string
  joining: boolean
  onJoin: () => void
}

function previewPlayers(squad: PublicSquad): Player[] {
  return squad.memberPreview.map((member) => ({ ...member, isHost: member.id === squad.hostId }))
}

/**
 * Built from the public projection alone: no Presence, no live channel, the invite stays locked.
 */
export function NonMemberLobby({ squad, viewerId, joining, onJoin }: NonMemberLobbyProps) {
  const t = useTranslations('ds.lobby')
  const players = previewPlayers(squad)
  const memberCount = squad.memberCount ?? players.length

  return (
    <div className="mx-auto flex w-full max-w-304 flex-col gap-5 px-4 pt-6.5 pb-12 sm:px-6 lg:px-10">
      <div className="@container">
        <div className="flex items-center justify-between gap-2">
          <ExploreSquadsButton />
          <Button icon={<EnterIcon />} disabled={joining} aria-busy={joining} onClick={onJoin}>
            {t('joinSquad')}
          </Button>
        </div>
      </div>

      <LobbyColumns cover={<LobbyCover squad={squad} />}>
        <MembersPanel
          key={squad.code}
          squadCode={squad.code}
          players={players}
          memberCount={memberCount}
          maxPlayers={squad.maxPlayers}
          presence={null}
          viewerId={viewerId}
          isReady={false}
        />
        <LockedInvite filled={memberCount} total={squad.maxPlayers} />
      </LobbyColumns>
    </div>
  )
}
