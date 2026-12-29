/** What a broadcast needs to name a Squad. */
export interface SquadReference {
  readonly roomId: string
  readonly roomCode: string
}

export type DeleteAccountOutcome =
  | {
      readonly status: 'deleted'
      /** The Squads the person hosted. */
      readonly deletedSquads: readonly SquadReference[]
      /** The other Squads they were a member of. */
      readonly updatedSquads: readonly SquadReference[]
    }
  /** The Owner's account is never deleted. */
  | { readonly status: 'owner' }
  | { readonly status: 'not_found' }

export interface IAccountRepository {
  /**
   * Deletes the person and everything that is theirs in one transaction: the Squads they host, Ready ones
   * included, their Memberships, and what cascades from the user row. An Open Squad they had joined
   * advances its Squad Activity; a Ready one is left as it was. The lock order is documented in
   * `user-lock.ts`. A deadlock, or a Squad that appeared while the locks were taken, runs it again, three
   * attempts in all.
   */
  delete(userId: string): Promise<DeleteAccountOutcome>
}
