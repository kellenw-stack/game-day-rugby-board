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
