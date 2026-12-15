# controller-bit

A web app for sending button events to [micro:bit](https://microbit.org/)
devices over Bluetooth — forked from
[JakobST1n/microbit-gamepad](https://github.com/JakobST1n/microbit-gamepad)
with two additions:

1. **External game controller support** — play with an Xbox, PlayStation or
   Nintendo Switch Pro controller (via USB or Bluetooth) instead of, or at
   the same time as, the on-screen touch controls. Any controller the
   browser recognises works: button bindings are remappable, the stick
   supports all 8 directions (diagonals press two buttons at once), and
   there are toggles for rumble and the Nintendo A/B button swap.
2. **A new layout: "Joystick + Buttons (1/2/3/4)"** — a two-axis joystick on
   the left and four buttons on the right, working with the *stock* MakeCode
   `MES_DPAD` firmware (no special micro:bit code needed).

Everything else — the micro:bit Bluetooth protocol, the PWA behaviour, the
three original layouts — is unchanged from upstream.

## Usage

### Programming the micro:bit

No firmware work is required. The app sends standard `MES_DPAD` events, so
in MakeCode just listen for the `on button A (pressed/released)`-style
events (they arrive as `MES_DPAD` button events), or use the
`on dpad button` blocks from the maker extensions.

### Controlling the micro:bit

Open **https://bogbogbogbog.github.io/controller-bit/** in Google Chrome or
Microsoft Edge, press **CONNECT**, and pick your micro:bit. Buttons then
send events to the paired micro:bit.

See [CHANGELOG.md](CHANGELOG.md) for what changed in each release.

**External controller:** open Settings (gear icon) and scroll to *External
controller*. Press any button on your pad — it appears in the list. Use
*Rebind* to assign any physical button to any micro:bit button; bindings
save automatically. The *deadzone* slider controls how far the stick must
move before a direction registers.

### Browser support

| Browser | Touch controls | External controller | micro:bit Bluetooth |
|---|---|---|---|
| Chrome / Edge (desktop, Android) | ✅ | ✅ | ✅ |
| Safari / Firefox (desktop) | ✅ | ✅ | ❌ no Web Bluetooth |
| iOS — *any* browser (Chrome on iOS is Safari inside) | ✅ | ✅* | ❌ no Web Bluetooth |
| iOS via the free **Bluefy** browser | ✅ | ✅ | ✅ |

\* The Gamepad API (external controllers) works on iOS Safari; only the
Bluetooth link to the micro:bit is restricted to Chromium. On iPhone/iPad,
open the page in the [Bluefy](https://bluefy.app/) browser to connect to a
micro:bit.

## Developing

Requires Node.js 18+ (tested on Node 26; no native modules to compile).

```
npm i
npm run build      # builds into dist/
npm run serve      # serves dist/ at http://localhost:8080/
npm test           # smoke tests
npm run deploy     # bump version, build, publish dist/ to the gh-pages branch
```

Notes:

- `npm run deploy` rewrites **only** the `gh-pages` branch (force-pushed);
  `main`'s history is never rewritten. First deploy creates `gh-pages`.
  Enable it once in GitHub: *Settings → Pages → Deploy from a branch →
  `gh-pages` / root*.
- Web Bluetooth needs a secure context. `localhost` counts, so the UI can be
  developed locally, but pair with a real micro:bit from the deployed
  https:// URL (or a local https server).
- The esbuild bundle step shells out to the esbuild binary. If your
  environment blocks process spawning, `build.mjs` prints the exact manual
  command to run instead.

## Licence & credits

This program is free software: you can redistribute it and/or modify it
under the terms of the GNU General Public License as published by the Free
Software Foundation, version 3 — or (at your option) any later version.
See [LICENSE](LICENSE).

Based on [microbit-gamepad](https://github.com/JakobST1n/microbit-gamepad)
and its predecessor [HOVER:BIT BLE](https://github.com/JakobST1n/hoverbit-ble)
by Jakob Stendahl, both GPL-3.0. This fork adds external game-controller
support, a new joystick+buttons layout, and a Node-based build pipeline;
modified 2026-12-06.

The micro:bit BLE service/characteristic UUIDs and `MES_DPAD` event codes
follow the [micro:bit DAL Bluetooth profile](https://github.com/lancaster-university/microbit-dal/blob/master/inc/bluetooth/MESEvents.h).
Font Awesome Free (CSS + webfonts) is bundled under
[CC-BY-4.0 / SIL OFL 1.1 / MIT](https://fontawesome.com/license/free).
