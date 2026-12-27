'use client'

import { Suspense, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { parseDiscordInvite } from '@squadzr/schemas'
import { AlertBox } from '@/components/ui/alert-box'
import { MotionProvider } from '@/components/ui/motion-provider'
import { useSession } from '@/hooks/use-session'
import { translateErrorCode } from '@/lib/error-messages'
import { DiscordNoticesOffer, useNoticesOffer } from '@/features/discord-notices'
import { useJoinSquad } from '@/features/squad-joining/join'
import { SquadChatDock, useSquadTyping } from '@/features/squad-chat'
import { LockedInvite, ReadyInvite } from './components/discord-invite'
import { LobbyBackLink } from './components/lobby-back-link'
import { LobbyActions } from './components/lobby-actions'
import { LobbyColumns } from './components/lobby-columns'
import { LobbyCover } from './components/lobby-cover'
import { MembersPanel } from './components/members-panel'
import { NonMemberLobby } from './components/non-member-lobby'
import { SquadErrorBoundary } from './components/squad-error-boundary'
import { SquadNotFound } from './components/squad-not-found'
import { SquadSignIn } from './components/squad-sign-in'
import { LobbySkeleton } from './skeleton'
import { discardFailedSquadRead } from './squad-details'
import { useDiscordPreview } from './use-discord-preview'
import { useLobbyChannel, useLobbyView, type LobbyView } from './use-lobby'
import { useReadyEntrance } from './use-ready-entrance'
import type { SquadChannel } from './use-squad-channel'

export interface LobbyPageProps {
  squadCode: string
}

/**
 * The realtime channel opens above the suspending read, so the socket joins while the read is
 * pending.
 */
export function LobbyPage({ squadCode }: LobbyPageProps) {
  const queryClient = useQueryClient()
  const [discardedCode, setDiscardedCode] = useState<string | null>(null)
  // A failed read from an earlier visit is cleared once per code this page shows. It is cleared here and not
  // in the Lobby's content, because a suspended read starts again on a remount and would clear itself.
  if (discardedCode !== squadCode) {
    discardFailedSquadRead(queryClient, squadCode)
    setDiscardedCode(squadCode)
  }

  const channel = useLobbyChannel(squadCode)

  return (
    <MotionProvider>
      <SquadErrorBoundary resetKey={squadCode} fallback={<LobbyReadFailed squadCode={squadCode} />}>
        <Suspense fallback={<LobbySkeleton />}>
          <LobbyContent squadCode={squadCode} channel={channel} />
        </Suspense>
      </SquadErrorBoundary>
    </MotionProvider>
  )
}

function LobbyReadFailed({ squadCode }: LobbyPageProps) {
  const session = useSession()

  return session?.user ? <SquadNotFound code={squadCode} /> : <SquadSignIn code={squadCode} />
}

interface LobbyContentProps {
  squadCode: string
  channel: SquadChannel
}

function LobbyContent({ squadCode, channel }: LobbyContentProps) {
  const t = useTranslations()
  const session = useSession()
  const lobby = useLobbyView(squadCode, channel)
  const { join, joining } = useJoinSquad()
  const readyEntrance = useReadyEntrance({
    squadCode,
    hasLiveSnapshot: lobby.hasLiveSnapshot,
    isReady: lobby.isReady,
    isOutside: !lobby.isMember && lobby.squad !== null,
  })
  // One record of who is typing, read by both the members panel and the chat footer.
  const typingMembers = useMemo(
    () => lobby.players.map(({ id, name }) => ({ id, name })),
    [lobby.players]
  )
  const typing = useSquadTyping(squadCode, channel, {
    enabled: lobby.isMember,
    isReady: lobby.isReady,
    members: typingMembers,
  })

  if (!session?.user) {
    return <SquadSignIn code={squadCode} />
  }

  if (lobby.squadMissing) {
    return <SquadNotFound code={squadCode} />
  }

  // A viewer outside the Squad sees its public projection, whatever the socket says: a join becomes the
  // member view once the Squad's details are read again.
  if (!lobby.isMember && lobby.squad) {
    return (
      <NonMemberLobby
        squad={lobby.squad}
        viewerId={session.user.id}
        joining={joining}
        onJoin={() => join(squadCode)}
      />
    )
  }

  // Revoked membership: only the error state remains, never the last snapshot.
  if (lobby.membershipRevoked) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-12 sm:px-6 lg:px-8">
        <LobbyBackLink />
        <AlertBox message={translateErrorCode(lobby.errorCode ?? 'NOT_ROOM_MEMBER', t)} />
      </div>
    )
  }

  return (
    // The bottom padding keeps the chat launcher, fixed in the corner, clear of the invite's actions.
    <div className="mx-auto flex w-full max-w-304 flex-col gap-5 px-4 pt-6.5 pb-28 sm:px-6 lg:px-10">
      <LobbyActions
        squadCode={squadCode}
        connectionStatus={lobby.connectionStatus}
        isHost={lobby.squad?.hostId === session.user.id}
        isReady={lobby.isReady}
        onLeave={lobby.leaveSquad}
      />

      {lobby.errorCode && (
        <AlertBox message={translateErrorCode(lobby.errorCode, t)} onClose={lobby.dismissError} />
      )}

      <MemberPanels
        key={`panels-${squadCode}`}
        squadCode={squadCode}
        lobby={lobby}
        viewerId={session.user.id}
        typingIds={typing.typingIds}
        entering={readyEntrance}
      />

      <SquadChatDock
        key={squadCode}
        squadCode={squadCode}
        channel={channel}
        enabled={lobby.isMember}
        isReady={lobby.isReady}
        typers={typing.typers}
      />
    </div>
  )
}

