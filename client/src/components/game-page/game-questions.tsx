import { useTranslations } from 'next-intl'
import { SectionEyebrow } from '@/components/landing/section-eyebrow'
import { cn } from '@/lib/utils'
import { isLongGameName, type GameMessageValues } from './game-page-texts'

interface GameQuestion {
  readonly id: string
  readonly question: string
  readonly answer: string
}

/**
 * A Game Page's questions: whether the game has an Open Squad right now, how many players a Squad
 * takes and whether it is free, each answered from the same facts as the rest of the page. Every
 * answer is open, so it is in the server HTML as text; the items wear the landing FAQ's look.
 */
export function GameQuestions({
  values,
  openSquadCount,
}: {
  readonly values: GameMessageValues
  readonly openSquadCount: number
}) {
  const t = useTranslations('games.faq')
  const { name } = values
  const questions: readonly GameQuestion[] = [
    {
      id: 'available',
      question: t('available.question', { name }),
      answer: t('available.answer', { name, count: openSquadCount }),
    },
    {
      id: 'size',
      question: t('size.question', { name }),
      answer: t('size.answer', values),
    },
    {
      id: 'free',
      question: t('free.question'),
      answer: t('free.answer', { name }),
    },
  ]

  return (
    <section className="px-4 py-20 sm:px-6 sm:py-28">
      <div className="mx-auto flex max-w-310 flex-col gap-10 lg:flex-row lg:gap-14">
        <div className="flex min-w-0 flex-col gap-3.5 lg:flex-[1_1_320px]">
          <SectionEyebrow>{t('label')}</SectionEyebrow>
          <h2
            className={cn(
              'type-panel-title text-balance wrap-anywhere',
              isLongGameName(name) ? 'text-[28px] sm:text-[40px]' : 'sm:text-[56px]'
            )}
          >
            {t('title', { name })}
          </h2>
        </div>
        <ul className="flex min-w-0 flex-col gap-1 lg:flex-[2_1_560px]">
          {questions.map((item, index) => (
            <li
              key={item.id}
              className="bg-panel flex gap-4 px-4 py-5 sm:gap-4.5 sm:px-5.5 sm:py-6"
            >
              <span
                aria-hidden="true"
                className="font-mono text-muted w-7 shrink-0 pt-1 text-xs font-bold"
              >
                {String(index + 1).padStart(2, '0')}
              </span>
              <div className="flex min-w-0 flex-col gap-2">
                <h3 className="text-text text-base font-bold break-words sm:text-[17px]">
                  {item.question}
                </h3>
                <p className="text-text-3 text-[15px]/[1.65] break-words">{item.answer}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
