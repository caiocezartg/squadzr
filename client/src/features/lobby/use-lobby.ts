import { useCallback, useEffect, useMemo } from 'react'
import { isRoomLobbyResponse, type RoomDto } from '@squadzr/schemas'
import { useMySquadsCommands } from '@/features/my-squads'
import { useSquadBoardCommands } from '@/features/squad-board'
import { useSquadChatCommands } from '@/features/squad-chat'
import { useSession } from '@/hooks/use-session'
import { useAppNavigation } from '@/lib/navigation'
import type { RealtimeStatus } from '@/lib/ws-client'
import type { Player, PublicSquad } from '@/types'
import { rosterFromSnapshot, type PresenceState } from './squad-snapshot'
import { useSquadChannel, type SquadChannel } from './use-squad-channel'
import { useSquadAccess, useSquadData } from './use-squad-data'
import { useSquadMembership } from './use-squad-membership'

export interface LobbyView {
  /** The Squad is not there for this viewer (missing, expired or Ready to a non-member). */
  squadMissing: boolean
  /** The viewer is in the Squad: its details are the member view, or a snapshot has arrived. */
  isMember: boolean
  membershipRevoked: boolean
  squad: PublicSquad | null
  /** The game summary the rendered Squad carries, before and after a realtime snapshot. */
  game: PublicSquad['game'] | null
  players: Player[]
  maxPlayers: number
  presence: PresenceState
  /** The invite, which only a snapshot carries: a Squad's HTTP read never decides what the invite shows. */
  discordLink: string | null
  /** The Voice Call the invite lands in, which only a snapshot carries; null before it or for a Squad without one. */
  discordCall: RoomDto['discordCall']
  /** A snapshot has arrived, so the roster, Presence and readiness are the server's and not placeholders. */
  hasSnapshot: boolean
  /** The snapshot came from the socket, so what it says about readiness is what the viewer watched happen. */
  hasLiveSnapshot: boolean
  isReady: boolean
  /**
   * The Squad still has a slot. Before a snapshot the member view answers it, since a full Squad is Ready;
   * it is false while neither says so.
   */
  isOpen: boolean
  connectionStatus: RealtimeStatus
  /** The code of the latest realtime error, translated by the page; null when none shows. */
  errorCode: string | null
  dismissError: () => void
  leaveSquad: () => Promise<void>
}

/**
 * The Lobby's realtime side, held by the page above the Squad's read: the socket, the squad channel and the
 * snapshot. The channel joins while the read is still pending, so the snapshot is never held back by HTTP.
 * Only a signed-in viewer joins the squad channel, and not one the cache already knows is outside the Squad:
 * a non-member has no live channel, no snapshot and no Presence.
 */
export function useLobbyChannel(squadCode: string): SquadChannel {
  const session = useSession()
  const navigateApp = useAppNavigation()
  const board = useSquadBoardCommands()
  const { refreshMySquads } = useMySquadsCommands()
  const { discardSquadChat } = useSquadChatCommands()
  const userId = session?.user?.id
  const access = useSquadAccess(squadCode)

  const handleSquadRemoved = useCallback(
    (squadId: string) => {
      board.removeSquad(squadId)
      discardSquadChat(squadCode)
      void refreshMySquads()
      navigateApp('/squads')
    },
    [board, discardSquadChat, squadCode, refreshMySquads, navigateApp]
  )

  const channel = useSquadChannel({
    squadCode,
    enabled: !!userId && access !== 'non-member',
    onSquadRemoved: handleSquadRemoved,
  })

  // A revoked Membership leaves the page with the error alone, so the chat's history goes with it.
  const { membershipRevoked } = channel
  useEffect(() => {
    if (membershipRevoked) discardSquadChat(squadCode)
  }, [membershipRevoked, discardSquadChat, squadCode])

  return channel
}

export function useLobbyView(squadCode: string, channel: SquadChannel): LobbyView {
  const session = useSession()
  const board = useSquadBoardCommands()
  const details = useSquadData(squadCode)
  const userId = session?.user?.id

  // The snapshot is the live source of Squad metadata; HTTP only supplies it before the first snapshot
  // arrives. Both carry the game summary, so the game survives the snapshot replacing the Squad.
  const squad = channel.snapshot?.room ?? details?.room ?? null

  const { leaveSquad } = useSquadMembership({
    squadCode,
    squad,
    userId,
    board,
    notifySquadLeave: channel.notifySquadLeave,
  })

  // Roster, Presence and readiness come from the snapshot alone. Until it arrives they stay empty, so the
  // slots show as placeholders and nobody reads as online or ready.
  const players = useMemo(
    () => (channel.snapshot ? rosterFromSnapshot(channel.snapshot) : []),
    [channel.snapshot]
  )
  const maxPlayers = squad?.maxPlayers ?? 5
  const detailsHaveSlot =
    details !== null &&
    isRoomLobbyResponse(details) &&
    details.players.length < details.room.maxPlayers
  const discordLink = channel.snapshot?.room.discordLink ?? null
  const discordCall = channel.snapshot?.room.discordCall ?? null

  return {
    squadMissing: details === null,
    isMember: channel.snapshot !== null || (details !== null && isRoomLobbyResponse(details)),
    membershipRevoked: channel.membershipRevoked,
    squad,
    game: squad?.game ?? null,
    players,
    maxPlayers,
    presence: channel.presence,
    discordLink,
    discordCall,
    hasSnapshot: channel.snapshot !== null,
    hasLiveSnapshot: channel.snapshotIsLive,
    isReady: channel.snapshot?.readyAt != null,
    isOpen: channel.snapshot ? channel.snapshot.readyAt == null : detailsHaveSlot,
    connectionStatus: channel.status,
    errorCode: channel.errorCode,
    dismissError: channel.dismissError,
    leaveSquad,
  }
}
