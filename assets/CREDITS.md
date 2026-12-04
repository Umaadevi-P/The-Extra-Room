# Credits and licences

Everything the game loads is listed here. The rule for this project: free to use with no attribution required (CC0, public
domain, or a permissive licence), so the game can be hosted anywhere.

## Code and fonts loaded from the web

| Item | Licence | Source |
|---|---|---|
| Three.js 0.160.0 (core, plus the `examples/jsm` addons EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, OutputPass) | MIT | https://threejs.org, loaded from unpkg.com |
| Fraunces (display font) | SIL Open Font License 1.1 | Google Fonts |
| Barlow Condensed (label font) | SIL Open Font License 1.1 | Google Fonts |
| Newsreader (reading font) | SIL Open Font License 1.1 | Google Fonts |
| IBM Plex Mono (data font) | SIL Open Font License 1.1 | Google Fonts |
| Gaegu, Caveat (notebook handwriting) | SIL Open Font License 1.1 | Google Fonts |
| Special Elite, Permanent Marker (documents and stamps) | Apache License 2.0 | Google Fonts |

The MIT licence asks that its notice stay with copies of the library. The library is loaded from the CDN with its notice
intact, so nothing needs to be added to the game.

## Bundled assets

None. The game ships with no model, texture, image, music or sound files.

| File | Creator | Licence | Source |
|---|---|---|---|
| (none) | | | |

If you add your own character art to `assets/characters/` (see `MANIFEST.md`), list it here with its creator and licence.

## Original work, made in code

These are original to this repository and need no credit:

- **Objects and furniture**: built from merged primitives with vertex colours and canvas-drawn faces (`js/engine/objectMeshes.js`).
- **Textures**: per-theme wallpapers, floors and surfaces painted on canvas (`js/engine/proceduralTextures.js`).
- **Characters**: painted standees drawn on canvas (`js/characters.js`, `js/portraits.js`).
- **Photographs and documents**: drawn on canvas (`js/photo.js`, `js/ui/examinationView.js`).
- **Films**: the prologue, epilogue and ending are drawn on canvas (`js/prologue.js`, `js/epilogue.js`, `js/ending.js`).
- **Sound and music**: synthesised with the Web Audio API, including the generative score and its reverb (`js/audio.js`,
  `js/audioLogic.js`).
- **Story and text**: all writing in the game.
