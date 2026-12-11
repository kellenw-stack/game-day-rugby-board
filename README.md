# Pitch Board (Game Day Rugby App)

A fast, full-screen rugby coaching whiteboard. A top-down rugby pitch with field lines that a coach draws on with a finger or stylus during match stoppages.

- Single-page web app (`index.html`), no build step and no dependencies.
- Installable as a PWA on Android tablets and iPads (`manifest.webmanifest`, `sw.js`, `icons/`).
- Portrait: our team attacks bottom to top. Landscape: full-size sideways pitch, our team attacks left to right.

## Run locally

Serve the folder with any static server, for example:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000 (the service worker needs `http://localhost` or HTTPS).

## Regression tests

```sh
node tests/regression.js
```

Drives the app in headless Chromium (Playwright) on a tablet in landscape and portrait and on a phone: every formation in 15s/10s/7s in attack and defence, drawing and undo, Tackle here phase play, Kick here, the ball, clear, reload and the offline service worker. Run it before every release; it exits non-zero on any failure. It does not cover real Android/iPad hardware, Safari/WebKit, pen pressure or pinch-zoom.
