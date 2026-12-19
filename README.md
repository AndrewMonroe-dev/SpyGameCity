# SpyGameCity

Wireframe views of real places, a prototype for a spy game. Streets and footprints are real, everything above the ground is invented. All advertisers shown are fictional.

- `live.html`: the live field view. Draws the streets and buildings around the phone and turns with it. Works anywhere. Needs https, GPS and motion sensors, or use a demo walk.
  - `live-traffic.js`: ornamental craft flying above the streets. Never at street level, so the view never suggests that a real road is safe to cross.
  - `live-crowd.js`: people on the pavements, made up from the kind of place and the time of day. No phones are detected and no player's position is used.
- `index.html`: the first test city, downtown DeWitt only.

The exact position stays in the phone's memory and is wiped by OFF. The map service can see which map squares (about 2 km wide) are requested.

## Tests

- `node --test "tests/*.test.js"`
- `node tools/shoot-live.js`

Both use libraries from neighbouring projects on the author's PC.

## Map data

Live view: [OpenFreeMap](https://openfreemap.org), [© OpenMapTiles](https://www.openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright). `city.js` is derived from OpenStreetMap data, © OpenStreetMap contributors, under the Open Database License. Rendering uses [three.js](https://threejs.org) (MIT).
