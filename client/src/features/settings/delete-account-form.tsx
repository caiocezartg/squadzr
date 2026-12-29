'use client'

import { useId, useState, type FormEvent } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import type { DeletionProblem } from './account-deletion'
import { DeletionConsequences } from './deletion-consequences'

interface DeleteAccountFormProps {
  readonly deleting: boolean
  readonly problem: DeletionProblem | null
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

/** What deleting the account does, and the word that unlocks the button. Letter case does not matter. */
export function DeleteAccountForm({
  deleting,
  problem,
  onConfirm,
  onCancel,
}: DeleteAccountFormProps) {
  const t = useTranslations('settings.deleteAccount')
  const locale = useLocale()
  const inputId = useId()
  const [typed, setTyped] = useState('')
  const confirmed = typed.trim().toLocaleUpperCase(locale) === t('word')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (confirmed && !deleting) onConfirm()
  }

  // Nothing is disabled while the account is being deleted: a disabled element would lose the focus.
  return (
    <form onSubmit={submit} className="flex flex-col px-6 pt-3 pb-6">
      <p className="type-body text-text-2">{t('body')}</p>
      <DeletionConsequences />
      <label htmlFor={inputId} className="text-text-2 pt-5 text-sm">
        {t.rich('wordLabel', {
          word: t('word'),
          strong: (chunks) => <b className="text-text">{chunks}</b>,
        })}
      </label>
      <input
        id={inputId}
        type="text"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        readOnly={deleting}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        className="text-text mt-2 h-11 w-full bg-[#0c0d10] px-4 text-base font-medium shadow-[inset_0_0_0_1px_var(--color-line)] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--color-mint)]"
      />
      <div aria-live="polite">
        {problem && (
          <p role="alert" className="text-danger pt-3 text-[13px] font-semibold">
            {t(`problems.${problem}`)}
          </p>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2 pt-6">
        <Button type="button" variant="ghost" onClick={onCancel} aria-disabled={deleting}>
          {t('cancel')}
        </Button>
        <Button type="submit" variant="danger" disabled={!confirmed} aria-disabled={deleting}>
          {deleting ? t('confirming') : t('confirm')}
        </Button>
      </div>
    </form>
  )
}
