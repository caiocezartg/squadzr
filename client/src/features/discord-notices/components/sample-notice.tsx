import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'

/**
 * What the bot's message looks like on Discord, for an example Squad. The words are the server's
 * (`discord-notice-words.ts`). It is a picture: read as one text, with nothing in it to press.
 */
export function SampleNotice() {
  const t = useTranslations('settings.offer.sample')
  const locale = useLocale()

  return (
    <div role="img" aria-label={t('alt')} className="flex gap-2.5 bg-white/4 p-3 text-[13px]/4.75">
      <span
        aria-hidden="true"
        className="bg-bg flex size-8 shrink-0 items-center justify-center rounded-full"
      >
        {/* The logo's mark alone: the picture is as wide as the mark, and the rest is cut. */}
        <img src="/squadzr-logo.svg" alt="" className="h-4.5 w-3.25 object-cover object-left" />
      </span>
      <div aria-hidden="true" className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5">
          <b>SQUADZR</b>
          <span className="bg-discord rounded-[3px] px-1 text-[9px]/3.5 font-semibold">
            {t('app')}
          </span>
          <span className="text-muted text-[11px]">{t('time')}</span>
        </p>
        <p className="mt-0.5 mb-1.5">{t.rich('sentence', { b: (words) => <b>{words}</b> })}</p>
        <div className="border-mint bg-track rounded-sm border-l-3 px-2.5 py-2">
          <p className="font-bold">{t('squad')}</p>
          <p className="text-text-3 text-xs">Valorant · {t('players')}</p>
          <SquadPreview key={locale} locale={locale} />
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-semibold">
          <span className="rounded-[5px] bg-white/12 px-2.5 py-1.5">{t('joinCall')}</span>
          <span className="rounded-[5px] bg-white/12 px-2.5 py-1.5">{t('openSquad')}</span>
        </div>
      </div>
    </div>
  )
}

/** A real Squad preview, kept as a file per language. Its space is held, and given up if it does not load. */
function SquadPreview({ locale }: { readonly locale: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null

  return (
    <img
      src={`/notices/squad-complete-${locale}.webp`}
      alt=""
      width={640}
      height={336}
      onError={() => setFailed(true)}
      className="bg-raised mt-1.5 block h-auto w-full rounded-sm"
    />
  )
}
