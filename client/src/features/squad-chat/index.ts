/**
 * Public interface of the Squad Chat capability: the data side of a Squad's chat and the pure helpers its
 * window draws with. The query key, the history cache and the optimistic send stay internal. The Lobby
 * reaches the chat only through this entry, and the chat never imports from the Lobby.
 *
 * - `SquadChatDock` is the Lobby's chat: the launcher and the window it opens, holding the chat's data.
 * - `useSquadTyping` says who is typing in the Squad, for the members panel and the chat footer; hold it
 *   where both can read it. `useTypingSender` (used by the dock) signals the viewer's own typing.
 * - `useSquadChatCommands` drops a Squad's chat cache when the viewer loses access to it.
 */
export { useSquadTyping } from './use-squad-typing'
export { useSquadChatCommands, type SquadChatCommands } from './squad-chat-commands'
export { SquadChatDock, type SquadChatDockProps } from './components/squad-chat-dock'
