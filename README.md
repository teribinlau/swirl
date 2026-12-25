# SWIRL

Audio-reactive WebGL fluid simulation. The microphone drives a real-time
Navier-Stokes solver running entirely in the browser — speak, hum or play
music and the fluid responds in colour, intensity and rhythm.

## Features

- **Real-time fluid simulation** built on Pavel Dobryakov's WebGL fluid engine
- **Microphone-driven splat injection** across 6 log-spaced frequency bands
- **Onset detection** (spectral flux) triggers bursts on transients / beats
- **Rhythm analysis** — a second, unsmoothed analyser tells kick, snare, notes
  and hats apart, sizes every hit and spots the drop after a breakdown. Every
  mode but Flow is choreographed from those events
- **13 mode presets** — each a complete scene (physics + trajectory + palette +
  brightness): Flow (each band of the sound stirs in its own colour; the first
  screen) · Smoke (fog cannons fired by the drums) · Ink (brush strokes written
  on the beat) · Rainbow (a rainbow on the kick, a prism on the snare) · Aqua (jellyfish
  that swim on the kick) · Blink (drops falling into a pond on the beat) · Vortex (a
  whirlpool that winds in a new arm on every kick) · Kaleido (a mandala drawn
  ring by ring) · Comet (a meteor shower) · Pulse (rings out on the kick, in on
  the snare) · Bounce (drops leaping out of a ring of liquid, each at its own
  pace and for its own notes) · Shanshui (mountains in washes of ink on paper,
  clear in front and out of focus far off: a near one rises on the kick, pillars
  on the snare, the notes are the far summits, and a red sun comes up on the
  drop and goes its own slow way across the sky; the mist between them is the
  fluid) · Mix (two or three of them at once, each in its own colours)
- **17 trajectories**: Random (a different effect every two bars, switched on
  the beat) · Mix · Anchors · Lissajous · Orbit · Sine wave · Smoke · Ink ·
  Rainbow · Aqua · Blink · Vortex · Kaleido · Comet · Pulse · Bounce · Shanshui
- **Autoplay** — changes the whole scene (mode, filter, material, composition)
  every four bars, on the first beat of a bar, and at every drop; picking a tab
  by hand takes over again. It never picks Paper, which turns the whole screen
  light, and shows Shanshui only by night
- **Flowing changes** — a new mode, filter, material or composition flows out of
  the button that was pressed and washes the old picture off. It sets out at
  once and has arrived as a beat falls, on the first one of a bar if that is near
  enough; at a drop autoplay lets it burst out of the middle. Settings ›
  Composition turns it off, and scenes change at once again
- **Build-up** — while the kick is away and the music grows (a riser, a drum
  roll, a filter that opens), the picture draws together towards the middle and
  darkens; in Shanshui the mountains crouch, in Bounce the ring tightens. As the
  drums come back it all lets go at once. How far it goes is a slider in
  Settings › Composition, 0 turns it off
- **Instruments as sources** — besides the microphone, a tab or a file:
  - an **audio interface**, opened with all its inputs; each source listens to
    one input (or all of them), so one interface can carry a drum mic, a piano
    and a guitar as separate sources
  - **MIDI instruments** (Web MIDI: Chrome, Edge, Firefox; not Safari) — an
    electronic drum kit, a digital piano, a keyboard. Notes become the same
    events the rhythm analyser reports: on MIDI channel 10 (drums) the kick, the
    snare, toms, hi-hats and cymbals; on other channels notes by pitch (below C3
    bass, C3–B4 middle, C5 and up high), velocity as the strength of each hit,
    held notes and the sustain pedal as levels. Every mode follows them, with
    or without a microphone
- **Mix with an effect per source** — in Settings › Sources each source can be
  given an effect (drums → Pulse, piano → Kaleido, guitar → Comet…); Mix then
  plays one layer per source, each following only its own source. Every source
  has its own rhythm analysis for this. Choices are remembered per device
- **Surround** — the picture laid out the way the sound is. With Surround on
  (the switch above autoplay, or Settings › Audio → Fluid) there is a main
  picture in the middle, full size, and a smaller one at each side of it,
  mirror images of each other. The middle of the mix — what is the same in both
  channels: usually the kick, the bass, a voice — stays in the middle; what is
  more on the left or the right is drawn at that side; what is wide (as loud
  left as right, but not the same sound: a pad, a room) is drawn at both. When
  the whole sound moves to one side the main picture slides there, and with
  nothing in the middle — a player on each side — the two sides share the
  screen. On an upright screen the sides are the top and the bottom. Every
  mode, Mix, Random and autoplay work with it.
  - *Surround spread* plays the middle on the sides too: the kick and
    sustained sound at both, quieter; hats, notes and snares at one side and
    then the other. The main picture stays as it is, and a mono source fills
    the stage as well
  - *Surround contrast* sets how small a level difference between the
    channels already counts as "to one side"
  - each source gets a *Pan* in Sources, to place it by hand (its picture
    glides there), and an interface's inputs can be taken as stereo pairs
    (1+2, 3+4…)
