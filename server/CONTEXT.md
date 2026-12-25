# Server Context

This context owns the concepts and rules used to form and coordinate Squads.

## Language

**Squad**:
A group being formed for a multiplayer match, with a fixed capacity, the Platform it plays on (when its Game has any), a code to join it, the Voice Call its Discord invite points to (stored with the Squad when it is created, its name shown to members) and, once Ready, that invite for its members (withheld in member API responses and realtime snapshots while Open, for the host too). Every Squad payload carries a summary of its Game, including the Game's aliases as stored, so the Squad Board can search by them without asking the catalog.
_Avoid_: Room, party, premade, lobby

**Platform**:
Where a Squad's group plays a Game, one of a fixed list in display order: PC, PS5, PS4, Xbox Series, Xbox One, Switch 2, Switch and Mobile. A Game carries the Platforms the Catalog Import found for it (possibly none), and a Squad carries exactly one of its Game's Platforms, chosen by the host when forming it: it is required when the Game has Platforms and absent when it has none, and `POST /api/rooms` refuses anything else with 400 `INVALID_PLATFORM`. It is not a store (Steam, Epic) and a Squad has only one, so crossplay is not modelled. A Squad created before Platforms existed has none.
_Avoid_: Store, launcher, console, device

**Membership**:
The durable association between a user and a Squad.
_Avoid_: Presence, connection, viewer

**Presence**:
The transient participation of a member in a Squad's live experience. A member is online while at least one healthy live session is participating in that Squad.
_Avoid_: Membership, player

**Squad Activity**:
The most recent durable change to a Squad's membership.
_Avoid_: Room Activity, Presence, connection, view

**Open Squad**:
A Squad that is accepting new memberships while it is being formed.
_Avoid_: Open Room, waiting room, active room

**Ready Squad**:
A Squad that has reached its required capacity and no longer accepts membership changes. The join that fills it also writes its Squad Record and runs the Squad Release of its members. The cleanup deletes it 60 minutes after it became Ready; its Squad Record stays.
_Avoid_: Ready Room, completed room, waiting room

