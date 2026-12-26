'use client'

import { useId, useState, type FormEvent } from 'react'
import { EnterIcon } from '@/components/icons/squad-icons'
import { useTranslations } from 'next-intl'
import { useAppNavigation } from '@/lib/navigation'
import { lobbyHref, parseSquadCode } from '@/lib/squad-links'
import { cn } from '@/lib/utils'

interface SidebarCodeFormProps {
  /** Called once the code leads to its Squad's Lobby. */
  readonly onNavigate?: () => void
}

/**
 * The join-by-code form. A valid code (six letters or digits, in either case) opens its Squad's Lobby,
 * where a signed-in viewer chooses to join and a visitor is asked to sign in. Anything else shows its
 * message in place and sends no request.
 */
export function SidebarCodeForm({ onNavigate }: SidebarCodeFormProps) {
  const t = useTranslations('ds.shell')
  const navigate = useAppNavigation()
  const inputId = useId()
  const messageId = useId()
  const [code, setCode] = useState('')
  const [invalid, setInvalid] = useState(false)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const parsed = parseSquadCode(code)
    setInvalid(parsed === null)
    if (parsed === null) return

    setCode('')
    onNavigate?.()
    navigate(lobbyHref(parsed))
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="bg-card focus-within:shadow-[inset_0_0_0_1.5px_var(--color-track)] flex items-center gap-1.5 py-0.75 pr-0.75 pl-3">
        <label htmlFor={inputId} className="sr-only">
          {t('codeLabel')}
        </label>
        <span aria-hidden="true" className="font-mono text-muted text-[13px]">
          #
        </span>
        <input
          id={inputId}
          type="text"
          value={code}
          onChange={(event) => {
            setCode(event.target.value)
            setInvalid(false)
          }}
          placeholder={t('codePlaceholder')}
          maxLength={7}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid}
          aria-describedby={invalid ? messageId : undefined}
          className="font-mono text-text placeholder:text-faint min-w-0 flex-1 bg-transparent py-2.5 text-[13px] font-bold tracking-widest uppercase outline-none"
        />
        <button
          type="submit"
          aria-label={t('codeSubmit')}
          className={cn(
            'press bg-line [--icon-cut:var(--color-line)] text-text hover-fine:bg-track hover-fine:[--icon-cut:var(--color-track)] focus-visible:outline-mint flex size-9.5 shrink-0 items-center justify-center',
            'focus-visible:outline-2 focus-visible:-outline-offset-2'
          )}
        >
          <EnterIcon aria-hidden className="size-5" />
        </button>
      </div>
      {invalid && (
        <p id={messageId} role="alert" className="text-danger mt-2 px-1 text-xs font-semibold">
          {t('codeInvalid')}
        </p>
      )}
    </form>
  )
}
