# SpyGameCity

Wireframe views of real places, a prototype for a spy game. Streets and footprints are real, everything above the ground is invented. All advertisers shown are fictional.

- `live.html`: the live field view. Draws the streets and buildings around the phone and turns with it. Works anywhere. Needs https, GPS and motion sensors, or use a demo walk.
  - `live-traffic.js`: ornamental craft flying above the streets. Never at street level, so the view never suggests that a real road is safe to cross.
  - `live-crowd.js`: people on the pavements, made up from the kind of place and the time of day. No phones are detected and no player's position is used.
  - `live-drop.js`: the dead drop, only with `?drop`. Picks a named public place 300 to 800 m away, never within 60 m of a school, clinic or place of worship.
- `day/`: one day as a spy, version 2. Two number stations each morning, one the enemy copying ours, picked by a partner's text. A SIGNAL.EXE desk job, then a dead drop with a tail to shake, drones to wait out, a text that may be fake and a chalk mark drawn by finger. The station voice is clips of the Windows Zira voice in `day/voice/`, pitched up and thinned in the page, with our own music box tune. Saved on the phone only. `?fast` is test mode.
- `signal/`: SIGNAL.EXE, the two-dial code game. `?job=N` is the desk job for the day page.
- `index.html`: the first test city, downtown DeWitt only.

The exact position stays in the phone's memory and is wiped by OFF. The map service can see which map squares (about 2 km wide) are requested.

## Tests

- `node --test "tests/*.test.js"`
- `node tools/shoot-live.js`
- `node tools/shoot-day.js`

Both use libraries from neighbouring projects on the author's PC.

## Map data

Live view: [OpenFreeMap](https://openfreemap.org), [© OpenMapTiles](https://www.openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright). `city.js` is derived from OpenStreetMap data, © OpenStreetMap contributors, under the Open Database License. Rendering uses [three.js](https://threejs.org) (MIT).
