import { useEffect, useState } from 'react'
import { takeInstallReturn, type InstallReturn } from './discord-install'

/**
 * The return from Discord this visit brought, if any. It is taken off the URL as the page mounts, so
 * Strict Mode's second pass finds nothing, and held in state: whoever acts on it does so in a later
 * effect, which runs once.
 */
export function useInstallReturn(): InstallReturn | null {
  const [installReturn, setInstallReturn] = useState<InstallReturn | null>(null)

  useEffect(() => {
    const taken = takeInstallReturn()
    if (taken) setInstallReturn(taken)
  }, [])

  // On a full load this page mounts before the App Router listens to history writes, so the write above
  // leaves Next's router with the old address, which its next refresh would put back. It hears this one
  // only because the state is null: a write that carries the router's own state is taken for one of its
  // own and skipped. The router copies that state onto the entry itself, so nothing is lost.
  useEffect(() => {
    if (!installReturn) return
    const { pathname, search, hash } = window.location
    window.history.replaceState(null, '', `${pathname}${search}${hash}`)
  }, [installReturn])

  return installReturn
}