**Squad Record**:
The immutable account of a Squad that became Ready: its Game, name, Platform, host, size, the instant it became Ready and every member it had then, each with the time they joined. It is written by the join that fills the Squad, in that join's transaction, after the roster is read and before the Squad Release, so a failure rolls the whole join back. It is keyed by the Squad's id, which has no foreign key because the cleanup deletes the Squad, so writing it twice changes nothing and its members are written only by the call that created it. Nothing alters or deletes a record (deleting a member's account removes only their line, and the host is left empty). An Open Squad that expired never has one. Migration 0009 gave a record to each Ready Squad that still existed. It is what the Player Profile counts.
_Avoid_: History entry, completed squad row, match

**Player Profile**:
What anyone may read about a person (`GET /api/users/:id/profile`, public): their name and photo, when they joined Squadzr, how many Squads they completed (the Squad Records they are a member of), in how many Games, their latest Squad and their five most played Games. The Games are ordered by Squads, then by the most recent Ready, then by name, and a Game that left the catalog still counts. It never carries the email, the Discord id, the Squads themselves or who the person played with, and an unknown id is 404 `USER_NOT_FOUND`.
_Avoid_: User page, public user, stats

**Squad Limits**:
How many Open Squads one person can be in, both counted over valid Open Squads at the moment of the write. A person hosts at most 1 Open Squad (`ROOM.CREATE_LIMIT`), also when a Host Transfer would make them host, and holds at most 3 Memberships in Open Squads (`ROOM.JOIN_LIMIT`), the one they host included. Creating a Squad checks both, the host limit first (422 `ROOM_CREATE_LIMIT_REACHED`, then 422 `ROOM_JOIN_LIMIT_REACHED`), and joining checks the Membership limit. Ready Squads and Open Squads past their activity window do not count, so whoever just completed a Squad can create or join another at once.
_Avoid_: Room limit, quota, cap

**Squad Release**:
What happens to a person's other Open Squads when a Squad they are in becomes Ready: in the same transaction as the final join, every member of the Ready Squad leaves every other valid Open Squad. Ready Squads and expired Open Squads keep their Memberships. A Squad that loses its host goes through a Host Transfer; one that is left empty is deleted. Each Squad that continues advances its Squad Activity. It is automatic and only follows a Squad becoming Ready: leaving by hand is unchanged, and a host who leaves a Squad by hand still deletes it.
_Avoid_: Auto-leave, cleanup, kick

**Host Transfer**:
The handover of a Squad whose host left in a Squad Release. The remaining member who has been in it the longest (ties go to the smaller user id) and does not host another valid Open Squad becomes its host, so nobody ever hosts two; the Discord invite stays the same. When no remaining member is eligible, the Squad is closed: it is deleted and its remaining members are told. People are chosen Squad by Squad in ascending id order, and someone who just inherited one is no longer eligible for the next. It never happens when a host leaves by hand.
_Avoid_: Host change, promotion, ownership transfer

**User Notification**:
A persisted message for one person about a Squad, one type per action. `room_ready` goes to every member of a Squad that became Ready and lists the other Squads they left; it is the only type that gets the Discord invite, resolved when it is read and never stored. `host_transferred` goes to the member who inherited a Squad. `member_left` goes to the host a Squad has after a Squad Release, once for each member who left and was not the old host. `room_closed` goes to every remaining member of a Squad closed for lack of an eligible host. `room_closed_by_admin` goes to every member of a Squad an Admin Closure closed, the host included, and quotes the reason (its payload never names the admin). Only `room_ready` is stored once per Squad and person; the others repeat, because a host is told again for each member who leaves. A Squad deleted for being left empty tells nobody.
_Avoid_: Alert, message, inbox item

**Squad Chat**:
The text conversation of one Squad, readable and writable only by its members: a visitor, a non-member and a member who left have none. It is stored in Postgres and lives as long as the Squad, so deleting the Squad (host leave, Admin Closure, expiry) deletes its messages. `GET /api/rooms/:code/messages` reads the latest 50 messages, oldest first, with `hasMore`, and `?before=<message id>` reads the page before that message (a UUID; an unknown id or one from another Squad gives an empty page); a visitor gets 401, a non-member 422 `NOT_ROOM_MEMBER` and a missing Squad 404. Any member of an Open or Ready Squad can read it. Each new message also reaches every member socket of the Squad live, as the realtime event `chat_message`. Typing is never stored: a member socket that joined the Squad sends `chat_typing`, the server forwards at most one per socket every 2 seconds (extra frames are dropped, not counted as invalid) to the Squad's other members as `chat_typing` with the typist's id, never to any of the typist's own sockets, and drops it from a socket that has not joined that Squad.
_Avoid_: Room chat, thread, channel, inbox

**Chat Message**:
What a member said in a Squad Chat: a body trimmed to 1 to 500 characters with at most 10 line breaks (zero-width characters count as empty, so a body made only of them is refused, but the stored body keeps them, since they join compound emoji), its author and the instant it was stored. The client generates the id, so `POST /api/rooms/:code/messages` is idempotent: the first send answers 201, a retry of the same id by the same author answers 200 with the stored message, and an id that belongs to another author or Squad answers 409 `CHAT_MESSAGE_ID_CONFLICT`. The send re-checks the Membership under the Squad's row lock, so it cannot race a leave. Under the same lock it enforces two refusals, after a retry of an already stored id (which still answers 200): a Ready Squad's chat is read-only, so a send answers 422 `ROOM_READY` while reading the history keeps working; and a member may store at most 5 messages in any 10-second window in a Squad (a message exactly 10 seconds old no longer counts), so a sixth answers 429 `CHAT_RATE_LIMITED` with `retryAfterMs` in the body and a `Retry-After` header in whole seconds, rounded up. `created_at` is written from the app clock with millisecond precision, never by the database. A member who leaves keeps their past messages, and the author is joined as they are now, so a renamed member shows their current name.
_Avoid_: Post, comment, DM, chat line

**Voice Call**:
The Discord channel a Squad meets in, which its invite points to: a voice channel or a stage channel (a stage is accepted on purpose). Any other channel an invite targets, a text channel or one this app cannot read, is not a Voice Call, and neither is an invite with no channel. A host makes one by creating the invite from the call itself (right-click the call, "Invite people"), which Discord answers with the invite's target channel. One domain helper, `voice-call.ts`, decides what counts. The call's name is 1 to 100 characters, Discord's own limit for a channel name.
_Avoid_: Channel, room, voice channel, call link

**Discord Preview**:
The public data Discord holds for the invite of a Ready Squad: its server's name, icon, backdrop and member counts. Only a member of a Ready Squad may read it, and it never carries the invite's channel. The server reads it from Discord, with the bot token as `Authorization: Bot <token>` when `DISCORD_BOT_TOKEN` is set (so Discord rate-limits the application instead of the shared outbound address) and with no credentials when it is not; the token never reaches a log or an error. A 429 whose `retry_after` is at most two seconds is waited out and asked once more, a longer one answers `rate_limited` at once, and every `rate_limited` or `unreachable` answer is logged as a warning with the invite code and the wait. The server keeps each answer for ten minutes, except an invite Discord does not know, which it keeps for one minute so a mistyped or just-created invite is asked about again soon, a Discord that could not be reached, kept for ten seconds, and a rate-limited one, kept for the wait Discord asked for, at most ten seconds (ten when it named none); when Discord has nothing to show (an invalid or expired invite, Discord down or rate limiting) the preview is absent and the Squad's own data stands in. The same provider also resolves an invite before its Squad exists: creating a Squad asks Discord about the invite, stores the Voice Call it points to (the server derives it, a call sent by the client is never read) and refuses the Squad when there is no call to store: an invite Discord does not know with 422 `INVALID_DISCORD_INVITE`, one whose channel is not a Voice Call, or that has none, with 422 `DISCORD_INVITE_NOT_VOICE_CALL`, and a Discord that cannot be asked (rate limiting, slow or down) with 503 `DISCORD_UNAVAILABLE`, carrying `retryAfterMs` when Discord gave one. Nothing is created in any refusal. An invite that expires is accepted: the create form warns about it. `GET /api/discord/invites/:code` (authenticated) gives the create form the same check while the host types: `valid` with the server, the Voice Call's name and whether the invite expires, `not_voice_call` for an invite that exists but does not point to a Voice Call, `invalid`, or `unknown` when Discord could not be asked. It is limited per signed-in user; the cache protects Discord too.
_Avoid_: Server info, invite metadata, Discord card

**Game**:
A multiplayer title in the Game Catalog that a Squad can be formed for. Its squad size and featured placement follow the Catalog Import's curated rules, not the raw source data, and its Platforms are the supported ones the source lists for it. It also carries aliases, the nicknames and acronyms (IGDB's alternative names, without the executable names and paths it also lists, plus a manual list) that Game Search matches next to its name.
_Avoid_: Title, product, game entry

