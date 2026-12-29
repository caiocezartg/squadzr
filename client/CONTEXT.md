# Client Context

The web app where players find Squads, join them and follow them live. It presents the Server context's Squads through views and reuses its language (Squad, Membership, Presence, Open Squad, Ready Squad, Voice Call).

## Language

**Squad Board**:
The public board of Open Squads that a player can browse and join. Its search field filters the Squads already loaded, folding the term like Game Search does, and matches a Squad by its name, its Game's name or one of its Game's aliases ("lol" finds League of Legends).
_Avoid_: Catalog, lobby, room list, room browser

**Lobby**:
The live view of a single Squad for its members: who is in it, their Presence and, once the Squad is Ready, its Discord invite with the name of the Voice Call it lands in (read from the snapshot, never requested, absent for a Squad without one). A signed-in player who is not in the Squad sees its non-member view instead: the cover, the counter, a preview of its members and its open slots, and the invite locked, with a way to join. That view has no Presence and no live channel, and a visitor sees only a sign-in prompt.
_Avoid_: Squad Board, room page, waiting room

**My Squads**:
The view of the Squads a player hosts or holds a Membership in, including Ready Squads during their retention.
_Avoid_: My Rooms, dashboard, my lobbies

**Squad Chat**:
The chat window of a Squad's Lobby, shown only to its members behind a floating "Chat" button at the bottom-right: a non-modal panel above the button from 640px, a bottom sheet below. It lists the latest Chat Messages, other members' on the left and the viewer's on the right, grouped by author within 2 minutes under one header, with a day divider when the day changes. The viewer's message shows at once as pending under its client-generated id and the server's message replaces it; a failed send removes it and puts the text back in the composer. Links in a message (`http://`, `https://`, `www.`) are clickable and open in a new tab. The skeleton shows only the first time the window opens, never on a warm cache. While another member types, their tile in the members panel shows three mint dots beside the name and the window's footer reads "Ana is typing…" or "N people are typing…"; an entry ends 4 seconds after the last signal or when that member's message arrives. The viewer's own typing is never shown, and a Ready Squad shows none. When a Ready Squad's chat turns read-only, with the window open or not, a banner "Squad complete — the chat is now read-only" replaces the composer, the draft and any Cooldown are dropped, and a pending message refused as Ready is removed.
_Avoid_: Chatbox, messenger, DM

**Cooldown**:
The wait after a member sends 5 Chat Messages in 10 seconds, or after the API refuses a send as rate-limited: the composer shows an amber "Easy there — send again in Ns" over a bar that drains to empty, cannot send, keeps the draft editable and unlocks by itself. The client counts its own stored sends, so it usually starts before the server has to refuse; a server refusal starts it from `retryAfterMs`, else `Retry-After`, else 10 seconds. Screen readers hear it once when it starts.
_Avoid_: Timeout, mute, slow mode

**Chat Message**:
One entry of a Squad Chat as the member sees it: the author's name, avatar, the `HH:mm` send time and the body, which is always rendered as text, never as HTML.
_Avoid_: Post, comment

**Notification**:
One row of the bell's panel, one per action that happened to the viewer's Squads, drawn by its type with its own media, badge and message: a Squad that filled (the game cover with a Discord badge, and the Squads the viewer left for it), a Squad the viewer inherited (the cover with a crown), a member who left (their avatar), and a Squad that was closed (a grey cover). All but the last open the Squad's Lobby; a closed Squad has no Lobby, so its row opens the Squad Board. Any notification pushed to the viewer also reads My Squads again, because a Squad Release changes the viewer's list.
_Avoid_: Alert, toast, message

