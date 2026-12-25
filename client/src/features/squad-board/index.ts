/**
 * Public interface. The page is the `page` entry, so a command caller never pulls it in and closes
 * an import cycle.
 */
export { useSquadBoardCommands, type SquadBoardCommands } from './squad-board-cache'
export { OpenSquadCount } from './open-squad-count'
