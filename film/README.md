# SWIRL demo video

Source of the 96-second demo video (1080p60). It is not a screen recording: the real app in
`../public` is rendered frame by frame in headless Chromium, driven by the film's own soundtrack,
with the titles, pointer and transitions drawn on a stage around it.

## Render it

Needs Node 18+, Python 3 with `numpy`, `scipy` and `Pillow`, and `ffmpeg` with libx264.

```bash
cd film
npm ci
npx playwright install chromium
npm run audio     # soundtrack, its per-frame analyser data, effects track and final mix (~1 min)
npm run render    # 32 chunks, 3 at a time -> lossless intermediates in out/shots (~7.5 GB)
npm run encode    # out/SWIRL-demo-1080p60.mp4 (CRF 18, ~310 MB)
```

`npm run render` took 31 minutes on 4 cores with Chromium's software GL. Everything is
deterministic: re-rendering reproduces the same frames. Of the frames compared, most were
identical and one differed by a single level in a dozen pixels (checked with the pinned
Playwright's Chromium on software GL; a hardware GPU may differ more).

The video that was released shows the app as it was at commit `d4efbfd`. All nine modes have
been reworked since, so rendering against today's `../public` gives them their new choreography
under look-book settings (`K.LOOKS`) and captions that were made for the old ones: Aqua, for one,
comes out overexposed, and its caption still speaks of bubbles. Before a new release of the
video, retune the looks and rewrite the captions in `stage/shots/modes.js`. To get the released
frames again, render against that build of the app:

```bash
git worktree add /tmp/swirl-d4efbfd d4efbfd
```

```bash
SWIRL_APP=/tmp/swirl-d4efbfd/public npm run render
```

Re-render only what changed, then encode again:

```bash
python3 tools/render_all.py --only mode2,panel --force mode2,panel
```

Smaller encodes:

```bash
bash tools/assemble.sh 24 out/SWIRL-demo-1080p60-web.mp4
```

```bash
bash tools/assemble.sh 27 out/SWIRL-demo-720p60-small.mp4 "scale=1280:720:flags=lanczos"
```

## The second film: 节拍，看得见。

A 92-second film about the rhythm: what each of the nine modes does with the kick, the snare and the
hats, then Mix, Random and Autoplay. Same stage, its own soundtrack and shots.

```bash
npm run audio2    # audio/synth2.py, its analyser data, what the app's rhythm analyser hears, effects and mix
npm run render2   # the nine tiles of the grid (out/tiles), then 16 chunks -> out/shots2
npm run encode2   # out/SWIRL-demo2-1080p60.mp4
```

| bars  | frames    | shots             | section                                                        |
|-------|-----------|-------------------|----------------------------------------------------------------|
| 1–6   | 0–719     | `o2`              | the kit comes in one drum at a time over Pulse; title          |
| 7–22  | 720–2639  | `tour1`…`tour8`   | eight modes, two bars each, and what each does with each drum |
| 23–42 | 2640–5039 | `live`            | one beat, nine moves (grid); breakdown; Mix; Random; Autoplay  |
| 43–46 | 5040–5519 | `outro2`          | end card                                                       |

- The soundtrack keeps kick and snare apart (a backbeat) until the drop, so the app hears each drum
  on its own. `node tools/rhythm_eval.js audio/features2_beat.bin audio/music2_meta.json --missed`
  shows what it misses.
- The drum display (`K.seq` in `stage/kit2.js`) draws what the app's rhythm analyser calls, frame by
  frame: `rhythm_eval.js --hits` runs the app's own `Rhythm` class over the soundtrack and writes
  `audio/features2_hits.json`.
- The modes are shown as the app ships them, except Kaleido and Comet, which the film plays with the
  panel's colour gain raised (1.3 and 0.9, `K.LOOK2`): at the factory 0.41 they are mostly black between hits.
- The grid's nine tiles are rendered by the `tile_*` shots (`tools/tiles.py`) and shown as images.
- Mix's layers, Random's modes and Autoplay's scenes are random in the app. The film picks them
  (`MIX_LAYERS`, `RANDOM_PICKS`, `SCENES` in `stage/shots2/live.js`); when they change is the
  app's own doing. Random runs on the water of the Mix preset, the last one clicked.

## The third film: 使用说明 / Instructions for use

A 96-second manual for the app, in Chinese and in English: five steps on paper. The fluid is seen
two ways: as light in a screen (the app as it is, in a frame on the page) and as ink in the paper
(the same picture inverted in lightness and multiplied into the page, `#win.ink` in `stage/film3.css`).
Same stage, its own soundtrack (100 BPM: a beat is 36 frames, a bar 144), shots and type.

```bash
npm run audio3    # audio/synth3.py, its analyser data, what the app's rhythm analyser hears, effects and mix
npm run render3   # the nine plates of the specimen sheet (out/tiles3), then 13 chunks per language -> out/shots3_zh, out/shots3_en
npm run encode3   # out/SWIRL-demo3-zh-1080p60.mp4 and out/SWIRL-demo3-en-1080p60.mp4
```

One language took 23 minutes to render on 4 cores (`--par 4`); its intermediates are about 3.5 GB.

It comes on two stocks: cream (the default) and white. For the white edition add `--paper white` to
`render_all.py` and `FILM_PAPER=white` to `assemble.sh` (or `"paper":"white"` to a still's `--cfg`); the
plates of the specimen sheet are the same for both.
One language at a time: `python3 tools/render_all.py --film 3 --lang en`, then
`FILM=3 FILM_LANG=en bash tools/assemble.sh 18 out/SWIRL-demo3-en-1080p60.mp4`. A single still, in a
language: `node tools/render.js f3_cover --stills 420 --cfg '{"lang":"en"}'`.

| bars  | frames    | shot       | page                                                                  |
|-------|-----------|------------|-----------------------------------------------------------------------|
| 1–4   | 0–575     | `f3_cover` | a drop of ink lands; the cover, its seal                              |
| 5–6   | 576–863   | `f3_need`  | "You will need": a browser, some sound, a pair of eyes                |
| 7–14  | 864–2015  | `f3_start` | step 1, open the page; step 2, feed it sound (sources, the mixer)     |
| 15–22 | 2016–3167 | `f3_modes` | step 3, pick a mode: a click on every downbeat                        |
| 23    | 3168–3311 | `f3_spec`  | the nine modes over one bar, printed as nine plates of ink            |
| 24–30 | 3312–4319 | `f3_yours` | step 4, make it yours: materials, eight filters, the settings panel   |
| 31–35 | 4320–5039 | `f3_auto`  | step 5, let it play: Mix, Autoplay, Surround, Present                 |
| 36–40 | 5040–5759 | `f3_end`   | the app as the whole frame; the back cover                            |

- Every text is written twice, `K3.L(zh, en)` in `stage/shots3/`; `--cfg '{"lang":"en"}'` picks the
  language of the page and of the app's own interface (`stage/kit3.js`).
- The parts of a page are in `stage/kit3.js`: the app's window with a zoom inside a fixed frame
  (`K3.win`), the step number that rolls over (`K3.step`), lists that tick themselves off, hairlines
  and brackets that point at the interface, and the ways one page covers another (sheets, a disc,
  doors, slats).
- The modes are shown as the app ships them, except Kaleido and Comet, played with the panel's colour
  gain raised as in the second film, and Smoke (0.9 instead of 0.41: its plumes are dim against this
  soundtrack otherwise) (`K3.mode`). Materials and filters are clicked, so they come with the app's
  own defaults.
- A page that changes without the app being seen to jump is always covered at the cut: every shot
  boots its own app.
- `f3_spec` runs without the app: its nine plates are rendered by the `f3_tile_*` shots
  (`tools/tiles.py --film 3`) and shown as images.
- What the film picks for the app's random choices: Mix's three modes and the scene Autoplay turns to
  (`MIX_LAYERS`, `SCENE` in `stage/shots3/auto.js`), the two scenes of the finale (`SCENES` in
  `stage/shots3/end.js`). The second of those comes when the app's own kick counter reaches sixteen;
  the shot starts the counter at 10, where it would stand had Autoplay been on since bar 32.

## How it works

- `stage/index.html` hosts the app in an iframe. `stage/appinit.js` gives it a fake clock, a seeded
  `Math.random` and film-time timers; `stage/film.js` takes over its frame loop, so one call to
  `FILM.frame(f)` advances the app by exactly 1/60 s.
- The app's `AnalyserNode` returns the soundtrack's own analyser data for that frame.
  `tools/analyze.js` computes it offline with Chrome's AnalyserNode at the app's settings, so the
  fluid reacts to the music exactly as it would live.
- `tools/render.js` screenshots each frame through the DevTools protocol and pipes the PNGs into
  ffmpeg. A shot replays its state changes before the first captured frame, so any frame range of
  any shot can be rendered on its own; `tools/render_all.py` uses that to render chunks in parallel.
- The pointer is drawn by the film but drives the real UI: hover styles, tooltips, clicks and
  slider `input` events all go through the app's own handlers.
- The material wipes and the triptych render the same simulation frame several times with
  different materials and composite them under the app's UI.

## Timeline

120 BPM at 60 fps, so one bar is 120 frames. Cuts land on bar lines.

| bars  | frames    | shots               | section                                        |
|-------|-----------|---------------------|------------------------------------------------|
| 1–8   | 0–959     | `open`              | cold open, title card, how it works            |
| 9–12  | 960–1439  | `sources`           | 01 sources                                     |
| 13–20 | 1440–2399 | `mode1`…`mode9`     | 02 modes                                       |
| 21–28 | 2400–3359 | `mat1`…`mat4`       | 03 materials                                   |
| 29–36 | 3360–4319 | `filt`, `combo1`…`6`| 04 filters, then mode × material × filter      |
| 37–40 | 4320–4799 | `panel`             | 05 settings panel                              |
| 41–44 | 4800–5279 | `pres1`…`pres5`     | 06 present mode                                |
| 45–48 | 5280–5759 | `outro`             | end card                                       |

## Editing

- Texts and timing live in `stage/shots/*.js`, one file per section. Shared components (headers,
  big names, pointer, camera) are in `stage/kit.js`, styles in `stage/film.css`.
- The look of each mode is a set of real panel settings: `K.LOOKS` in `stage/kit.js`.
- The soundtrack is `audio/synth.py`. Changing it changes the analyser data, and with it every
  frame of fluid.
- Preview without rendering a whole shot:

  ```bash
  node tools/render.js mode3 --stills 0,60
  ```

  Stills go to `out/stills`. `tools/looks.py` renders a batch of settings into one contact sheet,
  `tools/sheet.py` and `tools/filmsheet.py` build contact sheets from stills or from a video.
- Checks on a finished video: `tools/motioncheck.py` reports frozen frames and unexpected
  single-frame jumps, `tools/qrcheck.js` decodes the QR code of the end card from a frame.
- The shots click controls by selector and label. If the app's UI changes, the shots that use those
  controls need the same change.

## Measuring how a mode moves with music

The same stage is the test bench for the app's rhythm: it can run any mode, exactly as shipped,
over any analysed soundtrack, and the soundtrack generator knows where every drum hit is.

- `node tools/rhythm_eval.js` runs the app's `Rhythm` analyser over the soundtrack and reports how
  many of the kicks, claps and hats it heard, how late, and a bar-by-bar timeline.
- `python3 tools/beatstrip.py <name> <MODE>` renders a strip of frames around a beat
  (`out/stills/strip_<name>.png`): what the picture does in the half second after a kick.
- `node tools/groove.js <MODE>` watches the picture the way a beat detector listens to sound and
  prints how much new light and motion follow a kick. `--json` keeps the per-frame series.
- `node tools/drawcost.js <MODE>` counts the draw calls and pixels a mode costs per frame.
- `npm run check` loads the app on its own in WebGL 2, in WebGL 1 and as a phone held upright,
  clicks through every mode and reports page errors, shaders that failed and modes that draw
  nothing — and whether Blink got its pond (the wave field it drips into) or fell back to rings.
  It also draws one mode on paper, in the mirrors and pushed in, and Shanshui by day, with its lake
  and by night: each of these has to flow in over the one before; and the sun and the geese of
  Shanshui must not leap, however often the drums come back. The picture is drawn together
  and let go as at a drop, and a short song is painted as a scroll, with one sun, and saved.
  `node tools/appcheck.js webgl2` (or `webgl1`, `phone`) runs one of the three, so they can run side by side.
- `beatstrip.py`, `groove.js` and `drawcost.js` take `--app <dir>` to run another build of the app
  (an older checkout of `public/`) for a before / after pair.
- Stereo: `python3 audio/stereo_test.py audio/test` writes a test signal with every drum put left,
  right or in the middle on purpose, a wide shaker and wide claps, a stretch where everything glides from left to
  right, and one with a player on each side and nothing in the middle (`audio/test/stereo.wav`;
  analyse it with `node tools/analyze.js 1 audio/test/stereo.wav audio/test/stereo`).
  `tools/analyze.js` also writes each channel's rhythm spectra (`x_beatL.bin`, `x_beatR.bin`), the
  stage feeds them to the app's `StereoImage`, and `node tools/stereo_eval.js audio/test/stereo`
  prints where the app hears every kick, snare and hat and how wide, and checks it against what the
  generator did — and that each hit reaches the part of the Surround stage it belongs to, that the
  main picture goes where the sound is, and that the wings open only with nothing in the middle. On
  any soundtrack with both channels' spectra (`node tools/stereo_eval.js audio/features2`) it checks
  what the rigs rely on: no hit without a strength in any part, and a part's share of a hit only
  grows. To see Surround, render any mode with `"set": {"AUDIO.SURROUND": true}` in the look shot's
  `--cfg` (add `"AUDIO.SURROUND_SPREAD": 0` to see only what the recording itself puts left and
  right); `node tools/drawcost.js PULSE --audio audio/features2 --set '{"AUDIO.SURROUND":true}'`
  says what it costs to draw.
- Other music: `node tools/analyze.js 1 audio/test/x.wav audio/test/x` analyses any WAV into
  `x.bin` and `x_beat.bin`. With an `x_meta.json` beside them (`{"bpm": …, "kicks": [seconds, …]}`),
  `groove.js --audio audio/test/x`, `beatstrip.py --cfg '{"audio":"audio/test/x"}'` and
  `rhythm_eval.js audio/test/x_beat.bin audio/test/x_meta.json` run on it. `audio/test/` is not
  committed.

## What is staged

- The microphone is Chromium's fake capture device, relabelled `MACBOOK PRO MICROPHONE`; the
  second source in the mixer (`FILE: LATE-NIGHT-MIX.MP3`) is a silent stand-in.
- Cuts between modes are edits: each mode runs on its own pre-rolled simulation.
- Tooltips appear once the pointer has rested on a control for 8 frames; the app shows them at once.
- Pulse is shown with a tuned splat force, radius and diffusion; with the factory values its rings
  stretch into a column.
- In the third film the browser's question about the microphone is drawn by the film (a browser's own
  prompt is outside the page), and so is the address bar. The two loudspeakers of step 5 light up
  from the conga pattern of the soundtrack's generator, not from the app.
