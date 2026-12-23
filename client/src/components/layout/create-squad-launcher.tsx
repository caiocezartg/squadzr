'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { useDialogPresence } from '@/components/ds/use-dialog-presence'
import { useSession } from '@/hooks/use-session'
import { signInWithDiscord } from '@/lib/auth-client'
import { readGameBySlug } from '@/lib/game-by-slug'
import { CREATE_GAME_PARAMETER, CREATE_PARAMETER } from '@/lib/squad-links'
import { whenIdle } from '@/lib/when-idle'
import type { CreateSquadDialog } from '@/features/squad-creation'
import type { Game } from '@/types'
import { CreateSignInPrompt } from './create-sign-in-prompt'

type CreateDialogComponent = typeof CreateSquadDialog

// The dialog loads on its own, so the Lobby's initial JavaScript does not carry it. The shell preloads it
// when the page is idle.
const loadCreateDialog = () => import('@/features/squad-creation').then((m) => m.CreateSquadDialog)

interface CreateSquadLauncher {
  /** Opens the create dialog for a signed-in viewer, and asks a visitor to sign in first. */
  readonly requestCreate: () => void
}

const CreateSquadLauncherContext = createContext<CreateSquadLauncher | undefined>(undefined)

/** The shell's way to start creating a squad, from the sidebar or from a page's own button. */
export function useCreateSquadLauncher(): CreateSquadLauncher {
  const launcher = useContext(CreateSquadLauncherContext)
  if (!launcher) throw new Error('useCreateSquadLauncher needs a CreateSquadLauncher above it')
  return launcher
}

/**
 * Owns the one create-Squad dialog of the shell, so it opens the same way on the board and in the
 * Lobby. The dialog never shows a loading state: it is fetched when the page is idle, and a request
 * that comes sooner waits for it before it opens. Both dialogs are mounted while they are shown and
 * leave the tree after their exit transition, so each open starts from a fresh dialog.
 *
 * A visitor gets a sign-in prompt instead, which returns to the same page with `?create=1`. A
 * signed-in viewer who arrives with `?create=1` gets the dialog once, with the parameter dropped. With
 * `&game=<slug>` beside it (a Game Page's button) the dialog opens with that game chosen; a game that
 * cannot be read leaves the choice to the player.
 */
export function CreateSquadLauncher({ children }: { readonly children: ReactNode }) {
  const session = useSession()
  const pathname = usePathname()
  const params = useSearchParams()
  const signedIn = Boolean(session?.user)
  const [Dialog, setDialog] = useState<CreateDialogComponent | null>(null)
  const [initialGame, setInitialGame] = useState<Game | null>(null)
  // Only the latest request opens the dialog, so a slow game read never replaces a dialog the player
  // opened meanwhile.
  const latestRequestRef = useRef(0)
  const createDialog = useDialogPresence()
  const signInPrompt = useDialogPresence()
  const { show: showCreateDialog } = createDialog
  const { show: showSignInPrompt } = signInPrompt

  const openDialog = useCallback(
    async (gameSlug: string | null) => {
      const request = ++latestRequestRef.current
      const [loaded, game] = await Promise.all([
        loadCreateDialog(),
        gameSlug === null ? null : readGameBySlug(gameSlug),
      ])
      if (request !== latestRequestRef.current) return

      setDialog(() => loaded)
      setInitialGame(game)
      showCreateDialog()
    },
    [showCreateDialog]
  )

  const request = useCallback(
    (gameSlug: string | null) => {
      if (signedIn) void openDialog(gameSlug)
      else showSignInPrompt()
    },
    [signedIn, openDialog, showSignInPrompt]
  )
  const requestCreate = useCallback(() => request(null), [request])

  useIdlePreload(signedIn)
  useCreateParameter({ signedIn, request })

  const closePrompt = () => {
    signInPrompt.hide()
    dropCreateParameters(pathname, params)
  }

  const launcher = useMemo(() => ({ requestCreate }), [requestCreate])

  return (
    <CreateSquadLauncherContext value={launcher}>
      {children}
      {Dialog && createDialog.mounted && signedIn && (
        <Dialog
          key={createDialog.key}
          open={createDialog.open}
          initialGame={initialGame}
          onClose={createDialog.hide}
          onOpenChangeComplete={createDialog.exited}
        />
      )}
      {signInPrompt.mounted && !signedIn && (
        <CreateSignInPrompt
          key={signInPrompt.key}
          open={signInPrompt.open}
          onOpenChangeComplete={signInPrompt.exited}
          onClose={closePrompt}
          onSignIn={() => void signInWithDiscord(createReturnPath(pathname, params))}
        />
      )}
    </CreateSquadLauncherContext>
  )
}

/** Fetches the create dialog once the browser has nothing else to do, so its first open is instant. */
function useIdlePreload(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return

    return whenIdle(() => void loadCreateDialog())
  }, [enabled])
}

/** Acts on `?create=1`, with the game beside it, when a page loads, once per visit to the URL. */
function useCreateParameter({
  signedIn,
  request,
}: {
  readonly signedIn: boolean
  readonly request: (gameSlug: string | null) => void
}): void {
  const pathname = usePathname()
  const params = useSearchParams()
  const wanted = params.get(CREATE_PARAMETER) === '1'

  useEffect(() => {
    if (!wanted) return

    request(params.get(CREATE_GAME_PARAMETER))
    // A visitor keeps the parameters, so the sign-in prompt's return path carries them.
    if (signedIn) dropCreateParameters(pathname, params)
  }, [wanted, signedIn, request, pathname, params])
}

/** The page the visitor is on, asking for the create dialog once they are back. */
function createReturnPath(pathname: string, params: URLSearchParams): string {
  const next = new URLSearchParams(params)
  next.set(CREATE_PARAMETER, '1')
  return `${pathname}?${next}`
}

/** Writes the URL without the create request, the way the board writes its own search: no navigation, no request. */
function dropCreateParameters(pathname: string, params: URLSearchParams): void {
  const next = new URLSearchParams(params)
  next.delete(CREATE_PARAMETER)
  next.delete(CREATE_GAME_PARAMETER)
  const search = next.size > 0 ? `?${next}` : ''
  window.history.replaceState(null, '', `${pathname}${search}`)
}
