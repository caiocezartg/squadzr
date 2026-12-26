import type { ButtonHTMLAttributes, Ref } from 'react'
import { ChevronRightIcon } from '@/components/icons/sign-icons'
import type { SessionDto } from '@squadzr/schemas'
import { Avatar } from '@/components/ds/avatar'

interface AccountButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly user: SessionDto['user']
  readonly ref?: Ref<HTMLButtonElement>
}

/**
 * The account button at the foot of the sidebar: the avatar with its presence dot, the name and a
 * chevron that points where the menu opens: right beside the fixed sidebar, up in the drawer, and
 * turns to face back while it is open. The menu that opens from it attaches its own trigger behaviour through the props, and the
 * server render and the first paint show this same button before that menu's code has arrived.
 */
export function AccountButton({ user, ref, ...button }: AccountButtonProps) {
  return (
    <button
      type="button"
      {...button}
      ref={ref}
      className="press group bg-card text-text hover-fine:bg-raised focus-visible:outline-mint flex w-full items-center gap-2.5 py-2 pr-3 pl-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2"
    >
      <span className="relative shrink-0">
        <Avatar
          size={34}
          playerId={user.id}
          name={user.name}
          image={user.image}
          surface="#121317"
        />
        <span
          aria-hidden="true"
          className="bg-mint absolute -right-px -bottom-px size-2.5 rounded-full shadow-[0_0_0_2px_#121317]"
        />
      </span>
      <span className="type-ui min-w-0 flex-1 truncate text-[13px]">{user.name}</span>
      <ChevronRightIcon
        aria-hidden
        className="text-muted size-3.5 shrink-0 -rotate-90 transition-transform duration-200 ease-out group-data-popup-open:rotate-90 motion-reduce:transition-none lg:rotate-0 lg:group-data-popup-open:rotate-180"
        strokeWidth={2.4}
      />
    </button>
  )
}
