// Smoke test of the app on its own (no film stage): loads ../public in WebGL 2, in WebGL 1 and as
// a phone in portrait, clicks through every mode with the browser's fake microphone playing, then
// runs the Random trajectory and autoplay for a few seconds each, then instruments: a fake MIDI drum
// kit played into Mix with an effect of its own, and the second input of the fake (stereo) microphone
// as a source; then Surround, with the microphone panned hard to one side and to the other, which
// must be heard there and handed to that side of the screen only; and reports page errors, shaders
// that failed to compile or link, and modes that draw nothing.
//   node tools/appcheck.js [--shots]      --shots keeps a screenshot per mode in out/stills/check_*.png
const { chromium, devices } = require('playwright');
const { PNG } = require('pngjs');
const fs = require('fs'), path = require('path');
const FILM = path.resolve(__dirname, '..');
const keep = process.argv.includes('--shots');
const MODES = ['SMOKE', 'INK', 'RAINBOW', 'AQUA', 'BLINK', 'VORTEX', 'KALEIDO', 'COMET', 'PULSE', 'MIX'];
const CONFIGS = [
    { name: 'webgl2', context: { viewport: { width: 1280, height: 720 } } },
    { name: 'webgl1', context: { viewport: { width: 1280, height: 720 } }, webgl1: true },
    { name: 'phone', context: { ...devices['Pixel 5'] } },
];
(async () => {
    const srv = await require('./serve').start();
    const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
    let failed = false;
    for (const cfg of CONFIGS) {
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
        }
        // the Random trajectory, then autoplay, a few seconds each
        await page.evaluate(() => { applyPreset('SMOKE'); currentTrajectory = 'RANDOM'; });
        await page.waitForTimeout(3000);
        const played = await page.evaluate(() => { const S = eval('rigState'); return S && S.layer ? S.layer.name : null; });
        await page.click('#autoplay-toggle');
        await page.waitForTimeout(3000);
        const auto = await page.evaluate(() => ({ on: eval('AUTOPLAY').on, mode: eval('currentPresetName'), filter: eval('filterState').name, material: eval('config').MATERIAL }));
        await page.click('.modes button[data-mode="INK"]');
        const handedBack = await page.evaluate(() => !eval('AUTOPLAY').on);
        row.push(`RANDOM -> ${played}`, `autoplay -> ${auto.mode}/${auto.filter}/${auto.material}, tab click stops it: ${handedBack}`);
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
        // Surround: the microphone panned all the way to one side is heard there, and drawn there only.
        // (Read from what the app measures and hands to each side, not from the pixels: without a GPU
        // the picture here runs at a few frames a second and old dye would still be on screen.)
        const heard = pan => page.evaluate(async p => {
            const A = window.__audio;
            A.setSourcePan(A.sources.find(s => s.kind === 'mic').id, p, false);
            await new Promise(r => setTimeout(r, 400));
            // the fake microphone beeps about once a second, and at a few frames a second most frames fall
            // between two beeps: wait for four frames with sound in them
            let n = 0, where = 0, left = 0, right = 0;
            const t0 = performance.now();
            await new Promise(res => (function watch () {
                const R = A.mainRhythm;
                if (R.loudness > 0.3) { n++; where += R.pan; left += sideRhythm(R, 0).loudness; right += sideRhythm(R, 1).loudness; }
                if (n < 4 && performance.now() - t0 < 12000) requestAnimationFrame(watch); else res();
            })());
            return { n, where: n ? where / n : 0, left: n ? left / n : 0, right: n ? right / n : 0, sides: rigState && rigState.sides ? rigState.sides.length : 0, view: stageView };
        }, pan);
        await page.evaluate(() => { setSurround(true); applyPreset('PULSE'); });
        const toLeft = await heard(-1), toRight = await heard(1), middle = await heard(0);
        await page.evaluate(() => setSurround(false));
        const f2 = v => (v >= 0 ? '+' : '') + v.toFixed(2);
        row.push(`Surround: source panned left is heard at ${f2(toLeft.where)} (sides get ${toLeft.left.toFixed(2)} / ${toLeft.right.toFixed(2)}), right ${f2(toRight.where)} (${toRight.left.toFixed(2)} / ${toRight.right.toFixed(2)}), middle ${f2(middle.where)} (${middle.left.toFixed(2)} / ${middle.right.toFixed(2)})`);
        if (!(toLeft.n && toLeft.where < -0.8 && toLeft.right < 0.2 * toLeft.left) || !(toRight.n && toRight.where > 0.8 && toRight.left < 0.2 * toRight.right) || !middle.n
            || !(Math.abs(middle.where) < 0.2 && Math.abs(middle.left - middle.right) < 0.1 * middle.left) || toLeft.sides !== 2 || middle.view !== null) failed = true;
        if (logs.length) failed = true;
        console.log(`${cfg.name}: ${JSON.stringify(info)}`);
        console.log('   brightness per mode (* = choreographed): ' + row.join('  '));
        console.log('   ' + (logs.length ? [...new Set(logs)].join('\n   ') : 'no errors'));
        await context.close();
    }
    await browser.close(); srv.close();
    process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
