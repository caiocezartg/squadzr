/** The live realtime connections of a person, in every tab and device. */
export interface UserConnections {
  /** Ends all of them as an ended session does. */
  closeAll(userId: string): void
}
