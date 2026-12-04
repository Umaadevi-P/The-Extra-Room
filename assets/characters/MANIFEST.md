# Character image manifest

Optional art for the people in The Extra Room. **The game runs completely without any of these files**: each
character is drawn as a procedural figure unless an image is supplied, loads, and is enabled.

## Where to put the files

Upload every file into this folder: `assets/characters/` (served as `/assets/characters/<filename>`).

## Format

- PNG or WebP with a **transparent background** (alpha channel). No backdrop, no baked shadow.
- Full-body, front-facing, feet at the bottom edge of the image, figure filling the height.
- Recommended size **512 x 1024 px** (1:2). Any size with a similar aspect works; it is scaled to about 1.7 m tall.
- Keep each file under about 500 KB.

## Files

| Filename | Character | Notes |
|---|---|---|
| `player.png` | Ari (the player) | Orange coat, teal scarf, short dark hair |
| `ines.png` | Ines Marlow, night nurse | Teal coat, hair in a bun |
| `tobias.png` | Tobias Venn, records clerk | Mustard coat, curly brown hair, glasses |
| `wren.png` | Wren Halloway, student | Purple coat, long red hair, yellow scarf |
| `calder.png` | Calder Okoye, building services | Olive coat, dark cap |
| `priya.png` | Priya Nandakumar, visitor | Rose coat, long braid |
| `lior.png` | Lior Vance, piano teacher | Green jumper, short brown hair |
| `noam.png` | Noam Vance, piano teacher (Lior's twin) | Blue-grey coat, same face as Lior |
| `hollis.png` | Hollis Brandt, security | Slate coat, grey hair, glasses |
| `odette.png` | Odette Rane, housekeeper | Pink coat, hair in a bun |
| `silas.png` | Silas Quill, caretaker | Brown coat, white hair, glasses |

Character data comes from `js/data/cast.js` (occupants) and `js/data/story.js` (player name).

## Turning images on

Images are only requested for characters that are enabled, so a checkout with no files makes no requests and
logs no missing-file errors. After adding files, call `enableCharacterImages()` (all) or
`enableCharacterImages(['ines', 'wren'])` (some) from `js/characters.js` before creating characters. If an
enabled image fails to load, that character keeps its procedural figure.
