// Smoke test of the desktop app, from source (npm test; on Linux under xvfb-run), or a packaged build of it
// (SWIRL_EXE=<its executable> node test/smoke.js). It starts the app as a user would,
// with Chromium's fake microphone, and checks that:
//   - the page comes from inside the app and asks the network for nothing (its font is bundled)
//   - the opening plays over the page, pours the logo into the fluid and gets out of the way
//   - the page knows it is in the app, and "System audio" is offered only where it works (Windows)
//   - the microphone starts by itself and the fluid is drawn
//   - MIDI is allowed (whether there is a MIDI system to open is up to the machine)
//   - Present goes full screen, and Esc leaves both
// Writes test/out/smoke-<platform>.png. Exits 1 if a check fails.
const { _electron: electron } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'out');
let failed = 0;
const check = (name, ok, note = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${note ? '   ' + note : ''}`); if (!ok) failed++; };
const info = (name, note) => console.log(`--    ${name}   ${note}`);
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    // SWIRL_EXE=<the packaged app's executable> tests a build instead of the source
    // (CI machines have no screen anyone looks at: Windows would think the window is covered and stop drawing it)
    const flags = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
                   '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows',
                   ...(process.platform === 'linux' ? ['--no-sandbox'] : [])];
    const exe = process.env.SWIRL_EXE;
    if (exe) console.log(`--    testing the build   ${exe}`);
    const app = await electron.launch(exe ? { executablePath: exe, args: flags, timeout: 60000 } : { args: [path.join(__dirname, '..'), ...flags], timeout: 60000 });
    const page = await app.firstWindow();
    page.setDefaultTimeout(90000);
    const errors = [], remote = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/^https?:/.test(r.url())) remote.push(r.url()); });
    await page.waitForLoadState('load');
    await page.waitForFunction(() => window.__audio !== undefined, null, { timeout: 30000 }).catch(() => {});

    // ---- where the page comes from, and what it knows
    check('the page is served from inside the app', page.url().startsWith('swirl://app/'), page.url());
    const shell = await page.evaluate(() => window.swirlApp && { ...window.swirlApp });
    check('the page knows it runs in the app', !!shell && shell.platform === process.platform, JSON.stringify(shell));
    check('window title', (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())) === 'SWIRL');
    await page.evaluate(() => document.fonts.ready);
    check('JetBrains Mono comes with the app', await page.evaluate(() => document.fonts.check('500 13px "JetBrains Mono"') && [...document.fonts].some(f => f.family.includes('JetBrains Mono') && f.status === 'loaded')));

    // ---- the opening (public/intro.js): the lab's logo covers the page, is poured into the fluid, and gets out of the way
    const opening = await page.evaluate(() => window.__intro && { poured: window.__intro.poured, covered: getComputedStyle(document.querySelector('.ui')).opacity === '0' });
    check('the opening plays when the app starts', !!opening && (opening.poured || opening.covered), JSON.stringify(opening));
    const since = Date.now();
    const over = await page.waitForFunction(() => window.__intro && window.__intro.done, null, { timeout: 30000 }).then(() => true, () => false);
    const after = await page.evaluate(() => window.__intro && { played: window.__intro.played, poured: window.__intro.poured, hold: window.__intro.hold,
        calm: matchMedia('(prefers-reduced-motion: reduce)').matches, layer: !!document.querySelector('.intro-layer'),
        hiding: ['intro', 'intro-cover'].filter(c => document.documentElement.classList.contains(c)) });
    check('... pours the logo into the fluid and hands over', over && !!after && after.played && (after.poured || after.calm) && !after.hold && !after.layer && !after.hiding.length,
        `over after ${((Date.now() - since) / 1000).toFixed(1)} s: ${JSON.stringify(after)}`);

    // ---- "System audio": only on Windows
    // (the source buttons are all off for a moment while the microphone starts; "off for good" is what tells)
    const display = await page.evaluate(() => {
        const b = document.querySelector('.src-btn[data-source="display"]'), m = [...document.querySelectorAll('.mixer-add-btn')].find(x => /System|系统/.test(x.textContent));
        return { off: b.dataset.permaDisabled === '1', mixerOff: m ? m.disabled : null, name: b.querySelector('.src-name').textContent, hint: b.querySelector('.src-hint').textContent };
    });
    const want = process.platform !== 'win32';
    check('"System audio" is offered exactly where it works', display.off === want && display.mixerOff === want, `${display.name} — ${display.hint}${display.off ? ' (off)' : ''}; in the mixer: ${display.mixerOff ? 'off' : 'on'}`);

    // ---- the microphone (the page starts it by itself; the source chooser is the fallback), and the fluid
    const live = () => page.waitForFunction(() => window.__audio && window.__audio.ready && window.__audio.sources.length > 0, null, { timeout: 15000 }).then(() => true, () => false);
    let started = await live();
    if (!started && await page.isEnabled('.src-btn[data-source="mic"]')) { await page.click('.src-btn[data-source="mic"]'); started = await live(); }
    check('the microphone starts', started, started ? await page.evaluate(() => window.__audio.sources.map(s => s.label).join(', ')) : '');
    await wait(3000);
    const a = await page.screenshot(); await wait(500); const b = await page.screenshot();
    const moving = await difference(app, a, b);
    check('the fluid is drawn and moves', moving > 0.5 && (await brightness(app, page)) > 4, `mean change between two frames half a second apart: ${moving.toFixed(2)} of 255`);
    await page.screenshot({ path: path.join(OUT, `smoke-${process.platform}.png`) });

    // ---- MIDI
    const midi = await page.evaluate(() => navigator.requestMIDIAccess().then(m => `granted, ${m.inputs.size} inputs`, e => `${e.name}: ${e.message}`));
    check('MIDI is not refused by the app', !/NotAllowed|Security/.test(midi), midi);

    // ---- Present is full screen; Esc leaves both
    await page.click('#present-toggle');
    await wait(1500);
    const full = await page.evaluate(() => ({ presenting: document.body.classList.contains('presenting'), full: !!document.fullscreenElement }));
    check('Present goes full screen', full.presenting && full.full, JSON.stringify(full));
    await page.evaluate(() => document.exitFullscreen().catch(() => {}));       // what Esc does
    await wait(1500);
    const back = await page.evaluate(() => ({ presenting: document.body.classList.contains('presenting'), full: !!document.fullscreenElement }));
    check('leaving full screen stops presenting', !back.presenting && !back.full, JSON.stringify(back));

    check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    check('nothing fetched from the network', remote.length === 0, remote.slice(0, 3).join(' '));
    await app.close();
    console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
    process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

// mean brightness of what the window shows, 0-255 (decoded by Electron itself, so the test needs no image library)
async function brightness (app, page) {
    const png = await page.screenshot();
    return app.evaluate(({ nativeImage }, b64) => {
        const px = nativeImage.createFromBuffer(Buffer.from(b64, 'base64')).toBitmap();
        let sum = 0, n = 0;
        for (let i = 0; i < px.length; i += 4 * 7) { sum += (px[i] + px[i + 1] + px[i + 2]) / 3; n++; }
        return sum / n;
    }, png.toString('base64'));
}
// mean absolute difference between two screenshots, 0-255
async function difference (app, a, b) {
    return app.evaluate(({ nativeImage }, [x, y]) => {
        const p = nativeImage.createFromBuffer(Buffer.from(x, 'base64')).toBitmap(), q = nativeImage.createFromBuffer(Buffer.from(y, 'base64')).toBitmap();
        let sum = 0, n = 0;
        for (let i = 0; i < Math.min(p.length, q.length); i += 4 * 7) { sum += (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])) / 3; n++; }
        return sum / n;
    }, [a.toString('base64'), b.toString('base64')]);
}
