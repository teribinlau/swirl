// Smoke test of the app on its own (no film stage): loads ../public in WebGL 2, in WebGL 1 and as
// a phone in portrait, clicks through every mode with the browser's fake microphone playing, then
// draws one mode on paper, in the mirrors, in both and pushed in (the paper has to be a light picture,
// with dark text over it) and the mountains with their lake, on foot and by night, runs the Random trajectory and autoplay for a few seconds each, then instruments: a fake MIDI drum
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
        const looks = [];
        const land = await page.evaluate(() => typeof landReady === 'function' && landReady());
        if (!land) row.push('no mountains on this GPU: mist');
        for (const [mode, material, composition] of [['AQUA', 'DEFAULT', 'MIRROR'], ['AQUA', 'PAPER', 'MIRROR'], ['AQUA', 'PAPER', 'PLAIN'], ['AQUA', 'PAPER', 'PUSH'], ['AQUA', 'DEFAULT', 'PUSH'], ['AQUA', 'DEFAULT', 'PLAIN'],
            ...land ? [['SHANSHUI', 'DEFAULT', 'PLAIN'], ['SHANSHUI', 'DEFAULT', 'MIRROR'], ['SHANSHUI', 'PAPER', 'PUSH'], ['SHANSHUI', 'CHROME', 'MIRROR'], ['SHANSHUI', 'OIL', 'PLAIN'], ['AQUA', 'DEFAULT', 'PLAIN']] : []]) {
            await pick('mode', mode); await pick('material', material); await pick('composition', composition);
            await page.waitForTimeout(700);
            const light = await brightness(), paper = material === 'PAPER' || (mode === 'SHANSHUI' && material === 'DEFAULT');
            const text = await page.evaluate(() => getComputedStyle(document.querySelector('.modes button.active')).color.match(/\d+/g).slice(0, 3).reduce((a, b) => a + +b, 0) / 765);
            const ok = paper ? light > 0.5 && text < 0.3 : light > 0.004 && light < 0.5 && text > 0.8;
            if (!ok) failed = true;
            looks.push(`${mode} ${material}+${composition} ${light.toFixed(3)}${ok ? '' : ' (WRONG)'}`);
        }
        row.push('looks: ' + looks.join(', '));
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
