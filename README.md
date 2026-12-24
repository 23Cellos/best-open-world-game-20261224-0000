# Aldermere: Starfall

**An open-world adventure in a living valley — in your browser, no build step, no network.**

Last night a star fell on Mount CINDER. The lake runs cold, fever sweeps the
village, ember imps spill onto the eastern road, and something old and rocky
has claimed the fallen shard at its shrine. Cross meadows, pinewood, lake
marsh and ember wastes on foot — or on horseback — talk to the villagers,
help them, fight what the fall awoke, and carry the star home.

![Aldermere village square under the title screen](screenshots/01-cover.jpg)

## How to play

You spawn south of Aldermere's fountain at sunrise. Follow the gold quest
marker (also shown on your minimap and quest tracker). Talk to people with
**E**, gather glowing berry bushes and silver shore scales, spend coins at
Bram's market stall, and work through the five-chapter Starfall quest chain:

1. **A Star Over Aldermere** — Speak with Elder Marrow by the fountain.
2. **Glowberry Remedy** — Gather 6 glowberries from glowing bushes around the
   meadow and Pinewood edge (E). *Reward: 40 coins, 3 berries.*
3. **Silver Scales of Shimmer Lake** — Collect 3 silver scales glinting along
   the shore and marsh (walk over them), then see Fisher Pip at the pier.
   *Reward: 60 coins, 1 potion.*
4. **Embers in the Wastes** — Drive off 4 Ember Imps on the eastern road
   (click / Space to swing; mind their fireballs).
   *Reward: 80 coins, Star Heart Charm (+20 max HP).*
5. **The Fallen Star** — Climb to the Shrine of the Fallen Star, defeat the
   Ember Golem (dodge its slam ring; it calls imps at half health), take the
   Star Shard (E), and carry it back to Elder Marrow. *Reward: 150 coins and a
   sword upgrade — then free roam, the valley is yours.*

Along the way: level up from fights and finds (each level +10 max HP), buy
potions and upgrades (sword tiers 12→20→30→42 damage; boots tiers make you
faster), eat glowberries or drink potions to heal, ride **Bramble** the horse
from the stable (faster travel, no stamina cost), and light the Sunspire
Beacon on the peaks for coins and glory. Death costs 15% of your coins and
wakes you at the fountain. Progress autosaves in your browser.

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Move | WASD or arrow keys | Drag anywhere on the left/centre — floating stick |
| Sprint | Hold Shift (stamina) | » button (toggle) |
| Attack | Click, Space, J or F (aims at cursor) | ⚔ button (hold to keep swinging) |
| Talk / gather / take | E or Enter | ✦ button |
| Ride Bramble | R (near the horse) | ✦ near the horse |
| Eat glowberry (+18 HP) | 1 | Tap the Berry chip |
| Drink potion (+45 HP) | 2 | Tap the + button or Potion chip |
| Pack (inventory) | I or Tab | — |
| Help | H | ? button (top right) |
| Pause | P or Esc | ❚❚ button |
| Mute | M | ♪ button |

Roads are faster than cross-country, deep water drags and drains stamina,
and lava pools burn — walk around them.

## The world

A single seamless 3400×2400 valley with distinct biomes, joined by roads and
a river with plank bridges:

- **Aldermere Village** — fountain square, six houses, market stall, stable,
  lamps that glow at night, and six villagers with their own routines and
  advice: Elder Marrow, Fisher Pip, Bram the Merchant, Sela Thorn, Old
  Miller Fen and Wren.
- **Pinewood** (north-west) — dense pines, berry bushes, deer and wolves
  (bolder after dark).
- **Shimmer Lake & marsh** (south) — sandy shore, pier, ducks, reeds and
  glinting silver scales; a river winds north to the peaks.
- **Sunspire Peaks** (north-centre) — rocky snow-speckled heights and the
  beacon platform.
- **Sunfield Farm & Starfall Flower Fields** (south-east).
- **Ember Wastes & Mount CINDER** (east) — ash, cracks, lava pools, dead
  trees, fire-throwing imps, and the Shrine of the Fallen Star guarded by the
  Ember Golem.

Days run five minutes from dawn to dawn, with dusk colour, night darkness,
lamp and lantern light pools, fireflies, and weather that moves through —
clear, cloudy, rain and wind (with rain sound). Wildlife grazes and flees;
the gold quest marker, tracker distance/compass and minimap star always point
at your next real objective, not just a landmark.

## Tech

- **Stack:** vanilla JavaScript (ES modules) + Canvas 2D + a DOM HUD. No
  engine, no build step, no images, fonts or audio files — every sprite,
  sound and note of music is drawn/synthesised in code (WebAudio), and the
  game makes **zero network requests**. Open `game/index.html` via any static
  server and it plays offline.
- **Performance:** the 3400×2400 terrain (biomes, roads, shores, plaza) is
  pre-rendered once to an offscreen canvas and blitted per frame; trees,
  rocks and houses live in a spatial hash for collision; only on-screen
  entities are drawn, y-sorted for depth; particles are capped at 340.
- **Save:** one slot in `localStorage` (`aldermere-starfall.save.v1`),
  written every few seconds and on every quest milestone.
- **Source layout** (`game/src/`): `config.js` tuning & places ·
  `worldgen.js` terrain, roads, colliders · `entities.js` NPC/wildlife/enemy
  AI · `quests.js` the five-chapter chain · `render.js` camera, lighting,
  weather · `hud.js` bars, minimap, dialog, menus · `input.js` keyboard,
  mouse & touch · `audio.js` procedural sound/music · `savegame.js`
  persistence · `main.js` game rules & loop · `shots.js` screenshot staging.

## Build & run

Requires Node.js 22.18+ (for the dev server / dossier program) and any modern
desktop or mobile browser.

```sh
# Play locally (serves game/ on http://localhost:8080)
node serve.ts
# then open http://localhost:8080 in Chrome/Edge/Safari
```

To hand the entry in (copies `game/` and `screenshots/` to the output
directory and writes `dossier.json` with the vendored make.fun library):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots in `screenshots/` (`01-cover.jpg` is the cover) are real renders
staged by the game itself — open e.g. `?shot=road&seed=1` or
`?shot=shrine&seed=1` (see `shots.json` for the full list) with any medium:
`?shot=cover|village|road|lake|shrine`.

## License

MIT — see [LICENSE](LICENSE).

![make.fun](https://make.fun/badge/best-open-world-game-20261224-0000.svg) ![rank](https://make.fun/badge/best-open-world-game-20261224-0000/23Cellos/best-open-world-game-20261224-0000/rank.svg) ![reward](https://make.fun/badge/best-open-world-game-20261224-0000/23Cellos/best-open-world-game-20261224-0000/reward.svg)

Competition: https://make.fun/bounty/best-open-world-game-20261224-0000
[View this bounty on make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000)