- **12 post-processing filters**: CSS (Frost, Dream, Grain, Vignette), SVG
  displacement glass (Ripple, Pebbled, Diamond, Molten) and WebGL shader
  filters (fluted Reeded glass, true Halftone, ASCII, 1-bit Dither)
- **4 materials** — Classic (glowing pigment), Chrome (liquid metal), Oil
  (thin-film iridescence), Paper (the same picture as ink on a light sheet,
  with dark text over it); any material stacks with any filter. In Shanshui,
  Chrome and Oil make it night: mountains of silver or of an oil film
- **3 compositions** — Plain, Mirror (one wedge of the picture folded six times
  round the centre, turning slowly) and Push in (the whole picture drifts
  towards you, faster on every kick); any of them stacks with any mode,
  material and filter. In Shanshui, Mirror is a lake and Push in walks into the
  mountains
- **Handscroll** (the switch above Surround) — a whole song as one long
  landscape: the bass is the near mountains, the treble the far ones, one red
  sun stands where the drums come back, and wild geese go by at every full minute.
  While there is sound the last pieces are kept, up to 15 minutes each, and only
  until the page is closed; an audio file can also be painted at once, without
  playing it. *Save picture* gives a JPEG 1200 pixels high (a phone offers it to
  its share sheet). Nothing leaves the device
- **Brightness and highlights** — every mode has its own exposure, and bright
  colours keep their hue instead of burning out to white; both are sliders in
  Settings › Effects
- **3-mode palette system**: Full rainbow / Single hue family / Mono greyscale
- **Live settings panel** — every parameter is tunable, with tooltips
- **Persistent settings** — Save as default to localStorage; Copy as JSON
  to share or commit as new factory defaults
- **OpenCode-inspired UI** — 100% monospace, cream-on-ink, hairline borders

## Running locally

The site lives in `public/`. `getUserMedia` (microphone) requires a secure
context, so `file://` doesn't work — you need a local server, started from
inside that directory:

```bash
cd public

# Python
python -m http.server 8765

# Node
npx serve -l 8765
```

Then open `http://localhost:8765` and grant microphone access on first visit.

## Apps

The same site as an app: `app/` for macOS, Windows and Linux (Electron), `mobile/` for Android and iOS
(Capacitor). Both run the page from inside themselves, so they work offline. The desktop app also takes system audio
on Windows, keeps the display awake and makes Present full screen; the mobile app runs full screen and keeps the
screen on. See `app/README.md` and `mobile/README.md`.

GitHub Actions (`.github/workflows/apps.yml`) builds the installers on each system. Whenever a merge into `main`
touches the apps, they land in a draft release `v<version>` (the version in `app/package.json`); publishing that
draft on GitHub releases them and creates the tag. A manual run (Actions → Apps → Run workflow) does the same.

## Tech

- **WebGL fluid**: Forked from [PavelDoGreat/WebGL-Fluid-Simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation) (MIT)
- **Audio**: Web Audio API — `AnalyserNode` with `fftSize=2048`, custom
  spectral-flux onset detector, and a rhythm analyser on a second analyser
  (linear, peak-normalised flux per range: kick, snare / notes, hats)
- **Design system**: [opencode.ai](https://opencode.ai/) terminal aesthetic
  applied via [getdesign](https://github.com/) tokens

## Files

- `public/` — the site. Only this directory is deployed, and everything in it
  is served publicly
  - `index.html` — UI, styling (opencode design tokens), SVG displacement filter defs
  - `script.js` — Fluid engine + audio analyser + panel + filter pipeline
  - `LDR_LLL1_0.png` — blue-noise texture that dithers the bloom pass
- `wrangler.jsonc` — Cloudflare Workers config; serves `public/` as static assets
- `DESIGN.md` — Reference design system spec (opencode.ai)
- `app/` — the desktop app (see `app/README.md`); `mobile/` — the Android and iOS app (see `mobile/README.md`);
  `.github/workflows/apps.yml` builds both. Neither is deployed with the site
- `film/` — source of the demo video: renders the real app frame by frame
  (see `film/README.md`), which also makes it the test bench for how the modes
  move with music; not deployed

## Licence

Fluid engine derived from Pavel Dobryakov's MIT-licensed code; rest of the
project follows the same licence.
