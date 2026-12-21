# Treasure hunt

A one-day treasure hunt on a phone. You plan a route of places on a map. At each place you leave a printed riddle. Its answer unlocks the next place on her map, and the last place is the gift.

- **Her app:** `index.html`. She scans the QR code on her start card, solves riddle 1, and types the answer to unlock place 1. A new riddle waits at every place.
- **Your editor:** `editor.html`. Plan the route, write the riddles, print the cards and download the hunt file.

Live: https://krystofzak.github.io/treasure-hunt/ (editor at `/editor.html`).

## No spoilers in the repo

The published `public/hunt.json` holds no names, coordinates, notes or answers in plain text. Each place is encrypted (AES-GCM) with a key derived from its answer (PBKDF2-SHA256, 150,000 rounds). A place can only be read once the answer before it has been typed, so the repo and the site can stay public.

Riddles are never published at all: they only exist in your draft and on the printed cards.

Answers ignore capitals, spaces, punctuation and accents, so `Café`, `cafe` and ` CAFE ` all match. Add alternatives under "Also accept".

## Planning a hunt

1. Open the editor: `npm run dev`, then http://localhost:5173/editor.html (or use the live `/editor.html`).
2. Search for the area, press **Add a place** and tap the map for each stop, in order. Drag pins to adjust, and use the arrows to reorder.
3. For each place, fill in:
   - the riddle that leads to it
   - its answer
   - the place name she sees
   - an optional hint and note
4. The last place is the gift. Write what she reads when she gets there.
5. **Preview her phone** plays the draft in a new tab. Preview progress is kept separate from hers.

The draft autosaves in that browser only. Use **Backup** to download a copy (it contains the answers, so keep it out of the repo; `.gitignore` already blocks `hunt-backup*.json`).

## Publishing

1. Press **Download hunt file** in the editor.
2. Replace `public/hunt.json` with the downloaded file.
3. Commit and push to `main`. The GitHub Actions workflow tests, builds and deploys to GitHub Pages.

Every download makes a new hunt id. This resets her progress, so publish before the day starts, not during it.

## Printing

- **Print start card:** the QR code to her app plus riddle 1. Hand this to her.
- **Print riddle cards:** riddles 2 onwards, four per A4 sheet with cut lines. Each card says which place it belongs at.

## Development

Requires Node 22.12 or newer.

```sh
npm install
npm run dev        # local server
npm test           # unit tests (Vitest)
npm run typecheck
npm run build      # type-check and build to dist/
npm run demo-hunt  # rebuild public/hunt.json from the Prague example
```

The example hunt's answers are: latte, rose, river, ice cream, cinema, book, tower, pond.

## Credits

- Map: [MapLibre GL JS](https://maplibre.org) (BSD-3-Clause) with [OpenFreeMap](https://openfreemap.org) tiles, data © OpenStreetMap contributors.
- Address search: [Nominatim](https://nominatim.org).
- Fonts: Fondamento and Alegreya Sans, SIL Open Font License 1.1 (see `public/licenses/`). Both cover Czech.
- QR codes: [uqr](https://github.com/unjs/uqr) (MIT).
