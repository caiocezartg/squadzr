'use client'

import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import { CreateIcon } from '@/components/icons/squad-icons'
import { useCreateSquadLauncher } from './create-squad-launcher'
import { SidebarCodeForm } from './sidebar-code-form'

interface SidebarActionsProps {
  readonly onNavigate: (() => void) | undefined
}

/**
 * Creating a Squad, and joining one by its code. The code field opens under the buttons, focused, and
 * takes no room until then. The `#` button closes it only while it is empty; Escape clears and closes it.
 */
export function SidebarActions({ onNavigate }: SidebarActionsProps) {
  const t = useTranslations('ds.shell')
  const { requestCreate } = useCreateSquadLauncher()
  const [codeOpen, setCodeOpen] = useState(false)
  const [code, setCode] = useState('')
  const formId = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const closeCode = () => {
    setCode('')
    setCodeOpen(false)
  }

  const handleToggle = () => {
    if (!codeOpen) setCodeOpen(true)
    else if (code === '') closeCode()
    else inputRef.current?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !codeOpen) return
    // This Escape is the field's: the drawer around it stays open.
    event.stopPropagation()
    closeCode()
    toggleRef.current?.focus()
  }

  return (
    <div onKeyDown={handleKeyDown} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Button
          icon={<CreateIcon />}
          onClick={() => {
            onNavigate?.()
            requestCreate()
          }}
          className="min-w-0 flex-1"
        >
          {t('createSquad')}
        </Button>
        <Button
          ref={toggleRef}
          variant="secondary"
          mono
          aria-label={t('codeLabel')}
          aria-expanded={codeOpen}
          aria-controls={codeOpen ? formId : undefined}
          onClick={handleToggle}
          className="w-11 px-0 text-base"
        >
          #
        </Button>
      </div>
      {codeOpen && (
        <SidebarCodeForm
          id={formId}
          inputRef={inputRef}
          code={code}
          onCodeChange={setCode}
          onJoin={() => {
            closeCode()
            onNavigate?.()
          }}
        />
      )}
    </div>
  )
}
