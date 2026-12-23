<div align="center">
  <br />
    <img src="./public/oneko-loop.svg" alt="Oneko pixel cat waking up, running, and going back to sleep" width="672" />
  <h1>Oneko</h1>
  <p>A tiny pixel cat for your website. React, Svelte, Vue, Solid, one script tag, or every site in Chrome.</p>
  <p>
    <a href="https://chromewebstore.google.com/detail/oneko/dbhinldnlhbadokpbmoeabfcfcclfjdd"><img src="./docs/media/add-to-chrome.svg" alt="Add to Chrome" width="158" height="44" /></a>
  </p>
  <p>
    <a href="https://youtu.be/WSm5wOtGrZQ">Watch the demo</a>
    ·
    <a href="https://oneko.dhrv.pw">Playground</a>
    ·
    <a href="https://oneko.dhrv.pw/studio">Studio</a>
    ·
    <a href="https://oneko.dhrv.pw/docs">Documentation</a>
  </p>
  <p>
    <a href="https://github.com/0xdhrv/oneko/stargazers"><img src="https://shieldcn.dev/github/stars/0xdhrv/oneko.svg?variant=secondary" alt="GitHub stars" /></a>
    <a href="https://github.com/0xdhrv/oneko/blob/main/LICENSE"><img src="https://shieldcn.dev/github/license/0xdhrv/oneko.svg?variant=secondary" alt="License: MIT" /></a>
    <a href="https://github.com/0xdhrv/oneko/commits"><img src="https://shieldcn.dev/github/commits/0xdhrv/oneko.svg?variant=secondary" alt="Last commit" /></a>
    <a href="https://buymeacoffee.com/0xdhrv"><img alt="Buy Me a Coffee" src="https://shieldcn.dev/badge/buymecoffee-FFDD04.svg?size=default&amp;theme=neutral&amp;logo=buymeacoffee" /></a>
  </p>
  <br />
</div>

Oneko follows the pointer, naps when things are quiet, and shares cat-themed thoughts. It comes
with 24 pixel-art coats, optional sounds, keep-out zones, and a studio for designing your own cat.

- **A parade of cats:** mount several and set `chase="cat"` so each follows the one before it.
- **Page reactions:** `napWhileTyping`, `followFocus`, and `perchOnHover`.
- **Visitor controls:** a remembered hide toggle (`setCatsHidden` or `data-oneko-toggle`) and a
  keyboard-reachable `pettable` cat.
- **Play:** `grabbable` cats can be tossed, `treats` turns a double-click into a fish, and
  `data-oneko-knockable` and `data-oneko-box` give resting cats something to knock over or sit in.
- **Tour cat:** `goTo`, `say`, `sit`, and `follow` from a React ref, `createOneko`, or
  `<oneko-cat>`, plus `data-oneko-say` comments and `onPet`, `onCatchCursor`, `onSleep`,
  `onToss`, and `onTreat` events.
- **Seasons and moods:** a holiday hat around Halloween, the winter holidays, and New Year
  (`seasonal={false}` to opt out), cat hours with `timeOfDay`, and greetings for returning
  visitors with `affection`.
- **Hosted coats:** wear any 256 × 128 sprite sheet by URL, and share it with
  `/studio?sprite=https://…`.
