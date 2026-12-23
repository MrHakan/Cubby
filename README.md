# Cubby

![Cubby standing on the last letter of its own name, spelled out in coloured blocks](docs/assets/cover.jpg)

A platformer about a cub who is a cube.

The world has gone quiet, and the colour went with the sound. Every level is a
song with its notes missing. Find one and an instrument comes back, and paint
floods out from where you stand. When the song is whole, the way on opens, and
you walk out of one level and into the next.

**▶ Play: https://mrhakan.github.io/Cubby/**

![The five worlds: Morning Side, Rooftops, Windfall, Nightworks, The Hush](docs/assets/worlds.jpg)

## One button, two sizes

Cubby wears a shell. The size button takes it off or puts it on, and what that
does depends on where you are:

| | |
| --- | --- |
| **On the ground** | Shrink to fit half-height gaps, or grow back. |
| **Big, in the air** | The shell flies off one way and you go the other. Steer for a dash, or steer nowhere to go straight up. |
| **Small, in the air** | The shell comes back all at once: a slam. It breaks cracked blocks, and a jump the instant you land goes much higher. |

Small is lighter: it jumps further, rides the wind and can stand on paper. Big
is heavy: it presses plates, flattens hushlings and ignores the weather.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Walk | `←` `→` or `A` `D` | stick or d-pad |
| Jump (hold for height) | `Space`, `Z`, `W`, `↑` | A |
| Change size | `X`, `J`, `K`, `↓`, `Shift` | X |
| Restart level | `R` | |
| Pause | `Esc`, `P` | Start |
| Mute | `M` | |

Phones and tablets get on-screen buttons. Settings can slow the game down, calm
the camera, and set the volume of music and sounds.

The game speaks English and Turkish. It starts in the browser's language and can
be switched in Settings.

## What is in it

- **30 levels in five worlds**, over the course of one day.
- **No loading and no menus in between.** A road joins each level to the next.
  Colour drains out of it as you walk, morning turns to noon, and by the time
  you reach the first jump the next level is there. The way back closes.
- **Five bosses**, one to a world. Each is an animal the Hush has covered in ink,
  and it has swallowed the notes. Wait for it to tire, come down on its head, and
  it gives one up. It is a friend by the end.
- **Three kinds of company.** Friends are grey and asleep until the colour
  reaches them; then they talk, wave and dance to whatever you have put back
  together. Plodders and whales are nobody's friend and nobody's enemy, and you
  can ride them. The Hush's own walk, spit on the beat, and want you gone.
- **Three marks a level:** beat the par time, find the hidden pink grace note,
  finish without dying. Grace notes unlock outfits. The plain cube from 2021 is
  there from the start.
- **Your ghost.** Every best run is kept as a list of key presses, and plays
  alongside you next time.
- **The 2021 game**, all 59 levels of it, at
  [`/classic/`](https://mrhakan.github.io/Cubby/classic/).

## How it is made

Plain ES modules, WebGL 2 and Web Audio. No framework, no bundler and no
dependencies. The game loads one font and nothing else: every block, note and
drum hit is made when it is needed. To run it, serve `docs/` with anything:

```sh
cd docs && python3 -m http.server 8000
```

```
docs/                what GitHub Pages serves
  src/sim/             the rules: levels, physics, replays. No DOM, no randomness
  src/levels/          the levels, drawn as text, and what everyone says
  src/render/          the renderer, the scenery, Cubby and the creatures
  src/audio/           the synth and the composer
  src/ui/ core/        styles, input, saving, languages
  src/lang/            translations. The English text is the key
  classic/             the 2021 version, complete
tools/               the solver and the checks
Assets/ …            the original Unity 2020.3 project
```

### Levels are text

```
          222    222
                       *
      111    111      ===

####                       ####
####^^^^^^^^^^^^^^^^^^^^^^^####
```

`docs/src/sim/level.js` lists every symbol. A level is a row of rooms like this
one, so a room can be edited without counting columns in its neighbours.

### The simulation is sealed

`src/sim/world.js` runs at a fixed 120 steps a second, never asks for a random
number, and avoids the maths functions that browsers may round differently. The
same key presses always give the same run, which is what makes these possible:

```sh
node tools/solve.mjs            # finish every level by search; write par times
node tools/solve.mjs --graces   # and collect every grace note
node tools/solve.mjs --human    # with buttons changing at most every 0.12 s
node tools/test.mjs             # demos and ghosts repeat; nothing gets stuck in a wall
node tools/lint.mjs             # no floating thorns, no missing translations
```

The solver plays the real game, not a model of it, so a level that passes can be
finished. It finds its way through levels with weighted A\*, and through fights
by keeping the hundred most promising futures alive at each moment. The `--human` pass matters as much: it shows that
no level depends on timing only a machine could manage. Run `solve.mjs` after
editing a level. The last two also run before every deploy.

### Bosses are lists

A boss is a list of moves for each hit it has taken, played in a loop:

```js
[['rise'], ['hunt', 1.6], ['plunge'], ['rest', 2.4]]
```

`docs/src/sim/boss.js` knows the moves. Everything is announced before it
happens and nothing is random, which is fair on the player and lets the solver
prove each fight can be won.

### Levels stand side by side

The level you are in, the one you came from and the one ahead are all on stage
at once. The next one's scenery is built in a worker while you play. Crossing
the line shifts everything over in a single frame, and the only pixels that
change are Cubby's. A level holds still until he arrives, so times and ghosts are
the same whether you walked in or picked it from the map.

### The music follows the game

Each frame, the band is asked what it plays in the next 150 ms of *game* time.
So swapping blocks always land on the beat, and slowing the game down slows the
song down with it. Each world has its own key, chords, groove and instruments,
and `src/audio/songs.js` writes a different tune for every level.

### One mesh

Almost everything on screen is the same bevelled cube, drawn a few thousand
times. The look comes from the light: soft shadows, occlusion read out of the
level grid, haze, and the blur of a photographed miniature on the distance. If
a device can't keep up, the game lowers its resolution before its frame rate.

## Publishing

Pushing to `main` runs `.github/workflows/pages.yml`, which checks the levels
and deploys `docs/`. The repository needs **Settings → Pages → Source → GitHub
Actions** selected once.

## License

[MIT](https://choosealicense.com/licenses/mit/). The typeface is
[Rubik](https://github.com/googlefonts/rubik), under the
[SIL Open Font License](docs/assets/fonts/OFL.txt).
