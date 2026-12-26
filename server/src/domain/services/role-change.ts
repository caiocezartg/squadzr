import { grantableRoles, type UserRole } from '@squadzr/schemas'

/** What the role change is decided on, read under the lock on the actor's and the target's rows. */
export interface RoleChangeFacts {
  readonly actorId: string
  /** The actor's role as just re-read; null when the account is gone. */
  readonly actorRole: UserRole | null
  readonly targetId: string
  /** The target's role; null when no such user exists. */
  readonly targetRole: UserRole | null
  readonly newRole: UserRole
}

export type RoleChangeDecision =
  | 'actor_not_admin'
  | 'user_not_found'
  | 'own_role'
  | 'target_is_owner'
  | 'forbidden'
  | 'unchanged'
  | 'change'

/**
 * The role change rules, checked in order on the actor's role re-read under the lock, so an actor
 * just demoted or deleted is refused (403 `ADMIN_REQUIRED`). Nobody changes their own role or the
 * owner's, an admin manages only `user` and `moderator` accounts, and `owner` is never handed out.
 * A role the target already has is a no-op with no Audit Entry.
 */
export function decideRoleChange(facts: RoleChangeFacts): RoleChangeDecision {
  if (facts.actorRole !== 'admin' && facts.actorRole !== 'owner') return 'actor_not_admin'
  if (facts.targetRole === null) return 'user_not_found'
  if (facts.targetId === facts.actorId) return 'own_role'
  if (facts.targetRole === 'owner') return 'target_is_owner'
  const allowed = grantableRoles(facts.actorRole, facts.targetRole)
  if (!allowed.some((role) => role === facts.newRole)) return 'forbidden'
  if (facts.targetRole === facts.newRole) return 'unchanged'
  return 'change'
}
