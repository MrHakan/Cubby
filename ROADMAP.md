# What comes next, and why

A plan for the second big expansion of Cubby, written before building it and
corrected where building it proved it wrong. Part
one is what other games teach. Part two is what Cubby takes from them. Part three
is how each piece is built and proven. Part four is what was left out.

## 1. What other games teach

| Game | What it does | What makes it work |
| --- | --- | --- |
| Super Meat Boy | Shows every failed attempt at once when you finish | It turns dying into a reward. The developers call it "an epic showing of all your past deaths", and "a timeline of how he learned and got better" ([postmortem](https://gamedeveloper.com/audio/postmortem-team-meat-s-i-super-meat-boy-i-), [McMillen](https://www.gamedeveloper.com/game-platforms/-i-super-meat-boy-i-s-mcmillen-explains-why-so-hard-)) |
| Spelunky, Dead Cells, OlliOlli, Caveblazers | A daily challenge from one shared seed | "The only two principles are that there is a shared seed, and that it changes every day." One attempt makes it tense; unlimited attempts open it "to those who just want to better themselves" ([daily runs](https://gamedeveloper.com/design/the-24-hour-ticket-examining-daily-runs-), [Spelunky](https://gamedeveloper.com/design/the-understated-genius-of-the-i-spelunky-i-daily-challenge)) |
| Wordle | A result you can paste anywhere | It says how you did "without ruining the game for others" ([Smithsonian](https://www.smithsonianmag.com/smart-news/heres-why-the-word-game-wordle-went-viral-180979439/)). Walls of emoji are hard on screen readers, so the text must also read as text ([Slate](https://slate.com/culture/2022/02/wordle-word-game-results-accessibility-twitter.html)) |
| Super Mario Maker | You must beat your own level before you can upload it | Nobody is ever sent something impossible ([guide](https://attackofthefanboy.com/guides/super-mario-maker-2-how-to-upload-levels/)) |
| js13k and other small editors | The level *is* the link | No server, no accounts, nothing to shut down ([js13k editor](https://github.com/xem/js13k-level-editor)) |
| Neon White | A hidden medal above the top one, set by the director's own time | There is always one more rival, and it is a person ([Wikipedia](https://en.wikipedia.org/wiki/Neon_White)) |
| Celeste | Assist options: speed, stamina, dashes, invincibility | They change rules, not the player's standing. The wording was rewritten because "intended" play "felt othering", and the mark on assisted saves was dropped ([guidelines](https://gameaccessibilityguidelines.com/celeste-assist-mode), [Vice](https://www.vice.com/en/article/celeste-assist-mode-change-and-accessibility)) |
| Celeste | One new idea per chapter, then harder remixes of it | Every chapter "adds a new wrinkle" ([review](https://digitaltrends.com/gaming/celeste-review)) |
| Rayman Legends | Levels built around a piece of music | The audio team wrote the track and the level was fitted to it; pickups sound the tune that is playing ([The Musical Box](https://gamedeveloper.com/audio/the-musical-box-27-game-music-level-design)) |

Three things run through all of it:

1. **Failure should give something back.** A replay, a better time, a lesson.
2. **Give people a reason to come back tomorrow, and something to send a friend.**
3. **New ideas arrive one at a time and combine later.**

## 2. What Cubby takes from this

Cubby has four things most platformers don't: levels are text, runs are lists of
key presses, a solver can prove a level fair, and a live band knows what bar it
is in. Each addition leans on at least one of them.

### A sixth world: Encore

The song is whole, so there is a concert. The world is an orchestra, and the
instruments are the level. The boss from the end of the Hush meets you on the
road; he has started to hum.

- **Piano keys** sound a note of the current chord underfoot.
- **Drums** are springs that care about rhythm: land on the beat and fly higher.
- **Horns** swallow Cubby when small and fire him out on the next beat.
- **Strings** are wires to slide down, plucking a scale as you go.
- **Crotchets** are little pickups that play the tune. Miss them and nothing is
  lost; take them all and you have performed it.

Six levels: one idea each, then together, then a finale where a beat is exactly
four tiles at a run, so the level can be played as music.

### The daily song

A new level every day, the same for everyone, put together from a library of
rooms by the date. Unlimited tries and your best counts, but the first finish is
kept apart, because that is the one people compare. A streak, and a result to
paste that reads as words.

### The workshop

Draw a level with the same pieces, play it at once, and share it as a link. A
level can only be shared once its maker has finished it, and the link carries
that run, so whoever opens it races the maker's ghost.

### Every try at once

Finish a level and you can watch all your attempts run together, with the one
that made it in front.

### Someone to race

Every level can be raced against your own best, or against the friend from that
world, who knows it by heart. Beating a friend is a mark of its own, and nothing
says it exists until you do it.

### World runs

Levels already join up without a break. Start a world from its first level and
the clock adds up all six, with a split against your best at every road.

### Helping hands

Endless shells, and a setting where nothing hurts. No label on the save and no
lecture: runs with help open everything and only leave the times alone.

### A scrapbook

Stickers for things worth trying once: riding a whale, finishing without
changing size, playing a finale without missing a note.

### The band room

Every song in the game, with a switch for each instrument.

### Small things

Photo mode. Controller rumble and phone vibration. Install to a home screen and
play offline.

## 3. How it is built and proven

| Piece | Built on | Proven by |
| --- | --- | --- |
| New mechanics | `src/sim`, no DOM, no randomness | Solver finishes all 36 levels, again at human timing; fuzz test never gets stuck |
| Daily song | Rooms that all start and end on flat ground at one height; the date picks and orders them | Every room is solved at every tempo, and every day for the next two years as it is dealt, at human timing. Days that fail get another deal |
| Workshop | Level symbols, packed into the address | Random drawings must build; a link must give back what went in; tampered links must be refused |
| Every try, ghosts, world runs | Recorded key presses | Runs that die on purpose, before and after a bell, must replay to the end; ghosts must land on the same tick |
| All text | English and Turkish | The lint fails on any missing translation |
| Everything | | A browser run of every new screen, on a desktop and a phone |

## 4. Left out, on purpose

- **Online leaderboards and accounts.** They need a server, moderation and a
  privacy policy. Links and ghosts give the rivalry without them.
- **One-attempt dailies.** The tension is real, but it punishes the players who
  need the practice most. Keeping the first finish separately gets most of it.
- **Shops, currencies, upgrades.** Cubby is the same on the last level as on the
  first; the player is what improves.
- **Health bars.** Instant retries are kinder than slow deaths.

## 5. Afterwards: portals

"Two players at once" was on the list above, because sharing a screen would have
changed every room. Being in the same level from two places doesn't, so it moved
here.

Open a portal anywhere in a level, and it appears in that spot for everybody else
who is in that level. Go through one and you play it together. There are no names, no codes
and no list of rooms: the level you are in is the room.

- **You see each other**, a quarter of a second behind. Company in your own outfit
  is drawn in another colour, since there is no name to tell you apart.
- **Three talismans**, in 2-4, 4-3 and 6-3 and nowhere else. Whoever puts one on sees
  a course the others can't, and is too amazed to move; the others walk it, and break
  the spell at the far end. The blocks are the same in everybody's game and only the
  drawing differs. With more people there are more talismans, each showing a part, or
  a gate to hold for one another. Falling costs nothing, and holding the size button
  takes a talisman off again, so nobody is stuck in one. Its wearer has eight pictures
  of their own: a tiny cub acting out the next jump, near or far, up, level or down,
  and a stop and a yes. They tell what the jump is like, never which block it is.
- **Notes and doors are shared**, so you can split up, and a hit on a boss counts
  for everybody.
- **The level is rebuilt for however many there are.** Rooms made for
  company go in between its own, drawn for two, three or four.
- **The tower in 3-5 is drawn again** instead, being one room: a floor somebody
  holds open, two shafts that open the way for each other, and a floor that takes
  everybody.
- **The chase in 5-5 has one Hush for everybody**, after whoever is last. It creeps
  up on a duet while you work it out, so those are against the clock.
- **Bosses get an arena of their own for company**, and keep their ink on: it only
  parts while there is somebody on every plate, and there is a plate for all but
  one. The others hold, and that one comes down on its head. A plank over a boss that
  is out of breath is no shelter: a slam goes through it.
- **The change is the show**: a wave goes out from you, every block jumps, turns
  and comes down as part of the new map.
- **Nobody is left stuck.** Once anybody gets through a duet it stays open, and if
  everybody else leaves, the level goes back to being for one.
- **You stay together.** The way out stays shut until everybody is there, and then
  you walk on into the next level. Whoever picks another one from the map can be
  followed with one key, to wherever in it they stand, until somebody goes their
  own way. If two set off for each other at once, one of them stays put. After ten
  seconds at the way out you are asked whether to go on without the others.
- **A link brings a friend straight to you**, into a room with no portal, so nobody
  else can see it. The page it opens has a picture of its own for whatever app you
  send it in, and the room's name comes after the `#`, where only the game reads it.
- **Eight pictures**, never words. The level's rooms need "wait" and "go", in any
  language.
- **A menu stops nobody else.** The world goes on behind it, nothing can hurt whoever
  has it open, and they have no say over where the boss or the Hush is. After a
  minute and a half the others go on without them.
- **Everybody measures their own line**, by how long a relay takes to say it has a
  message, and tells the others. So it is clear whose connection it is when
  something stutters. The pause menu has the numbers.
- **Shared runs set times of their own**, for two, three and four. The same people
  have to be there from the start line to the way out, and everybody's game has to
  say so. The time is the longest any of them counted.

### Tied together

- **A mode of its own**, with levels drawn for it. A rope added to the campaign would
  only have been in the way there.
- **Kinder than other rope games.** Bread & Fred was faulted for a rope of fixed length,
  jumps timed to the frame, and falls that lose a fifth of the game. So this one
  stretches, there is a bell in every room, and a fall costs the climb back up or puts
  you down beside whoever is still standing.
- **It lies round corners**, because that is what made Chained Together fun: being the
  anchor, being the weight, and being hauled over an edge.
- **Nothing asks for a jump in step.** Friends are heard of a third of a second late or
  more, and no rope can hide that, so every level can be done one move at a time.

It borrows its plumbing from the netplay on
[mrhakan.github.io](https://mrhakan.github.io/): signed messages through public
relays, and no server of our own. It leaves out the direct connections, because
those would show strangers your network address.

### The stork

- **The rope is the weapon.** Nobody can reach its head while it stands. It has to stab
  at somebody and get stuck, and then the others pull a rope tight across its legs.
- **Nobody has to be in time with anybody.** Pulling is something you go on doing, so half
  a second of delay costs half a second. Every game counts for itself how far the rope is
  wound, from who is tied to whom and where they are. Whoever sees it fall first is right.
- **With more people there are more ropes.** They wind faster if everybody is on the other
  side of it from whoever they are tied to: left, right, left, right.
- It moves in steps and shows where it will stab, long enough beforehand to get away.

### A rope for every day

- **Dealt like the daily song**, by the date alone, from twenty rooms in three packs by
  how hard they are. A pack goes round before anything in it comes back, so no room turns
  up two days running.
- **Every room is proven by itself**, for two, three and four and on slow lines. Each has a
  bell at the door and flat ground at both ends, so whatever is true of the rooms is true
  of any row of them. A few whole days are played as well.
- It leads nowhere. There is another one tomorrow, and that is the point.
- Whoever still looks at how it went when a friend goes on to another level gets a key to
  go after them.

### Made levels, together

A level from the workshop is in nobody else's game, so an invitation to one takes the
level along in the link. It still has to have been finished by its maker, alone. For
company a duet is added at the end, as in the campaign, unless the maker ties everybody
together: then the level stays exactly as it was drawn, and the rope is the company.

### Levels that take two

- **Every level that can be sent has been finished**, and one that takes two is no
  exception. But two people's runs, each with the other a little behind, can't be played
  back so that they come out the same everywhere.
- **So its maker is both of them, by turns.** One key makes you the other one. That is one
  player's buttons and one recording, and any game can check it. It is also how our own
  rooms for company are proven: what can be done one at a time, two can do together.
- Any plate of a colour opens everything of that colour, for as long as somebody is on it.
  One on either side of a gate is all a relay needs.

### The first five minutes

- **One thing to press.** The title used to offer nine to somebody who had never seen the
  game. Now it is play and the settings, and the rest turns up a level at a time: levels,
  a friend, extras, today's song, the rope, the workshop, dares, the camera. Eight levels
  in, all of it is there, and most of it after the first world.
- **Each has a moment**: a cube drops over the road with its name under it, once, and lands
  on the title screen the next time that is up. Pressing it goes straight there.
- **Nothing is kept from anybody.** Links lead everywhere at once, what has been used stays
  open, a save from before all this has every door open, and one button in the settings
  opens them. `docs/src/core/doors.js` has the table; a new door is one line in it.
- **Signs that show it.** In the first four levels a small cub does the move, over and
  over, with the button going down in time. On a phone the button itself shines, too, until
  it has been tried. The words under it go once the level has been finished.
- The text of a sign is part of what a level is called among players. So the signs in the
  levels are as they were, and only how they are drawn has changed.

### In somebody else's page

Sites like itch.io play a copy of the game inside a page of their own. An address from in
there leads nowhere, so whatever the game hands out, invitations, levels, dares and
progress, is a link to its own address, and the gallery is read from there, too. A friend
who follows one meets us from outside: portals never cared where the game was opened.

### On a phone

None of us has measured it on many phones, so this goes by what can be known without one.

- **The processor has hardly anything to do** (a third of a millisecond a frame on a
  computer). It is all in the picture, and that goes by how many points it has.
- **As much picture as the device can take** is tried out, kept for the next visit, and
  tried again after a while. One bad moment used to leave it blurred for good.
- **What is near is drawn first**, so that what is behind it need not be painted: a sixth
  less work for the same picture, to the last point.
- **Sixty frames a second are enough** on a phone whose screen could show 120, and half of
  that behind a menu. The clips kept ready are smaller there, and are the first to go.
- A reported problem says how the frames went, which is how we get to know the rest.

### Taking it along

Progress lives in one browser, and there is no account to keep it anywhere else. So the
whole save goes into a link: times, notes, stickers, outfits, your own levels, and the
ghosts too while there is room (6000 characters). A file takes everything. Merging only
ever adds: of two times the quicker one stays, two versions of a level both do, and what
was there before can be put back. A run that comes along is played through first, so a
time is what its run says it is.

### The gallery

- **No server, and the last word is the owner's.** An issue is a letterbox that is there
  already, and a label is a decision that can be taken back.
- **The label that lets a level in is on no form.** A form labels a stranger's issue by
  itself, so that one only says what the issue is. And a label alone is not believed:
  whoever added it has to be allowed to change the game.
- **What was looked at is what hangs.** The level has to stand in the open, on a line of its
  own, and be the only one. Editing the issue later, or opening it again, changes nothing.
- **Playing does not ask GitHub anything.** The levels are in a file beside the game, so
  nobody new learns a player's address.