**Game Details**:
What the Game Page presents about a Game beyond what Squads need: summary, release date, developers, game modes, player perspectives, up to eight screenshots or artworks, a trailer (a YouTube video id), the official site and Steam links (`https:` only) and similar games. Texts are the source's, in English. They live apart from the Game: board reads never load them, `GET /api/games` reads only the release date, to give each Game its release year (see **Game Search**), and only the slug read returns them whole; a Game no Catalog Import has detailed has none. Its similar games are ranked by each Catalog Import and stored with them (see **Similar Games**).
_Avoid_: Game metadata, game info

**Similar Games**:
The at most five games a Game Page suggests next to a Game. The Catalog Import ranks them: after its upserts, delistings and relistings, in the same transaction, it stores the ten best of every Listed Game that has Game Details, as Game ids in order, so the ranking and the catalog it was made from commit together. A slug read only reads those games. A candidate is a Listed Game other than the Game that shares at least one genre with it, owns its slug and can have a Game Page; one without Game Details still counts. Its score adds what the two share (genres weigh 3, player perspectives 1, game modes 1), 1 when the source names it similar, and 3 × Popularity / 10000. Each shared signal is a weighted overlap: the weight of the values both have over the weight of the values either has, where a value weighs `ln(Listed Games / Listed Games that have it)`, so a rare one counts for more. Equal scores go to the higher Popularity, then the lowest id. The slug read leaves out a stored game that is no longer listed, puts those with an Open Squad first and otherwise keeps the stored order; a game outside the stored ten never gets in for having one. A Game shows none while it has no Game Details of its own or no import has stored its ten.
_Avoid_: Related games, recommendations

