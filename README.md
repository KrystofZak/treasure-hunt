# Treasure hunt

A one-day treasure hunt on a phone. You plan a route on a map: a start and the places after it. Each riddle on her phone leads to a place, and at that place she finds a password that unlocks the next riddle. The password at the last place unlocks the gift.

- **Her app:** `index.html`. She scans the QR code on her start card, sees the start on her map and reads riddle 1. Her map only shows the start and the places she has already reached.
- **Your editor:** `editor.html`. Plan the route, write the riddles and passwords, print the cards and download the hunt file.

Live: https://krystofzak.github.io/treasure-hunt/ (editor at `/editor.html`).

## No spoilers in the repo

The published `public/hunt.json` holds only the start and riddle 1 in plain text, because she sees them from the beginning. Everything else (place names, coordinates, notes, riddles 2 onwards and the final message) is encrypted per place (AES-GCM) with a key derived from that place's password (PBKDF2-SHA256, 150,000 rounds). The next riddle can only be read once the password before it has been typed, so the repo and the site can stay public.

Short passwords such as `1` or `2` are fine for a test run but easy to guess. Use real words on the day.

Passwords ignore capitals, spaces, punctuation and accents, so `Café`, `cafe` and ` CAFE ` all match. Add alternatives under "Also accept".

## Planning a hunt

1. Open the editor: `npm run dev`, then http://localhost:5173/editor.html (or use the live `/editor.html`).
2. Search for the area, press **Add a place** and tap the map for the start, then for each place in order. Drag pins to adjust, and use the arrows to reorder.
3. The first stop is the start. Give it the name she sees; it needs no riddle or password.
4. For each place after the start, fill in:
   - the riddle that leads to it
   - the password she finds there (leave a card, or use a word already written there)
   - the place name she sees
   - an optional hint and note
5. The last place is the gift. Write what she reads when she types its password.
6. **Preview her phone** plays the draft in a new tab. Preview progress is kept separate from hers.

The draft autosaves in that browser only. Use **Backup** to download a copy (it contains the riddles and passwords, so keep it out of the repo; `.gitignore` already blocks `hunt-backup*.json` and `hunt-draft*.json`).

## Publishing

1. Press **Download hunt file** in the editor.
2. Replace `public/hunt.json` with the downloaded file. Or save your backup as `hunt-draft.json` in the repo folder and run `npm run hunt`, which writes `public/hunt.json` from it.
3. Commit and push to `main`. The GitHub Actions workflow tests, builds and deploys to GitHub Pages.

Every download makes a new hunt id. This resets her progress, so publish before the day starts, not during it.

## Printing

- **Print start card:** the QR code to her app. Hand this to her.
- **Print password cards:** one card per place with its password, four per A4 sheet with cut lines. Leave each one at its place.

## Development

Requires Node 22.12 or newer.

```sh
npm install
npm run dev        # local server
npm test           # unit tests (Vitest)
npm run typecheck
npm run build      # type-check and build to dist/
npm run hunt       # build public/hunt.json from hunt-draft.json
npm run demo-hunt  # build public/hunt.json from the Prague example
```

The example hunt's passwords are: latte, rose, river, ice cream, cinema, book, tower, pond.

## Credits

- Map: [MapLibre GL JS](https://maplibre.org) (BSD-3-Clause) with [OpenFreeMap](https://openfreemap.org) tiles, data © OpenStreetMap contributors.
- Address search: [Nominatim](https://nominatim.org).
- Fonts: Fondamento and Alegreya Sans, SIL Open Font License 1.1 (see `public/licenses/`). Both cover Czech.
- QR codes: [uqr](https://github.com/unjs/uqr) (MIT).
