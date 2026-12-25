// Smoke test of the app on its own (no film stage): loads ../public in WebGL 2, in WebGL 1 and as
// a phone in portrait, clicks through every mode with the browser's fake microphone playing, then
// draws one mode on paper, in the mirrors, in both and pushed in (the paper has to be a light picture,
// with dark text over it) and the mountains with their lake, on foot and by night: each scene has to
// flow in over the one before and leave nothing of it; and in the sky over the mountains the sun and the
// wild geese have to keep to their way, however often the drums come back. Then the picture draws together,
// as before a drop, and is let go; a short song made up here is painted as a scroll, with one sun in it
// although its drums come back twice, and saved. It runs the Random
// trajectory and autoplay for a few seconds each, then instruments: a fake MIDI drum
// kit played into Mix with an effect of its own, and the second input of the fake (stereo) microphone
// as a source; then Surround, with the microphone panned hard to one side and to the other: it must
// be heard there and the main picture must move into that half of the screen; and reports page
// errors, shaders that failed to compile or link, and modes that draw nothing.
//   node tools/appcheck.js [webgl2|webgl1|phone] [--shots]      one of the three only; --shots keeps a screenshot per mode in out/stills/check_*.png
const { chromium, devices } = require('playwright');
const { PNG } = require('pngjs');
const fs = require('fs'), path = require('path');
const FILM = path.resolve(__dirname, '..');
const keep = process.argv.includes('--shots');
const MODES = ['FLOW', 'SMOKE', 'INK', 'RAINBOW', 'AQUA', 'BLINK', 'VORTEX', 'KALEIDO', 'COMET', 'PULSE', 'BOUNCE', 'SHANSHUI', 'MIX'];
const CONFIGS = [
    { name: 'webgl2', context: { viewport: { width: 1280, height: 720 } } },
    { name: 'webgl1', context: { viewport: { width: 1280, height: 720 } }, webgl1: true },
    { name: 'phone', context: { ...devices['Pixel 5'] } },
];
// Thirty seconds of music as a wav file: a chord and hats, and under them kicks, which go twice and come back twice, from 13 s to 19 s and,
// louder, from 25 s on.
function song () {
    const rate = 22050, seconds = 30, wav = Buffer.alloc(44 + 2 * rate * seconds);
    wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(2 * rate, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
    let noise = 1;
    for (let i = 0; i < rate * seconds; i++) {
        const t = i / rate, beat = t % 0.5, half = (t + 0.25) % 0.5, chord = [220, 277.2, 329.6, 880].reduce((sum, f) => sum + Math.sin(6.2832 * f * t), 0);
        noise = (noise * 16807) % 2147483647;
        const strong = t < 7 || (t >= 13 && t < 19) ? 0.45 : t >= 25 ? 0.65 : 0;
        const kick = strong * Math.exp(-beat / 0.12) * Math.sin(6.2832 * (50 * beat + 4 * (1 - Math.exp(-beat / 0.03))));
        wav.writeInt16LE(Math.round(32000 * Math.max(-1, Math.min(1, kick + 0.04 * chord + 0.06 * Math.exp(-half / 0.03) * (noise / 1073741823 - 1)))), 44 + 2 * i);
    }
    return wav;
}
(async () => {
    const srv = await require('./serve').start();
    const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
    let failed = false;
    const only = process.argv.slice(2).filter(a => CONFIGS.some(c => c.name === a));
    for (const cfg of only.length ? CONFIGS.filter(c => only.includes(c.name)) : CONFIGS) {
        const context = await browser.newContext({ ...cfg.context, permissions: ['microphone'] });
        await context.addInitScript(() => {
            // a fake Web MIDI drum kit (the browser has no MIDI devices here)
            const kit = Object.assign(new EventTarget(), { id: 'kit', name: 'Drum Kit', manufacturer: 'Test', type: 'input', state: 'connected', open: () => Promise.resolve() });
            const access = Object.assign(new EventTarget(), { inputs: new Map([['kit', kit]]), outputs: new Map(), sysexEnabled: false });
            navigator.requestMIDIAccess = () => Promise.resolve(access);
            window.__kit = bytes => { const e = new Event('midimessage'); e.data = new Uint8Array(bytes); kit.dispatchEvent(e); };
        });
        if (cfg.webgl1) await context.addInitScript(() => {
            const get = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type === 'webgl2' ? null : get.call(this, type, ...rest); };
        });
        await context.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
        const page = await context.newPage();
        const logs = [];
        page.on('console', m => { if (['error', 'warning', 'trace'].includes(m.type()) && !/ReadPixels|Failed to load resource|GPU stall/.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 300)}`); });
        page.on('pageerror', e => logs.push('[pageerror] ' + e.message));
        await page.goto(srv.url + '/app/index.html', { waitUntil: 'load' });
        await page.waitForTimeout(1200);
        const info = await page.evaluate(() => ({
            gl: eval('gl') instanceof (window.WebGL2RenderingContext || function () {}) ? 'WebGL 2' : 'WebGL 1',
            audio: !!(window.__audio && window.__audio.ready), rhythm: !!(window.__audio && window.__audio.rhythm),
            stamps: typeof stampsLinked === 'undefined' ? null : eval('stampsLinked'), batch: typeof STAMP_BATCH === 'undefined' ? null : eval('STAMP_BATCH'),
            canvas: [eval('canvas').width, eval('canvas').height], dye: eval('config.DYE_RESOLUTION'),
        }));
        const row = [];
        for (const mode of MODES) {
            await page.evaluate(m => applyPreset(m), mode);
            await page.waitForTimeout(1500);
            const shot = await page.screenshot();
            if (keep) { fs.mkdirSync(path.join(FILM, 'out/stills'), { recursive: true }); fs.writeFileSync(path.join(FILM, 'out/stills', `check_${cfg.name}_${mode}.png`), shot); }
            const png = PNG.sync.read(shot);
            let sum = 0; for (let i = 0; i < png.data.length; i += 4) sum += png.data[i] + png.data[i + 1] + png.data[i + 2];
            const light = sum / (png.data.length / 4 * 3 * 255);
            const rig = await page.evaluate(() => typeof RIGS !== 'undefined' && !!eval('RIGS')[eval('currentTrajectory')]);
            row.push(`${mode}${rig ? '*' : ''} ${light.toFixed(3)}`);
            if (light < 0.004) { failed = true; row[row.length - 1] += ' (DARK)'; }
            // Blink drips into a pond (see WATER in the app): the pond is there, shows, and has waves in it.
            // (A GPU without its shaders gets rings of dye instead: reported, not a failure.)
            if (mode === 'BLINK' && rig) {
                const pond = await page.evaluate(() => typeof waterReady !== 'function' ? null
                    : { ready: waterReady(), shows: !!(water && water.field && water.amount > 0), drops: water ? water.drops.length : 0, cells: water && water.field ? [water.field.width, water.field.height] : null });
                if (pond) {
                    row[row.length - 1] += pond.ready ? ` (pond ${pond.cells ? pond.cells.join('x') : '-'}${pond.shows ? '' : ', NOT SHOWN'})` : ' (no pond on this GPU: rings)';
                    if (pond.ready && !pond.shows) failed = true;
                }
            }
            // Bounce plays on a ring of liquid (see LIQUID in the app): its shaders are there, and it shows.
            // (A GPU without them gets drops of dye instead: reported, not a failure.) The ring comes up with the first
            // sound, and the fake microphone beeps only about once a second: on a slow machine a beep may fall
            // between two frames, so it is given a few seconds.
            if (mode === 'BOUNCE' && rig) {
                await page.waitForFunction(() => typeof liquidReady !== 'function' || !liquidReady() || eval('liquids').some(L => L.show > 0), null, { timeout: 6000 }).catch(() => {});
                const ring = await page.evaluate(() => typeof liquidReady !== 'function' ? null
                    : { ready: liquidReady(), shows: eval('liquids').some(L => L.show > 0), size: eval('liquidPace').scale });
                if (ring) {
                    row[row.length - 1] += ring.ready ? ` (ring drawn at ${ring.size}${ring.shows ? '' : ', NOT SHOWN'})` : ' (no ring on this GPU: dots)';
                    if (ring.ready && !ring.shows) failed = true;
                }
            }
        }
        // the paper and the compositions, from their tabs, with a mode that leaves most of the screen empty; then the mountains
        // (see LANDSCAPE in the app), which are on paper by day whatever the material, and by night in CHROME and OIL.
        // (A GPU without their shaders shows mist in the dark: reported, not a failure.)
        const brightness = async () => {
            const { data } = PNG.sync.read(await page.screenshot());
            let sum = 0; for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
            return sum / (data.length / 4 * 3 * 255);
        };
        const pick = (row, name) => page.evaluate(([r, n]) => document.querySelector(`.${r}s button[data-${r}="${n}"]`).click(), [row, name]);
        // What was picked flows in over the picture before (see WASH in the app), and then nothing is left of that. (The page
        // itself keeps count of the washes: without a GPU one may be over in two or three frames.)
        await page.evaluate(() => { const seen = window.__washes = new Set(); (function watch () { if (washing) seen.add(washing); requestAnimationFrame(watch); })(); });
        const flows = () => page.waitForFunction(() => __washes.size && !washing && !wash.next, null, { timeout: 15000 }).then(() => page.evaluate(() => { __washes.clear(); return true; }), () => false);
        const looks = [];
        const land = await page.evaluate(() => typeof landReady === 'function' && landReady());
        if (!land) row.push('no mountains on this GPU: mist');
        for (const [mode, material, composition] of [['AQUA', 'DEFAULT', 'MIRROR'], ['AQUA', 'PAPER', 'MIRROR'], ['AQUA', 'PAPER', 'PLAIN'], ['AQUA', 'PAPER', 'PUSH'], ['AQUA', 'DEFAULT', 'PUSH'], ['AQUA', 'DEFAULT', 'PLAIN'],
            ...land ? [['SHANSHUI', 'DEFAULT', 'PLAIN'], ['SHANSHUI', 'DEFAULT', 'MIRROR'], ['SHANSHUI', 'PAPER', 'PUSH'], ['SHANSHUI', 'CHROME', 'MIRROR'], ['SHANSHUI', 'OIL', 'PLAIN'], ['AQUA', 'DEFAULT', 'PLAIN']] : []]) {
            await pick('mode', mode); await pick('material', material); await pick('composition', composition);
            const flowed = await flows();
            await page.waitForTimeout(700);
            const light = await brightness(), paper = material === 'PAPER' || (mode === 'SHANSHUI' && material === 'DEFAULT');
            const text = await page.evaluate(() => getComputedStyle(document.querySelector('.modes button.active')).color.match(/\d+/g).slice(0, 3).reduce((a, b) => a + +b, 0) / 765);
            const ok = paper ? light > 0.5 && text < 0.3 : light > 0.004 && light < 0.5 && text > 0.8;
            if (!ok || !flowed) failed = true;
            looks.push(`${mode} ${material}+${composition} ${light.toFixed(3)}${ok ? '' : ' (WRONG)'}${flowed ? '' : ' (DID NOT FLOW IN)'}`);
        }
        row.push('looks: ' + looks.join(', '));
        // The sky over the mountains: the drums come back on every fourth frame and a hat falls on each, and still the sun and the geese
        // must not leap from one frame to the next, nor the wings be thrown about. After that nothing at all is heard for a while, with
        // Surround on, and the mountains have to stay. (Looked at is what the shader is given, not the picture.)
        if (land) {
            await pick('mode', 'SHANSHUI'); await flows();
            const sky = await page.evaluate(async () => {
                const rig = RIGS.SHANSHUI, { frame } = rig, paint = landPaint, seen = [], until = (done, most) => new Promise(res => { const t0 = performance.now(); (function look () { if (done() || performance.now() - t0 > most) res(); else requestAnimationFrame(look); })(); });
                setSurround(true);
                rig.frame = function (c) { const { R } = c; c.R = Object.assign(Object.create(R), { drop: seen.length % 4 === 0 }); frame.call(this, c); c.R = R; land.play.hat = 1; };
                landPaint = (target, v) => { seen.push({ sun: v.sun[0], geese: Array.from({ length: LAND.GEESE }, (_, k) => landGeese.slice(4 * k, 4 * k + 4)) }); return paint(target, v); };
                await until(() => seen.length >= 30, 20000);
                rig.frame = frame; landPaint = paint;
                const most = { sun: 0, geese: 0, wings: 0 };
                seen.forEach((now, i) => {
                    if (!i) return;
                    const was = seen[i - 1];
                    most.sun = Math.max(most.sun, Math.abs(now.sun - was.sun));
                    now.geese.forEach(([x, y, , tip], k) => {
                        const [x0, y0] = was.geese[k];
                        if (x < -1 || x0 < -1 || Math.abs(x - x0) > 0.9) return;       // (not in this skein, or the next one sets out)
                        most.geese = Math.max(most.geese, Math.abs(x - x0), Math.abs(y - y0) * 20); most.wings = Math.max(most.wings, Math.abs(tip));
                    });
                });
                const mic = __audio.sources.find(s => s.kind === 'mic');
                __audio.setSourceMuted(mic.id, true);
                await until(() => mainStage && mainStage.idle.every(t => t > 3), 20000);
                const stays = mainStage.idle.every(t => t > 3) && landShows();
                __audio.setSourceMuted(mic.id, false); setSurround(false);
                return { frames: seen.length, ...most, stays };
            });
            const steady = sky.frames >= 12 && sky.sun < 0.01 && sky.geese < 0.03 && sky.wings < 0.6;
            row.push(`sky: in ${sky.frames} frames the sun moved by ${sky.sun.toFixed(4)} at most, the geese by ${sky.geese.toFixed(4)}, their wings to ${sky.wings.toFixed(2)}${steady ? '' : ' (WRONG)'}; in silence the mountains ${sky.stays ? 'stay' : 'ARE GONE'}`);
            if (!steady || !sky.stays) failed = true;
            await pick('mode', 'AQUA'); await flows();
        }
        // and at once, where flowing changes are switched off
        await page.evaluate(() => { config.WASH = false; });
        await pick('material', 'PAPER');
        const atOnce = await page.evaluate(() => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => res(config.MATERIAL === 'PAPER' && !washing)))));
        await page.evaluate(() => { config.WASH = true; });
        // Before a drop (see BUILD-UP in the app) the dark closes round the picture, and goes when that is let go. (The fake microphone
        // has nothing to build up: what the app hears is put into its ears here. The left edge is looked at, halfway up, on the paper.)
        const edge = async () => {
            const { data, width, height } = PNG.sync.read(await page.screenshot());
            let sum = 0, n = 0;
            for (let y = Math.round(height * 0.4); y < height * 0.6; y++) for (let x = 0; x < width * 0.02; x++, n++) sum += data[4 * (y * width + x) + 1] / 255;
            return sum / n;
        };
        const gathers = (hear, until) => page.evaluate(h => { build.ear.hear = eval(h); }, hear).then(() => page.waitForFunction(until, null, { timeout: 15000 }).catch(() => {}));
        const open = await edge();
        await gathers('() => { build.ear.freed = 0; build.ear.tension = 1; build.ear.beats = 12; }', () => gathering && gathering.depth > 0.75 && buildPrograms.state === 'ready');
        const drawn = await edge();
        await gathers('() => { build.ear.freed = build.ear.tension; build.ear.tension = 0; }', () => !gathering);
        const freed = await edge();
        await page.evaluate(() => { delete build.ear.hear; });
        const gathered = drawn < 0.75 * open && freed > 0.9 * open;
        row.push(`flowing changes off: ${atOnce ? 'at once' : 'NOT AT ONCE'}`, `build-up: the edge goes from ${open.toFixed(2)} to ${drawn.toFixed(2)} and back to ${freed.toFixed(2)}${gathered ? '' : ' (WRONG)'}`);
        if (!atOnce || !gathered) failed = true;
        await pick('material', 'DEFAULT');
        // the scroll: a song read from a file, with one sun, where its drums come back the most, and saved as a picture
        if (land) {
            await page.click('#scroll-toggle');
            await page.setInputFiles('#scroll-input', { name: 'song.wav', mimeType: 'audio/wav', buffer: song() });
            await page.waitForFunction(() => { const S = scroll.view, P = S && S.piece; return P && P.whole && P.done && S.tiles && S.tiles.length && S.tiles.every(t => t.fresh); }, null, { timeout: 40000 }).catch(() => {});
            // (the sun stands a little to the right of the moment it is for)
            const piece = await page.evaluate(() => { const S = scroll.view, P = S && S.piece; return P && S.lay ? { whole: !!P.whole, seconds: P.seconds, sun: S.lay.sun === null ? NaN : (S.lay.sun - 0.10) / S.lay.step / SCROLL.RATE } : null; });
            const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), page.click('#scroll-save')]);
            const jpeg = download && fs.readFileSync(await download.path());
            if (keep && jpeg) fs.writeFileSync(path.join(FILM, 'out/stills', `check_${cfg.name}_scroll.jpg`), jpeg);
            await page.click('#scroll-close');
            // how many red discs there are in the sky of the picture itself (the seal at its end is further down)
            const suns = jpeg ? await page.evaluate(async url => {
                const picture = new Image(); picture.src = url; await picture.decode();
                const high = 60, wide = Math.round(high * picture.width / picture.height), pen = Object.assign(document.createElement('canvas'), { width: wide, height: high }).getContext('2d');
                pen.drawImage(picture, 0, 0, wide, high);
                const { data } = pen.getImageData(0, Math.round(0.13 * high), wide, 1), red = x => x >= 0 && data[4 * x] - data[4 * x + 1] > 60;
                let n = 0; for (let x = 0; x < wide; x++) if (red(x) && !red(x - 1)) n++;
                return n;
            }, 'data:image/jpeg;base64,' + jpeg.toString('base64')) : 0;
            const good = piece && piece.whole && Math.abs(piece.seconds - 30) < 0.5 && Math.abs(piece.sun - 25) < 0.6 && suns === 1 && jpeg && jpeg.readUInt16BE(0) === 0xFFD8 && jpeg.length > 40000;
            row.push(`scroll: ${piece ? `${piece.seconds.toFixed(1)} s, sun at ${piece.sun.toFixed(1)} s` : 'none'}, saved ${jpeg ? `${Math.round(jpeg.length / 1024)} KB with ${suns} sun${suns === 1 ? '' : 's'}` : 'nothing'}${good ? '' : ' (WRONG)'}`);
            if (!good) failed = true;
        }
        // the Random trajectory, then autoplay, a few seconds each
        await page.evaluate(() => { applyPreset('SMOKE'); currentTrajectory = 'RANDOM'; });
        await page.waitForTimeout(3000);
        const played = await page.evaluate(() => { const S = eval('rigState'); return S && S.layer ? S.layer.name : null; });
        await page.click('#autoplay-toggle');
        await page.waitForTimeout(3000);
        const auto = await page.evaluate(() => ({ on: eval('AUTOPLAY').on, mode: eval('currentPresetName'), filter: eval('filterState').name, material: eval('config').MATERIAL, composition: eval('config').COMPOSITION }));
        await page.click('.modes button[data-mode="INK"]');
        const handedBack = await page.evaluate(() => !eval('AUTOPLAY').on);
        row.push(`RANDOM -> ${played}`, `autoplay -> ${auto.mode}/${auto.filter}/${auto.material}/${auto.composition}, tab click stops it: ${handedBack}`);
        if (!played || !auto.on || !handedBack) failed = true;
        // instruments: a MIDI kit in Mix with an effect of its own; the microphone's second input as a source
        const inst = await page.evaluate(async () => {
            const A = window.__audio;
            const kit = await A.addMidi('kit');
            A.setSourceEffect(kit.id, 'PULSE');
            applyPreset('MIX');
            const mic = A.sources.find(s => s.kind === 'mic');
            if (mic && mic.channels > 1) A.setSourceChannel(mic.id, 2);
            let kicks = 0, snares = 0, n = 0;
            const t0 = performance.now();
            await new Promise(res => {
                (function play () {
                    const step = n++ % 4;
                    window.__kit(step % 2 ? [0x99, 38, 100] : [0x99, 36, 110]);
                    if (performance.now() - t0 < 2500) setTimeout(play, 250); else res();
                })();
                (function watch () {
                    if (A.mainRhythm.low.struck) kicks++;
                    if (A.mainRhythm.snare > 0) snares++;
                    if (performance.now() - t0 < 2500) requestAnimationFrame(watch);
                })();
            });
            const plan = (mixPlan() || []).map(p => p.name);
            const out = { kicks, snares, plan: plan.join('+'), input: mic ? `${mic.channel}/${mic.channels}` : '-' };
            A.removeSource(kit.id);
            if (mic && mic.channels > 1) A.setSourceChannel(mic.id, 0);
            A.setSourceEffect(mic ? mic.id : -1, 'AUTO');
            return out;
        });
        row.push(`MIDI kit: ${inst.kicks} kicks, ${inst.snares} snares heard, Mix plays ${inst.plan}, mic input ${inst.input}`);
        // Surround: the microphone panned all the way to one side is heard there, and the main picture
        // moves there; in the middle, the main picture has the whole screen and spread gives both wings
        // a share. (Read from what the app measures and hands to each part of the stage, not from the
        // pixels: without a GPU the picture here runs at a few frames a second and old dye would still
        // be on screen.)
        const heard = pan => page.evaluate(async p => {
            const A = window.__audio;
            A.setSourcePan(A.sources.find(s => s.kind === 'mic').id, p, false);
            // The main picture takes a moment to get where the sound has gone, and the fake microphone beeps
            // only about once a second: wait until the picture has arrived, then for up to six frames with
            // sound in them (on a slow machine a frame may fall between two beeps: three will do), and read
            // what the three parts are given then.
            let n = 0, where = 0, parts = [0, 0, 0];
            const t0 = performance.now();
            await new Promise(res => (function watch () {
                const R = A.mainRhythm, stage = mainStage;
                if (stage && Math.abs(stage.q - p) < 0.03 && R.loudness > 0.3) { n++; where = R.pan; parts = stage.rhythm.map(r => r ? r.loudness : 0); }
                if (n < 6 && performance.now() - t0 < 30000) requestAnimationFrame(watch); else res();
            })());
            const stage = mainStage, view = stage ? surroundViews(stage.q, stage.open)[0] : null;
            return { n, where, parts, q: stage ? stage.q : null, main: view && [view.x0, view.y0, view.w, view.h].map(v => +v.toFixed(2)), count: rigState && rigState.parts ? rigState.parts.length : 0, view: stageView };
        }, pan);
        await page.evaluate(() => { setSurround(true); applyPreset('PULSE'); });
        const toLeft = await heard(-1), toRight = await heard(1), middle = await heard(0);
        await page.evaluate(() => setSurround(false));
        const f2 = v => (v >= 0 ? '+' : '') + v.toFixed(2), three = v => v.parts.map(x => x.toFixed(2)).join(' / ') + ` (${v.n} frames)`;
        row.push(`Surround: source panned left is heard at ${f2(toLeft.where)}, main picture at [${toLeft.main}], main / left / right get ${three(toLeft)}; right ${f2(toRight.where)}, [${toRight.main}], ${three(toRight)}; middle ${f2(middle.where)}, [${middle.main}], ${three(middle)}`);
        const upright = info.canvas[1] > info.canvas[0];
        // the main picture's rectangle (x, y, width, height in screen fractions): the left half (upright: the top half), the right half (the bottom), all of it
        const rect = (v, want) => v.main && v.main.every((x, i) => Math.abs(x - want[i]) < 0.08);
        // to one side: the main picture is there and has all of it, the wings nothing; in the middle: the main
        // picture has all of it and spread gives each wing a share (the one whose turn it is a little more)
        if (!(toLeft.n >= 3 && toLeft.where < -0.8 && rect(toLeft, upright ? [0, 0.5, 1, 0.5] : [0, 0, 0.5, 1]) && toLeft.parts[0] > 0.3 && toLeft.parts[1] < 0.1 && toLeft.parts[2] < 0.1)
            || !(toRight.n >= 3 && toRight.where > 0.8 && rect(toRight, upright ? [0, 0, 1, 0.5] : [0.5, 0, 0.5, 1]) && toRight.parts[0] > 0.3 && toRight.parts[1] < 0.1 && toRight.parts[2] < 0.1)
            || !(middle.n >= 3 && Math.abs(middle.where) < 0.2 && rect(middle, [0, 0, 1, 1]) && middle.parts[0] > 0.3 && middle.parts[1] > 0.1 && middle.parts[2] > 0.1 && Math.abs(middle.parts[1] - middle.parts[2]) < 0.3)
            || toLeft.count !== 3 || middle.view !== null) failed = true;
        if (logs.length) failed = true;
        console.log(`${cfg.name}: ${JSON.stringify(info)}`);
        console.log('   brightness per mode (* = choreographed): ' + row.join('  '));
        console.log('   ' + (logs.length ? [...new Set(logs)].join('\n   ') : 'no errors'));
        await context.close();
    }
    await browser.close(); srv.close();
    process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