**Game Catalog**:
The set of Games Squads can be formed for, brought in line by the Catalog Import instead of a static seed. A Game is identified by its IGDB id.
_Avoid_: Game list, games table, catalog list

**Listed Game**:
A Game that appears in the Game Catalog and can be chosen when forming a Squad. A delisted Game keeps its row so existing Squads still render, but the Catalog Import does not count it as today's catalog and only the Catalog Import relists it. `GET /api/games/slug/:slug` (public) looks up a Listed Game by its trimmed lowercase `[a-z0-9-]` slug (1 to 100 characters; anything else answers 400) and returns it with its Open Squad count and up to three top tags; slugs are not unique, so ties among Listed Games break by highest Popularity then lowest id, and an unknown or delisted-only slug answers 404 `GAME_NOT_FOUND`.
_Avoid_: Active game, visible game, enabled game

**Game Search**:
How a player finds a Listed Game by typing in the create-Squad dialog, and an admin in the Squads game filter (`GET /api/games?search=`). The term and each Game's name and aliases are first folded the same way: accents removed, lowercase, every run of characters that are not letters or digits turned into one space. "Counter strike", "COUNTER-STRIKE" and "Counter-Strike 2" then match, "pokemon" matches "Pokémon", and the percent sign, the underscore and the backslash are plain punctuation, never wildcards. A Game matches when its folded name or an alias contains the folded term or, from three letters on, when a word of it is similar enough to the term to tolerate an incomplete term ("valorat") or a wrong letter in a long word; it does not tolerate a transposition in a short word. How similar depends on the length of the folded term, counted in characters: one or two characters never use similarity; three or four need a `word_similarity` of 0.7, so "lol" finds League of Legends by its alias but not Lost Ark (0.5), which only starts alike; five or more need 0.5. When the term is exactly the name or an alias of a Listed Game, the ones found only by similarity are left out, so "fortnite" does not bring Infinite Forest Idle; a term that is only the start of a name keeps them, so "among as", the start of "Among Ass", does not hide Among Us. Results come in this order: a name or alias exactly equal to the term ("league" before "League of Legends"), a name that starts with the term, a name that contains it, then the ones found only by similarity; ties break by Popularity, name and id. Among those found only by similarity, the order is by similarity plus 0.3 times the square of Popularity over 10000: a game many people play passes an unplayed one with a closer name ("fornite" lists Fortnite before Infinite Forest Idle), and a game of middling or no Popularity barely moves. Each result carries its release year when the catalog has its date, and both lists write it next to the name ("Among Us · 2018") only when that name repeats, ignoring case, among the games they show. The admin Catalog search folds and matches terms the same way, delisted games too, but keeps the similar names next to an exact one and orders them by similarity alone. A term with nothing but punctuation gives the same suggestions as no term: Featured Games first, then Popularity. A term is at most 100 characters.
_Avoid_: Autocomplete, fuzzy search, game filter