**Player Profile**:
A dialog (a bottom sheet below 768px) that shows a person's photo, name, when they joined, how many Squads they completed, in how many Games, their latest Squad and their five most played Games, each with a bar sized against the first. The URL carries it as `?player=<id>`, so it opens over whichever page is below it without leaving it (the Lobby keeps its live channel and Presence), a shared link opens it over the Squad Board, and Back closes it. It opens from a member's photo or name on a Lobby tile, in the member view and in the non-member one, and from "My profile" in the account menu; the Squad card's photos and the notifications do not open it. A profile already seen opens at once from the cache and is read again in the background; the skeleton is only for a person nobody read before, and hovering a tile reads the profile ahead. A person with no completed Squad shows only their identity and an invitation to find a Squad (their own profile) or a sentence (anyone else's); the viewer's own profile carries a YOU mark.
_Avoid_: User page, public profile, player card

**Settings**:
The page `/settings`, opened from the account menu: who the viewer is here (name and picture, read-only, since both follow Discord at each sign-in) and the switch of their Discord Notices, a Server term. A visitor sees a sign-in prompt, and search engines never list it. Each is a plain row: a name, one line and its control. The switch stands on only while the server says notices are on. Off for a person who never had notices, or whose last message Discord refused: it leaves for Discord's page that adds the bot. Off because they turned it off: it turns on directly, and a refusal then offers that page. The return from Discord turns notices on by itself, once, and only with the `state` this tab sent; the query leaves the URL before anything is called, so a reload, Back or a pasted link never does. A session that ended meanwhile asks for a sign-in. The row is absent when the server sends no notices. The language switch also saves the language the notices are written in. The last row deletes the account (an Account Deletion, a Server term): its dialog says what goes and what stays and unlocks its button once the person types the confirmation word of their language, in any letter case. It then leaves as a sign-out does, and the socket the server closes meanwhile does not reload that tab. A failed request counts as a deletion only when the person's public profile answers that they no longer exist. The Owner's row says why their account cannot be deleted and has no button.
_Avoid_: Preferences, account page, profile

**Notices Offer**:
A floating card in the Lobby of an Open Squad, with a sample of the message. It offers Discord Notices to a member who never had them, or whose last message Discord refused, and not to one who turned them off. It shows after 5 seconds of that visit with the tab visible, and only then is the status read. It is never on screen together with the chat or a dialog: it waits for them, and steps aside when one opens. Turning notices on leaves for Discord and comes back to Settings. That, "Not now", the close button and Escape are answers, kept in that browser's storage, and an answered offer never returns. Leaving the Lobby is not an answer.
_Avoid_: Banner, popup, onboarding

**Public Page**:
A page made to be found in search: the landing, the Privacy Policy, the Terms of Use and the Game Pages. Each has one URL per language, English unprefixed and Portuguese under `/pt-br` (`/terms` and `/pt-br/terms`), and the URL alone decides its language; an unprefixed one sends a visitor whose choice (the language cookie, then the browser language) is Portuguese to its `/pt-br` twin. The app (the Squad Board, the Lobby, the admin panel) keeps one URL and renders in the visitor's choice.
_Avoid_: Marketing page, static page, localized route

**Game Page**:
The Public Page of one Listed Game, `/games/<slug>` and `/pt-br/games/<slug>`: the game on the left (its images and trailer, its name, who made it and for what, IGDB's English summary, its facts and similar games) and its Open Squads live on the right, joinable there by the board's rules, with one call that opens the create dialog with the game chosen (`/squads?create=1&game=<slug>`). It explains nothing about Squadzr. The game comes from the catalog, and a game no import has detailed yet shows what the catalog does know; the Squads are the Squad Board's own list and realtime events, filtered by game. YouTube is asked for nothing until the visitor plays the trailer. Only a slug that passes the API's slug contract as it is has a page; an unknown or delisted slug answers the app's 404. Slugs are not unique: the page shows the Listed game the slug resolves to, and only that game owns it. A popular game (the first 20) that owns its page is indexable, listed in the sitemap and linked from the landing; a popular game whose slug another game owns links to its Squads on the board instead. Any other Listed game's page, or every page while that list cannot be read, is `noindex, follow`.
_Avoid_: Game landing, game detail, game hub
