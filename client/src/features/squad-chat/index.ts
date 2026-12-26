/**
 * Public interface of Squad Chat. The query key, the cache and the optimistic send stay internal;
 * the Lobby imports only from here, and the chat never imports from the Lobby.
 *
 * Hold `useSquadTyping` where both the members panel and the chat footer can read it.
 */
export { useSquadTyping } from './use-squad-typing'
export { useSquadChatCommands, type SquadChatCommands } from './squad-chat-commands'
export { SquadChatDock, type SquadChatDockProps } from './components/squad-chat-dock'