interface MemberPanelsProps {
  squadCode: string
  lobby: LobbyView
  viewerId: string
  typingIds: ReadonlySet<string>
  entering: boolean
}

/**
 * The cover, the seats and the invite, with the offer of Discord Notices. An offer known with the first
 * paint goes below the seats where the panels stack, and below them all where they sit side by side. A
 * late one goes last at every width, so nothing on screen moves.
 */
function MemberPanels({ squadCode, lobby, viewerId, typingIds, entering }: MemberPanelsProps) {
  const offer = useNoticesOffer(viewerId, lobby.isOpen)
  const inPlace = offer?.timing === 'in_place'

  return (
    <>
      <LobbyColumns cover={<LobbyCover squad={lobby.squad} />}>
        <MembersPanel
          squadCode={squadCode}
          players={lobby.players}
          maxPlayers={lobby.maxPlayers}
          presence={lobby.presence}
          viewerId={viewerId}
          isReady={lobby.isReady}
          pending={!lobby.hasSnapshot}
          typingIds={typingIds}
        />
        {inPlace && <DiscordNoticesOffer offer={offer} className="lg:hidden" />}
        <MemberInvite squadCode={squadCode} lobby={lobby} entering={entering} />
      </LobbyColumns>
      {offer && <DiscordNoticesOffer offer={offer} className={inPlace ? 'max-lg:hidden' : ''} />}
    </>
  )
}

interface MemberInviteProps {
  squadCode: string
  lobby: LobbyView
  entering: boolean
}

/**
 * Nothing renders for a link that is not a valid Discord invite; the server preview is read only
 * once Ready.
 */
function MemberInvite({ squadCode, lobby, entering }: MemberInviteProps) {
  const invite = lobby.isReady && lobby.discordLink ? parseDiscordInvite(lobby.discordLink) : null
  const discord = useDiscordPreview(squadCode, invite !== null && lobby.squad !== null)

  if (!lobby.isReady) {
    return (
      <LockedInvite
        filled={lobby.players.length}
        total={lobby.maxPlayers}
        pending={!lobby.hasSnapshot}
      />
    )
  }
  if (!invite || !lobby.squad) return null

  return (
    <ReadyInvite
      invite={invite}
      squadName={lobby.squad.name}
      coverUrl={lobby.game?.coverUrl ?? null}
      call={lobby.discordCall}
      preview={discord.preview}
      previewPending={discord.pending}
      entering={entering}
    />
  )
}
