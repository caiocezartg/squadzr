'use client'

import type { ReactNode } from 'react'
import { ExternalLinkIcon, SpeakerIcon } from '@/components/icons/sign-icons'
import { CopyIcon, LinkIcon, LockIcon } from '@/components/icons/squad-icons'
import { useTranslations } from 'next-intl'
import type { DiscordInviteLink, DiscordServerPreviewDto, SquadCallDto } from '@squadzr/schemas'
import { Button } from '@/components/ds/button'
import { CopySwap } from '@/components/ds/copy-swap'
import { SlotMeter } from '@/components/ds/slot-meter'
import { DiscordIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { useCopiedFlag } from '../use-copied-flag'

const COPIED_MS = 1_800

const MASKED_LINK = 'discord.gg/••••••••'

const FOOTER_CLASSES =
  'flex flex-col gap-2.5 border-t px-3.5 py-3 @2xl:flex-row @2xl:items-center @2xl:gap-3'
const ACTIONS_CLASSES = 'grid grid-cols-1 gap-2 min-[425px]:grid-cols-2 @2xl:flex @2xl:shrink-0'
const ACTION_CLASSES = 'max-sm:px-2.5 @2xl:px-4'

/** The call line stands where the stats row was and matches the locked panel's slots row. */
const CALL_CLASSES = 'flex min-h-12 items-center gap-3 border-t px-3.5 py-2.5'

const DIMMED_ACTIONS = [
  ['copyLink', CopyIcon],
  ['open', ExternalLinkIcon],
] as const

const TITLE_CLASSES = 'font-display text-[34px] leading-none font-black uppercase @2xl:text-[40px]'

interface LockedInviteProps {
  readonly filled: number
  readonly total: number
  /** The roster has not arrived yet: the meter and the slots left pulse as placeholders. */
  readonly pending?: boolean
  /** One element, laid out as the panel's last row. */
  readonly footer?: ReactNode
}

/**
 * Same height as the Ready panel, footer aside, so the column does not jump. The mask never carries a
 * character of the invite.
 */
export function LockedInvite({ filled, total, pending = false, footer }: LockedInviteProps) {
  const t = useTranslations('ds.invite')

  return (
    <section aria-labelledby="lobby-invite-locked-heading" className="bg-panel @container">
      <div className="flex flex-col gap-3.5 p-4.5 sm:p-5">
        <h2 id="lobby-invite-locked-heading" className={cn(TITLE_CLASSES, 'text-text-2')}>
          {t('lockedTitle')}
        </h2>

        <div className="bg-bg/45 flex flex-col [--icon-cut:color-mix(in_srgb,var(--color-bg)_45%,var(--color-panel))]">
          <div className="flex items-center gap-3.5 px-3.5 pt-3.5 pb-3">
            <span className="bg-raised text-discord-soft flex size-13 shrink-0 items-center justify-center rounded-2xl">
              <LockIcon aria-hidden="true" className="size-6" />
            </span>
            <p className="text-text-3 text-[14px] leading-snug font-semibold">{t('lockedBody')}</p>
          </div>
          <div className="border-line flex min-h-12 items-center justify-between gap-4 border-t px-3.5">
            <div className={cn('min-w-0', pending && 'animate-pulse')}>
              <SlotMeter filled={filled} total={total} tone="discord" />
            </div>
            {pending ? (
              <span aria-hidden="true" className="bg-track h-3 w-20 shrink-0 animate-pulse" />
            ) : (
              <span className="type-label text-text-3 shrink-0 text-right">
                {t('slotsLeft', { count: Math.max(0, total - filled) })}
              </span>
            )}
          </div>
          <LinkRow
            tone="border-line text-[#4a4c54]"
            link={MASKED_LINK}
            actions={DIMMED_ACTIONS.map(([label, Icon]) => (
              <Button key={label} variant="secondary" disabled className={ACTION_CLASSES}>
                {t(label)}
                <Icon />
              </Button>
            ))}
          />
          {footer && <div className="*:border-line *:min-h-12 *:border-t *:px-3.5">{footer}</div>}
        </div>
      </div>
    </section>
  )
}

interface ReadyInviteProps {
  readonly invite: DiscordInviteLink
  /** The Squad's name, which the server card carries when Discord has nothing better. */
  readonly squadName: string
  /** The game's cover, which stands in as the server's icon. */
  readonly coverUrl: string | null
  /** The Discord voice call the Squad meets in. `null` leaves the call line out. */
  readonly call: SquadCallDto | null
  /** The Discord server behind the invite. `null` falls back to the Squad's own name and cover. */
  readonly preview: DiscordServerPreviewDto | null
  /** The preview is still being read for the first time: the card holds its place with a skeleton. */
  readonly previewPending: boolean
  /** The viewer watched the Squad complete: the panel enters, and the sheen sweeps once. */
  readonly entering: boolean
}

/**
 * Server card from the Discord preview, else the Squad's cover and name; same structure, so nothing
 * moves. The sheen sweeps once.
 */
export function ReadyInvite({
  invite,
  squadName,
  coverUrl,
  call,
  preview,
  previewPending,
  entering,
}: ReadyInviteProps) {
  const t = useTranslations('ds.invite')
  const [copied, markCopied] = useCopiedFlag(COPIED_MS)

  const copyInvite = async () => {
    await navigator.clipboard.writeText(invite.href)
    markCopied()
  }
  const copyLabel = copied ? t('copied') : t('copyLink')
  const backdropUrl = preview?.backdropUrl ?? null

  return (
    <section
      aria-labelledby="lobby-invite-heading"
      className={cn(
        'bg-discord @container relative overflow-hidden text-white',
        entering && 'motion-safe:animate-invite-enter motion-reduce:animate-invite-fade'
      )}
    >
      {backdropUrl ? (
        <>
          <img
            src={backdropUrl}
            alt=""
            className="absolute inset-0 size-full object-cover opacity-30"
          />
          <span
            aria-hidden="true"
            className="from-discord/20 to-discord absolute inset-0 bg-linear-to-b"
          />
        </>
      ) : (
        <DiscordIcon
          aria-hidden="true"
          className="absolute -right-8 -bottom-12 size-52 text-white opacity-14"
        />
      )}
      {entering && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 hidden w-[24%] bg-linear-to-r from-white/0 via-white/14 to-white/0 motion-safe:block motion-safe:animate-invite-sheen"
        />
      )}

      <div className="relative flex flex-col gap-3.5 p-4.5 sm:p-5">
        <h2 id="lobby-invite-heading" className={TITLE_CLASSES}>
          {t('title')}
        </h2>

        <div className="bg-bg/32 flex flex-col [--icon-cut:color-mix(in_srgb,var(--color-bg)_32%,var(--color-discord))]">
          <div className="flex items-center gap-3.5 px-3.5 pt-3.5 pb-3">
            <ServerIcon src={preview?.iconUrl ?? coverUrl} pending={previewPending} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="type-label text-white/75">{t('serverInvite')}</span>
              {previewPending ? (
                <Skeleton className="h-5.5 w-3/5" />
              ) : (
                <span className="truncate text-[19px]/6 font-extrabold">
                  {preview?.name ?? squadName}
                </span>
              )}
            </div>
          </div>

          {call && <CallLine name={call.name} label={t('joinCall')} />}

          <LinkRow
            tone="border-white/10 text-white"
            link={
              <>
                <span className="text-white/60">{invite.host}</span>
                {invite.code}
              </>
            }
            actions={
              <>
                <Button
                  variant="glass"
                  aria-label={copyLabel}
                  className={ACTION_CLASSES}
                  onClick={() => void copyInvite()}
                >
                  <CopySwap
                    copied={copied}
                    idle={
                      <>
                        {t('copyLink')}
                        <CopyIcon className="size-5.5" />
                      </>
                    }
                    done={
                      <>
                        {t('copied')}
                        <CopyIcon copied className="size-5.5" />
                      </>
                    }
                  />
                </Button>
                <Button
                  variant="light"
                  href={invite.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  icon={<ExternalLinkIcon />}
                  iconPosition="end"
                  className={ACTION_CLASSES}
                >
                  {t('open')}
                </Button>
              </>
            }
          />
        </div>
      </div>
    </section>
  )
}

interface LinkRowProps {
  readonly tone: string
  readonly link: ReactNode
  readonly actions: ReactNode
}

function LinkRow({ tone, link, actions }: LinkRowProps) {
  return (
    <div className={cn(FOOTER_CLASSES, tone)}>
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        <LinkIcon aria-hidden="true" className="size-4 shrink-0 stroke-[2.4] opacity-70" />
        <span className="font-mono min-w-0 flex-1 truncate text-[14px] font-bold">{link}</span>
      </span>
      <div className={ACTIONS_CLASSES}>{actions}</div>
    </div>
  )
}

interface CallLineProps {
  /** The Discord voice call's name, shown as plain text whatever it holds (emoji, symbols). */
  readonly name: string
  readonly label: string
}

function CallLine({ name, label }: CallLineProps) {
  return (
    <p className={cn(CALL_CLASSES, 'border-white/10')}>
      <span className="type-label shrink-0 text-white/75">{label}</span>
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <SpeakerIcon aria-hidden="true" className="size-4 shrink-0 stroke-[2.4] opacity-70" />
        <span className="min-w-0 truncate text-[15px]/5 font-extrabold" title={name}>
          {name}
        </span>
      </span>
    </p>
  )
}

function Skeleton({ className }: { readonly className: string }) {
  return <span className={cn('block bg-white/16 motion-safe:animate-pulse', className)} />
}

interface ServerIconProps {
  /** The Discord server's icon, or the game's cover when Discord has none. */
  readonly src: string | null
  readonly pending: boolean
}

function ServerIcon({ src, pending }: ServerIconProps) {
  return (
    <span className="relative size-13 shrink-0">
      {pending ? (
        <Skeleton className="size-13 rounded-2xl" />
      ) : (
        src && <img src={src} alt="" className="block size-13 rounded-2xl object-cover" />
      )}
      <span className="bg-discord absolute -right-1 -bottom-1 flex size-5.5 items-center justify-center rounded-full text-white shadow-[0_0_0_2px_#3941a5]">
        <DiscordIcon aria-hidden="true" className="size-3" />
      </span>
    </span>
  )
}
