# Pixel-art skins

Oneko includes 24 sprite sheets: 12 original sheets and 12 generated variants. Each is a 256 × 128 PNG with an 8 × 4 grid of
32-pixel frames, using the animation layout of [adryd325/oneko.js](https://github.com/adryd325/oneko.js).

The 12 original sheets were sourced from [oneko-swift](https://github.com/oneko-swift/oneko-swift/tree/8cc42f0689c009ec53561d5022597fccd7469337/Resources)
at revision `8cc42f0689c009ec53561d5022597fccd7469337`. Artwork belongs to its original creators;
this project's MIT code license does not relicense the sprite art.

| Skin ID                                                             | Credit / original source                                                                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `classic`                                                           | Masayuki Koba's original X11 oneko, via [adryd325/oneko.js](https://github.com/adryd325/oneko.js)                         |
| `tora`                                                              | Original X11 bitmaps from [tie/oneko](https://github.com/tie/oneko), assembled with cat transparency masks by oneko-swift |
| `catppuccin`                                                        | [k01e-01/catppuccineko](https://github.com/k01e-01/catppuccineko), MIT, using Catppuccin colors                           |
| `maia`, `vaporwave`                                                 | [kyrie25/spicetify-oneko](https://github.com/kyrie25/spicetify-oneko)                                                     |
| `black`, `gray`, `calico`, `ghost`, `silver`, `spirit`, `valentine` | Community art from the [Oneko Source Database](https://github.com/tallypaws/oneko_db), as credited by oneko-swift         |

See the upstream [credits](https://github.com/oneko-swift/oneko-swift#credits) for provenance.

## Use a skin

```tsx
<Oneko skin="calico" meow={false} />
```

Changing `skin` swaps the coat in place without resetting the cat's position or activity. Unknown
skin IDs fall back to `classic`. `hueRotate` remains available for tinting; selecting a coat in the
playground clears the tint to show the original art.

The `oneko` registry item ships only the classic coat; add `oneko-skins` for the other 23.
`lib/oneko/skins.ts` is the typed catalog. The classic sheet is inline in `lib/oneko/skin-classic.json`;
every other coat is a PNG data URL in its own `lib/oneko/skin-sheets/<id>.json`, which loads as a
separate chunk the first time that coat is shown. The component and its previews work without
third-party image requests. Sites with a Content Security Policy should allow `data:` in `img-src`.
The 12 original sheets keep their original pixels; `node scripts/skin-sheets.mjs` stores every sheet
as the smallest PNG that decodes to the same RGBA bytes.

To add a coat, preserve the original file and attribution, save its data URL as a JSON string in
`lib/oneko/skin-sheets/<id>.json`, add its entry to `lib/oneko/skin-catalog.ts`, and run
`node scripts/skin-sheets.mjs` to recompress it and regenerate `lib/oneko/skin-sheet-loaders.ts`.
Then run `pnpm test` and `pnpm run registry:build`. The skin tests decode every sheet and check that every
animation frame contains visible pixels.

## Your own sprite sheet

Open **Draw** in the studio (`/studio`) to edit any coat pixel by pixel, or **Appearance → Use your
own sprite** to download the classic sheet as a template and upload a PNG up to 256 KB. Use 256 × 128 pixels: 8 columns and 4 rows of 32 × 32 frames.
Keep the template’s frame positions so walking, grooming, wall scratching, and naps match the
animation. Transparent backgrounds work best. Preserve the original artwork credits when adapting it.

Uploads and drawings stay in your browser and persist with your preferences. Selecting a built-in
coat or resetting the cat takes them off your cat; **Draw** keeps your last drawing to bring back. The generated React example embeds the uploaded sheet;
for a hosted asset, use `<Oneko spriteSrc="/my-sprite.png" />`. `spriteSrc` overrides `skin`
and updates without resetting position. Omit it to return to the selected built-in coat.

## Generated coat variants

`ginger`, `sage`, `siamese`, `strawberry-milk`, `blue-frost`, `lavender`, `tuxedo`, `peach`, `honey`, `mocha`, `mint`, and `midnight-blue` were generated with
the built-in image generation tool using Classic as a reference. Original artwork
credits still apply. Each keeps Classic's silhouettes, outlines and frame positions pixel for
pixel and takes only its colors and markings from the generated concept.

Source artwork and prompts live in `output/skins/`. Run
`node scripts/prepare-generated-skins.mjs` to rebuild the 256 × 128 PNGs from those concepts
and write them to `lib/oneko/skin-sheets/`. Then run
`pnpm run registry:build`. Every variant is available in the studio and exported
React examples through its skin ID.
