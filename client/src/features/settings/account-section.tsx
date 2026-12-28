import { useTranslations } from 'next-intl'
import type { SessionDto } from '@squadzr/schemas'
import { Avatar } from '@/components/ds/avatar'

/** Who the viewer is here. Both come from Discord at each sign-in, so there is nothing to edit. */
export function AccountSection({ user }: { readonly user: SessionDto['user'] }) {
  const t = useTranslations('settings.account')

  return (
    <section aria-label={t('title')} className="flex items-center gap-3.5 py-4.5">
      <Avatar size={44} playerId={user.id} name={user.name} image={user.image} />
      <div className="min-w-0">
        <p title={user.name} className="truncate text-base/6 font-semibold">
          {user.name}
        </p>
        <p className="text-text-3 mt-0.5 text-sm/5.25">{t('followsDiscord')}</p>
      </div>
    </section>
  )
}