**Popularity**:
A Game's integer score from 0 to 10000 for how much it is played and watched right now, computed by the Catalog Import as the best of three signals times 10000, a missing one counting 0: the source's Playing value on a logarithmic scale, `ln(1 + v / min) / ln(1 + max / min)` over the values above 0; its place on Steam's chart of the 100 most played games, `1 - 0.5 * ln(rank) / ln(100)`; and its place among Twitch's first 500 top games, `0.9 * (1 - 0.5 * ln(rank) / ln(500))`. A chart that cannot be read, or that answers without any IGDB game, counts as failed: it is logged and left out of the run. Popularity only orders the catalog: it decides nothing about which games are in it. Without a search, Featured Games come first and the rest follow by Popularity.
_Avoid_: Rating count, rank, hotness

**Featured Game**:
A Listed Game the curated list highlights, ordered by its featured rank.
_Avoid_: Highlight, promoted game, top game

**Catalog Import**:
One run that brings the Game Catalog in line with the candidates of a Game Catalog Source, which are every released multiplayer game IGDB has, however few people rated it, without those of its "Erotic" theme, plus the curated games. A candidate the database or the Game Page cannot hold (a slug the public slug contract refuses, or a name over 255 characters) is skipped and counted as invalid. The run upserts, delists and relists Games, applies the curated squad sizes and featured ranks, stores each Game's Platforms, replaces its Game Details and ranks its Similar Games, and changes nothing when a safety check or a write fails. The details come in the same source queries as the candidates, and a detail the source does not have, or one that is unusable, leaves its field empty without dropping the candidate. Each run is recorded as a Catalog Import Run, whoever started it.
_Avoid_: Seed, sync job, IGDB import

