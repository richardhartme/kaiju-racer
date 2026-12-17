# Kaiju Racer

A single-player, 16-bit-style kart racer that runs in your browser. Pick one of four kaiju and take on three computer-controlled rivals over three laps of Sunset Circuit. Drift through the bends, jump barricades and time your power to steal the lead.

![Rexor on the starting grid behind three rival karts, with the sun setting over Sunset Circuit](docs/screenshots/sunset-circuit.png)

## Play locally

1. Clone the repository or choose **Code → Download ZIP** on GitHub and extract the archive.
2. Open [`index.html`](index.html) in a modern browser. Keep the game files and `assets/` folder together.
3. Choose your kaiju, select **Start Race** and hold **↑** or **W** when the countdown ends.

The game runs offline without a build step, server or package installation. Your best time is saved locally when browser storage is available.

| Choose your kaiju | Race with touch controls |
| --- | --- |
| [![The selection screen compares speed, acceleration and handling for all four kaiju](docs/screenshots/kaiju-select.png)](docs/screenshots/kaiju-select.png) | [![Luma gets a slingshot boost with the steering, power, brake and drift buttons visible](docs/screenshots/slingshot.png)](docs/screenshots/slingshot.png) |

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Choose a racer | ← / → or A / D | Tap a kaiju |
| Start | Enter | Start Race |
| Accelerate | ↑ or W | Automatic |
| Steer | ← / → or A / D | Hold a direction arrow |
| Brake | ↓ or S | Brake |
| Drift | Hold Space or Shift while turning | Hold Drift while turning |
| Flip off a ramp | Tap Space or Shift in midair | Tap Drift in midair |
| Use power | X or E | Power |
| Pause or resume | Esc or P | Pause icon, then Resume |
| Toggle sound | M | Speaker icon |

## Choose a kaiju

Each kart starts with a full power meter. Every power gives you a burst of speed and brief protection from attacks. Driving recharges the meter. A purple crystal restores 60% of a full charge or gives you a boost if the meter is already full.

| Kaiju | Driving style | Power |
| --- | --- | --- |
| **Rexor** | Balanced speed and handling | **Beam** hits multiple rivals lined up ahead. |
| **Brutus** | Quickest acceleration | **Slam** hits rivals within 32 metres, even behind you. |
| **Luma** | Tightest handling | **Flight** carries you over barricades, rivals and attacks for 2.2 seconds. |
| **Voltar** | Highest top speed | **Bolt** strikes the leader from anywhere on the track. In first place, you get a longer boost. |

## Racing tips

### Turn a drift into a boost

The arrow below the timer shows the next bend and a suggested speed for taking it without drifting. Orange means you're above that speed. Brake before the turn or try a drift.

1. Steer into the bend and hold **Drift**. Only sliding in the direction of the bend builds charge.
2. Ease off the steering to hold your line. Steer into the turn to tighten it or countersteer to swing wider.
3. Release **Drift** on the road as you exit. Blue sparks give a short boost. Pink sparks give a longer one.

Karts reach 191–205 km/h under normal acceleration and up to 252 km/h while boosting. Braking cancels a boost. A guardrail scrape costs less speed than a direct hit, but both clear your boost and drift charge.

### Pass the pack

- **Draft** close behind a rival until you see *Slingshot!*, then pull alongside to pass.
- **Watch the road.** Blue pads give an instant boost. Take orange ramps at speed and tap Drift early in the jump to flip for a stronger landing boost.
- **Dodge attacks.** Leave the red lane before impact to recover power, or use your own power to block the hit.
- **Save a charge for lap three.** The obstacle layout changes each lap, and the final lap adds barricades.

## Development

The game uses plain HTML, CSS and JavaScript. Canvas renders the race, and Web Audio synthesizes the soundtrack and effects in the browser. Refresh the page after editing to try a change.

| File | Responsibility |
| --- | --- |
| [`index.html`](index.html) and [`style.css`](style.css) | Menus, race display, touch controls and responsive layout |
| [`game.js`](game.js) | Input, screen transitions, frame loop and sound effects |
| [`race.js`](race.js) | Circuit, kart physics, rivals, combat and rendering |
| [`lettering.js`](lettering.js) | Pixel lettering and title logo |
| [`music.js`](music.js) | The 16-bar race theme and its final-lap variation |
| [`assets/`](assets/) | Character portraits, kart sprites, skyline and icon |

### Run the tests

With Node.js 20 or later, run this command from the repository root.

```sh
node --test
```

The [race tests](test/race.test.js) exercise the simulation without a browser. To reproduce a layout in a test, pass a seed from `0` to `5` as the third argument to `new Race(id, racers, seed)`.

## Licence

Kaiju Racer is available under the [MIT licence](LICENSE).
