export function adminUserHref(id: string): string {
  return `/admin/users/${encodeURIComponent(id)}`
}

export const ADMIN_USERS_HREF = '/admin/users'
