'use client'

import type { ComponentType } from 'react'
import { useTranslations } from 'next-intl'
import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
import { CrownIcon, LockIcon, ReadyIcon, type IconProps } from '@/components/icons/squad-icons'
import { DiscordIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import type { NoticesActivation } from '../use-notices-activation'
import { NoticesSwitch } from './notices-switch'

/** The three moments a person is told about, in the order they matter to them. */
const MOMENTS = [
  ['completed', ReadyIcon],
  ['host', CrownIcon],
  ['closed', LockIcon],
] as const satisfies readonly (readonly [string, ComponentType<IconProps>])[]

interface NoticesPanelProps {
  readonly status: DiscordNoticesStatusDto
  readonly activation: NoticesActivation
}

/**
 * What the notices are, and the one thing to do about them. The ground follows the Lobby's invite: dark
 * while notices are off, Discord's blurple once they are on.
 */
export function NoticesPanel({ status, activation }: NoticesPanelProps) {
  const t = useTranslations('settings.notices')
  const on = status.enabled
  // On the blurple only plain white keeps its contrast, over the mark included.
  const quiet = on ? 'text-white' : 'text-text-3'

  return (
    <section
      aria-labelledby="discord-notices-heading"
      className={cn(
        '@container relative overflow-hidden transition-colors duration-200',
        on ? 'bg-discord text-white' : 'bg-panel'
      )}
    >
      <DiscordIcon
        aria-hidden="true"
        className={cn(
          'absolute -right-10 -bottom-16 size-64 text-white transition-opacity duration-200',
          on ? 'opacity-7' : 'opacity-[0.025]'
        )}
      />
      <div className="relative grid gap-x-14 gap-y-7 p-4.5 sm:p-7 @4xl:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h2
            id="discord-notices-heading"
            className="font-display text-[34px] leading-none font-black uppercase @2xl:text-[40px]"
          >
            {t('title')}
          </h2>
          <p className={cn('type-body max-w-104 text-pretty', quiet)}>{t('description')}</p>
        </div>

        <NoticesSwitch status={status} activation={activation} />

        <ul className="flex flex-col gap-5 self-center @4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1">
          {MOMENTS.map(([moment, Icon]) => (
            <li
              key={moment}
              className={cn(
                'flex items-start gap-4',
                on
                  ? '[--icon-accent:white] [--icon-cut:var(--color-discord)]'
                  : '[--icon-accent:var(--color-discord-soft)] [--icon-cut:var(--color-panel)]'
              )}
            >
              <Icon aria-hidden="true" className="mt-0.5 size-7 shrink-0" />
              <div>
                <p className="type-ui text-[17px]/6">{t(`moments.${moment}.title`)}</p>
                <p className={cn('text-sm/5.5 font-medium', quiet)}>
                  {t(`moments.${moment}.text`)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p
        className={cn(
          'relative border-t px-4.5 py-4 text-[13px]/5 font-medium sm:px-7',
          on ? 'bg-bg/20 border-white/16 text-white' : 'border-line text-text-3'
        )}
      >
        {t.rich('removal', { path: (chunks) => <strong className="font-bold">{chunks}</strong> })}
      </p>
    </section>
  )
}