- **Studio:** draw every frame, record your own sounds, and share the whole cat in a link at
  [`/studio`](https://oneko.dhrv.pw/studio).

## React

Install the [shadcn registry](https://ui.shadcn.com/docs/registry) item. You get the source, so
the code is yours to change.

```bash
npx shadcn@latest add https://oneko.dhrv.pw/r/oneko.json
```

That brings the classic coat. For the other 23, install `oneko-skins`, which adds `oneko` too if it
is missing:

```bash
npx shadcn@latest add https://oneko.dhrv.pw/r/oneko-skins.json
```

Render one `Oneko` from a client component. It mounts itself on `document.body`.

```tsx
"use client";

import Oneko from "@/components/oneko";

export function CatLayer() {
  return <Oneko skin="calico" bubbleText="treat inspection in progress" />;
}
```

In Next.js App Router, load it with `dynamic(..., { ssr: false })` from a client wrapper. See the
[installation guide](https://oneko.dhrv.pw/docs#installation).

With `oneko-skins`, each coat loads as its own small chunk the first time it is used. It replaces
`lib/oneko/skin-sheet-loaders.ts` from `oneko`, so allow that overwrite if asked, and rerun it (not
`oneko.json` alone) to update. The older `oneko-classic.json` URL still works and installs the same
files as `oneko.json`.

## Svelte, Vue, and Solid

Download the component into your project. It takes the same props as the React component.

```bash
curl -o src/lib/Oneko.svelte https://oneko.dhrv.pw/frameworks/Oneko.svelte
```

```svelte
<script>
  import Oneko from "$lib/Oneko.svelte";
</script>

<Oneko skin="calico" meow />
```

```bash
curl -o src/components/Oneko.vue https://oneko.dhrv.pw/frameworks/Oneko.vue
```

```vue
<script setup>
import Oneko from "./components/Oneko.vue";
</script>

<template>
  <Oneko skin="calico" :speed="12" meow @state-change="console.log" />
</template>
```

```bash
curl -o src/components/Oneko.tsx https://oneko.dhrv.pw/frameworks/Oneko.solid.tsx
```

```tsx
import Oneko from "./components/Oneko";

export default function App() {
  return <Oneko skin="calico" meow onStateChange={console.log} />;
}
```

Each loads the engine from the hosted build in the browser, so SvelteKit, Nuxt, and SolidStart
can render them during SSR. See the [framework guide](https://oneko.dhrv.pw/docs#frameworks).

## npm

To bundle the engine and coats instead of loading them from oneko.dhrv.pw, install the package.

```bash
npm install oneko
```

```tsx
import Oneko from "oneko"; // React
import Oneko from "oneko/vue";
import Oneko from "oneko/svelte";
import Oneko from "oneko/solid";
import { createOneko } from "oneko/vanilla";
```

See the [package README](packages/oneko/README.md) for sounds and SSR notes.

## Any other site

Astro, Hugo, WordPress, or plain HTML can use one script tag. Options are `data-` attributes named
after the props.

```html
<script type="module" src="https://oneko.dhrv.pw/oneko.js" data-skin="calico" data-meow></script>
```

You can also use a `<oneko-cat>` element, which fires `statechange` events and works in Angular,
Lit, and other frameworks, or the `createOneko()` API. See
[Without React](https://oneko.dhrv.pw/docs#html).

## Chrome extension

[Add Oneko to Chrome](https://chromewebstore.google.com/detail/oneko/dbhinldnlhbadokpbmoeabfcfcclfjdd)
to let the cat follow your cursor as you browse. Open Oneko in the toolbar to pick a coat,
adjust the cat’s size, turn on sounds, or hide Oneko on a specific site.

<p align="center">
  <a href="https://youtu.be/WSm5wOtGrZQ">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/media/oneko-chrome-dark.png" />
      <img src="./docs/media/oneko-chrome.png" width="672" alt="Watch Oneko for Chrome on YouTube" />
    </picture>
    <br />
    ▶ Watch the 18-second demo
  </a>
</p>

To build and load the extension locally, see the [extension guide](extension/README.md).

## Documentation

The [documentation](https://oneko.dhrv.pw/docs) covers every prop, skins, zones, sounds, events,
and the studio. Agents can read the [Markdown version](https://oneko.dhrv.pw/docs.md) or
[llms.txt](https://oneko.dhrv.pw/llms.txt).

## Development

```bash
pnpm install
pnpm dev
```

```bash
pnpm lint
pnpm fmt:check
pnpm test
pnpm test:browser
pnpm build
```

`pnpm build` regenerates the registry and `public/oneko.js` before building the site.
`pnpm build:package` builds the npm package in `packages/oneko/dist`, and `pnpm build:extension`
builds the Chrome extension and its Web Store zip in `dist/`. To deploy
to Cloudflare Workers, run `pnpm preview` locally, then `pnpm deploy`. See the
[development notes](docs/development.md) for details.

| Path                      | Purpose                                     |
| ------------------------- | ------------------------------------------- |
| `components/oneko.tsx`    | Installable React component.                |
| `hooks/` and `lib/oneko/` | Animation hook and engine.                  |
| `lib/oneko/vanilla*.ts`   | Framework-free build served as `/oneko.js`. |
| `public/frameworks/`      | Svelte, Vue, and Solid components.          |
| `packages/oneko/`         | npm package and its framework entries.      |
| `extension/`              | Chrome extension.                           |
| `registry.json`           | Source manifest for the shadcn registry.    |
| `app/`                    | Playground, studio, and documentation.      |

## Credits

Oneko is inspired by [adryd325/oneko.js](https://github.com/adryd325/oneko.js) and the skin gallery
in [oneko-swift](https://github.com/oneko-swift/oneko-swift). The sprite artwork belongs to its
original creators; see [skin credits](docs/skins.md).

Code is available under the [MIT License](LICENSE).
