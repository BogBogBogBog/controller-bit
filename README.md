# controller-bit

A web app for sending button events to [micro:bit](https://microbit.org/) devices
over Bluetooth — play with an Xbox, PlayStation or Switch Pro controller, or with
the on-screen touch controls.

**[Open the app →](https://bogbogbogbog.github.io/controller-bit/)**

Current version **2.6.3** · [Changelog](CHANGELOG.md) · [Source](https://github.com/BogBogBogBog/controller-bit)

---

## What it does

- **External game controllers** — any controller the browser recognises. Button
  bindings are remappable, the stick supports all 8 directions (diagonals press
  two buttons at once), with rumble and Nintendo A/B-swap toggles.
- **On-screen touch controls** — d-pad and buttons, or the two-stick layout.
- **Multi-Robot mode** — one phone driving several micro:bits, each card with
  its own controller and its own binding profile.
- **Monochrome themes** — Mono Dark, Mono Light, Mono Strict, plus the original
  Graphite ramp.
- **Readable labels** — controls show a meaningful alias (`▲`, `C`) with the
  micro:bit protocol letter small beneath, so the screen means something without
  breaking the MakeCode mapping. A Raw mode shows the protocol letters alone.

No firmware work is required: the app sends standard `MES_DPAD` events, so in
MakeCode listen for `on button A (pressed/released)`-style events.

## Browser support

Needs Web Bluetooth. Chrome and Edge on desktop and Android. On iPhone, open the
page in the [Bluefy](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055)
browser — Safari does not expose Web Bluetooth.

## Developing

```bash
npm install
node build.mjs      # bundle src/ into dist/
node serve.mjs      # preview at http://localhost:8080/controller-bit/
node deploy.mjs     # build + publish dist/ to gh-pages
```

Tests live in `tests/` and boot the real built bundle in jsdom:

```bash
node tests/<name>.test.mjs     # NOT `node --test` (cannot spawn in some sandboxes)
```

> **Service worker:** after a deploy, a normal reload can still serve the old
> cached bundle. Hard-refresh (Ctrl+Shift+R) or clear site data if the version
> in the corner looks stale.

## Licence & credits

GPL-3.0-or-later. Forked from
[JakobST1n/microbit-gamepad](https://github.com/JakobST1n/microbit-gamepad);
the micro:bit Bluetooth protocol, the PWA behaviour and the three original
layouts are unchanged from upstream.

---

_This file is published to the `gh-pages` branch by `deploy.mjs` alongside the
built app, so GitHub has a README to display at the repository root of that
branch._