**Catalog Import Run**:
The record of one Catalog Import: who started it (`scheduled`, the weekly cron on Saturdays at 04:00 UTC, or `manual`, an admin from the panel, who is kept by name), when it was requested, started and finished, its status, and, once it ended, the summary counts (created, updated, delisted, relisted, received, dropped, invalid), the Listed Games count read after it and the error message. Its status is `requested` (queued, nobody claimed it yet), `running`, `succeeded`, `safety_stop` (the import's own safety check refused to touch the catalog), `failed` or `interrupted` (abandoned by a crash or a deploy). At most one run is `requested` or `running` at a time (a partial unique index): the run recorder claims that slot, runs the import with a heartbeat every 30 seconds and writes every change to the run (claim, heartbeat, outcome) as its own statement outside the import's transaction, so a rollback never erases the outcome. Before every claim a `running` run with a heartbeat older than 2 minutes, or a `requested` run unclaimed for 10 minutes, is marked `interrupted`, which frees the slot. The cron claims the slot as `scheduled` and, when it is taken, logs, exits 0 and records nothing. Admins and the Owner read the history on the Catalog page (`GET /api/admin/catalog-import/runs`, which also says when a manual run is available again and which run holds the slot) and the last run on the Overview; a Moderator reads neither. A manual run is requested with `POST /api/admin/catalog-import/runs` (no body, admin or Owner): it queues a `requested` run and a `catalog_import_requested` Audit Entry in one transaction and answers 202; an executor inside the API claims it with one conditional update (`requested → running` only while still `requested`, so two executors never run the same row), on the request, at boot and on a short poll, and runs it through the same recorder, never with the fraction-check override. A manual request is refused with 503 `CATALOG_IMPORT_UNAVAILABLE` when the API has no IGDB credentials, 422 `CATALOG_IMPORT_RUNNING` while any run holds the slot (checked first, so the manual run just requested answers it too), and 422 `CATALOG_IMPORT_MANUAL_LIMIT` when a manual run was requested in the last 24 hours (failed and interrupted ones count, scheduled ones never do).
_Avoid_: Import job, import log, sync history

**Admin**:
A person whose role is `admin`. Admins open the whole admin panel and change the role of `user` and `moderator` accounts to `user`, `moderator` or `admin`; they cannot change another admin's role or the Owner's. The panel's API (`/api/admin/*`) admits a Moderator, an Admin and the Owner (anyone else is refused with 401 `UNAUTHORIZED` when signed out and 403 `ADMIN_REQUIRED` otherwise); the admin-only routes (Audit, role changes, Catalog Import) add a per-route check for Admin or Owner, so a Moderator gets 403 `ADMIN_REQUIRED` there. The role lives on the user, reaches the session as a required field and is checked against the database on every request, so a change applies at once. Nobody changes their own role (422 `CANNOT_CHANGE_OWN_ROLE`) or the Owner's (422 `CANNOT_CHANGE_OWNER`), an actor whose role does not allow a change gets 403 `ROLE_CHANGE_FORBIDDEN`, and each role change writes one `role_changed` Audit Entry. Nobody can set a role through sign-up or a profile update. The first admin is made by the `admin:grant` server script, which takes a user id or a Discord id (the account id of the user's Discord account), is safe to run twice and never demotes. We own this role instead of installing the Better Auth admin plugin (`docs/adr/0005-own-the-admin-role.md`).
_Avoid_: Superuser, staff

**Moderator**:
A person whose role is `moderator`: a panel role with read-only reach. A Moderator opens Overview, Users (read only) and Squads (including closing a Squad) and nothing else: no Audit, no Catalog Import, no role changes. An Admin or the Owner makes a Moderator from the user page.
_Avoid_: Mod, staff

**Owner**:
The one person whose role is `owner`: everything an Admin can do, plus changing the role of an Admin. Nobody changes the Owner's role, and the role is never handed out through the UI or the API: only `admin:grant --owner` makes it, and the database allows at most one (a unique partial index), so the script refuses a second. It never demotes anyone.
_Avoid_: Super admin, root

**Admin Closure**:
An admin closing an Open Squad with a reason of 3 to 280 characters (`POST /api/admin/squads/:id/close`), open to a Moderator, an Admin and the Owner. In one transaction the Squad row is locked (the lock the leave path and the filling join take), checked still open (an unknown or deleted Squad is 404 `ROOM_NOT_FOUND`, a Ready or expired one 422 `ROOM_NOT_OPEN`) and deleted, its Memberships going with it; each member, the host included, gets one `room_closed_by_admin` User Notification with the reason, and one `squad_closed` Audit Entry records the reason and a snapshot of the Squad. After commit the lobby hears `room_deleted`, the board `room_removed` and each member the notification live. A closure racing the join that fills the Squad ends one way: closed with its members told, or Ready with nobody told. The same panel lists the Open Squads (`GET /api/admin/squads`, searchable by name, code and host, filterable by Game) and reads one with its roster and full Discord invite.
_Avoid_: Ban, kick, takedown

**Audit Entry**:
The append-only account of one admin action: who did it (an actor id that goes null when that admin's account is deleted, plus a name snapshot), the action (`role_changed`, `squad_closed`, `catalog_import_requested` or `admin_granted`, which the grant script writes for an admin and for the owner alike), a snapshot of what it touched (a Squad's id, name, code and game, or a user's id and name), the reason when the action has one, details such as the old and new role, and when it happened. The snapshots keep it readable after the Squad or the person is gone, and nothing updates or deletes an entry. An action nobody took through the panel, the grant script, has no actor and the panel shows it as "System". `GET /api/admin/audit` lists the entries newest first, 20 per page.
_Avoid_: Log line, history row, event

**Activity Sample**:
One reading of the platform taken by the sampler every 5 minutes, from the moment the server is ready until it closes: the instant, how many signed-in users are online and how many Open Squads are open (the same counts the Overview shows live). Samples are kept indefinitely and nothing alters them. The Overview shows the highest sample of each `America/Sao_Paulo` day, `GET /api/admin/activity?metric=online|open` charts it day by day, and its peak for the period sits beside the previous period's. History starts with the first deploy of the sampler, so a day without a sample is `null` (no data), never 0: a peak of 0 means samples were taken and nobody was there.
_Avoid_: Snapshot, metric point, heartbeat
